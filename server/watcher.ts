import fs from 'node:fs';
import path from 'node:path';
import type { ServerEvent, WatcherStatus } from '../shared/types.ts';
import {
  IMPORTED_LOGS_DIR,
  createSession,
  getSettings,
  insertLootEntries,
  listSessions,
} from './db.ts';
import { parseEveLootLog } from './parser.ts';

type EventEmitter = (ev: ServerEvent) => void;

const MAX_LOG_FILE_BYTES = 20 * 1024 * 1024; // 20 MB safety guard against huge stray text files

let activeWatcher: fs.FSWatcher | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let debounceTimer: NodeJS.Timeout | null = null;
let isScanning = false;
let emitEvent: EventEmitter = () => {};
const status: WatcherStatus = {
  enabled: true,
  watchPath: '',
  importedDir: IMPORTED_LOGS_DIR,
  exists: false,
  lastScanAt: null,
  lastMovedFile: null,
  lastError: null,
  pendingCount: 0,
};

export function setWatcherEmitter(fn: EventEmitter): void {
  emitEvent = fn;
}

export function getWatcherStatus(): WatcherStatus {
  const settings = getSettings();
  const watchPath = settings.watchPath;
  const exists = Boolean(watchPath) && fs.existsSync(watchPath);
  let pendingCount = 0;
  if (exists) {
    try {
      pendingCount = fs
        .readdirSync(watchPath)
        .filter((f) => /\.(txt|tsv)$/i.test(f)).length;
    } catch {
      pendingCount = 0;
    }
  }
  return {
    ...status,
    enabled: settings.watcherEnabled,
    watchPath,
    importedDir: IMPORTED_LOGS_DIR,
    exists,
    pendingCount,
  };
}

function buildUniqueDestination(targetDir: string, fileName: string): string {
  const ext = path.extname(fileName);
  const base = path.basename(fileName, ext);
  let candidate = path.join(targetDir, fileName);
  if (!fs.existsSync(candidate)) return candidate;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  candidate = path.join(targetDir, `${base}_${stamp}${ext}`);
  let idx = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(targetDir, `${base}_${stamp}_${idx}${ext}`);
    idx++;
  }
  return candidate;
}

// Safely cut & move file across directories or drives (copy + unlink fallback for EXDEV).
function moveFileSafe(srcPath: string, destPath: string): void {
  try {
    fs.renameSync(srcPath, destPath);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      fs.copyFileSync(srcPath, destPath);
      const srcStat = fs.statSync(srcPath);
      const destStat = fs.statSync(destPath);
      if (srcStat.size === destStat.size) {
        fs.unlinkSync(srcPath);
      } else {
        throw new Error('Dateigröße stimmt nach dem Kopieren nicht überein.');
      }
    } else {
      throw err;
    }
  }
}

export async function scanWatchFolder(targetSessionId?: string): Promise<{
  moved: number;
  entriesAdded: number;
  errors: string[];
}> {
  if (isScanning) return { moved: 0, entriesAdded: 0, errors: [] };
  isScanning = true;

  const result = { moved: 0, entriesAdded: 0, errors: [] as string[] };
  try {
    const settings = getSettings();
    const watchPath = settings.watchPath;
    status.watchPath = watchPath;
    status.lastScanAt = new Date().toISOString();

    if (!watchPath || !fs.existsSync(watchPath)) {
      status.exists = false;
      status.lastError = `Ordner nicht gefunden: ${watchPath}`;
      emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
      return result;
    }

    const stat = fs.statSync(watchPath);
    if (!stat.isDirectory()) {
      status.exists = false;
      status.lastError = `Pfad ist kein Ordner: ${watchPath}`;
      emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
      return result;
    }

    status.exists = true;
    status.lastError = null;

    const files = fs
      .readdirSync(watchPath)
      .filter((f) => /\.(txt|tsv)$/i.test(f))
      .sort();

    if (files.length === 0) {
      emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
      return result;
    }

    // Determine target session
    let sessionId = targetSessionId ?? settings.activeSessionId;
    const allSessions = listSessions();
    if (!sessionId || !allSessions.some((s) => s.id === sessionId)) {
      if (allSessions.length > 0) {
        sessionId = allSessions[0].id;
      } else {
        const created = createSession({ name: `Fleet ${new Date().toLocaleDateString('de-DE')}` });
        sessionId = created.id;
      }
    }

    const resolvedImportedRoot = path.resolve(IMPORTED_LOGS_DIR);
    const safeSessionDir = path.basename(sessionId).replace(/[^a-zA-Z0-9._-]/g, '_');
    const destDir = path.resolve(resolvedImportedRoot, safeSessionDir);
    if (!destDir.startsWith(resolvedImportedRoot + path.sep)) {
      throw new Error('Ungültiges Zielverzeichnis für archivierte Logs.');
    }
    fs.mkdirSync(destDir, { recursive: true });

    for (const fileName of files) {
      const srcPath = path.join(watchPath, fileName);
      try {
        const fstat = fs.statSync(srcPath);
        if (!fstat.isFile() || fstat.size === 0) continue;
        if (fstat.size > MAX_LOG_FILE_BYTES) {
          result.errors.push(`${fileName}: Datei überschreitet das Limit von 20 MB und wurde übersprungen.`);
          continue;
        }

        const raw = fs.readFileSync(srcPath, 'utf8');
        const entries = parseEveLootLog(raw);
        if (entries.length === 0) {
          result.errors.push(`${fileName}: Keine gültigen Loot-Zeilen erkannt (Datei bleibt im Ordner).`);
          continue;
        }

        const destPath = buildUniqueDestination(destDir, fileName);
        const { added, duplicates } = insertLootEntries(sessionId, fileName, destPath, entries);

        // Move (cut) original file only after DB commit succeeded
        moveFileSafe(srcPath, destPath);
        result.moved++;
        result.entriesAdded += added;
        status.lastMovedFile = fileName;

        emitEvent({
          type: 'log_imported',
          sessionId,
          fileName,
          storedPath: destPath,
          added,
          duplicates,
        });
        emitEvent({
          type: 'toast',
          level: 'success',
          message: `${fileName} verschoben (${added} neu, ${duplicates} doppelt).`,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        result.errors.push(`${fileName}: ${msg}`);
        status.lastError = msg;
      }
    }

    if (result.moved > 0) {
      emitEvent({ type: 'sessions_changed' });
    }
    emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
    return result;
  } finally {
    isScanning = false;
  }
}

export function stopWatcher(): void {
  if (activeWatcher) {
    try {
      activeWatcher.close();
    } catch {
      // ignore
    }
    activeWatcher = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

export function restartWatcher(): void {
  stopWatcher();

  const settings = getSettings();
  status.watchPath = settings.watchPath;
  status.enabled = settings.watcherEnabled;

  if (!settings.watcherEnabled) {
    emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
    return;
  }

  if (!settings.watchPath || !fs.existsSync(settings.watchPath)) {
    status.exists = false;
    status.lastError = `Ordner nicht gefunden: ${settings.watchPath}`;
    emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
    return;
  }

  status.exists = true;
  status.lastError = null;

  try {
    activeWatcher = fs.watch(settings.watchPath, (_eventType, fileName) => {
      if (!fileName || !/\.(txt|tsv)$/i.test(fileName)) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void scanWatchFolder();
      }, 600);
    });
    activeWatcher.on('error', (err) => {
      status.lastError = err.message;
      emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
    });
  } catch (err: unknown) {
    status.lastError = err instanceof Error ? err.message : String(err);
  }

  // Gentle fallback poll for filesystems where fs.watch misses events
  pollTimer = setInterval(() => {
    if (getSettings().watcherEnabled) {
      void scanWatchFolder();
    }
  }, 6000);

  // Initial scan on boot
  void scanWatchFolder();
  emitEvent({ type: 'watcher_update', status: getWatcherStatus() });
}
