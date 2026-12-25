import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { UpdateReleaseInfo, UpdateStatus } from '../shared/types.ts';
import { ROOT_DIR, closeDb, getSettings, getUpdateToken } from './db.ts';

const GITHUB_REPO_RE = /^[a-zA-Z0-9_.-]{1,100}\/[a-zA-Z0-9_.-]{1,100}$/;
const ALLOWED_GITHUB_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
  'codeload.github.com',
]);
const AUTH_ALLOWED_HOSTS = new Set(['api.github.com', 'github.com']);
const MAX_UPDATE_ZIP_BYTES = 50 * 1024 * 1024; // 50 MB compressed download cap
const MAX_UNCOMPRESSED_ENTRY_BYTES = 50 * 1024 * 1024; // 50 MB max per extracted file
const MAX_TOTAL_UNCOMPRESSED_BYTES = 150 * 1024 * 1024; // 150 MB max total extracted size
const GITHUB_FETCH_TIMEOUT_MS = 30_000;
const UPDATE_ASSET_NAME = 'Cryo-Ops-Update.zip';
const PORTABLE_ASSET_NAME = 'Cryo-Ops-Windows-Portable.zip';
const RESTART_EXIT_CODE = 42;

interface VersionManifest {
  name?: string;
  version?: string;
  defaultRepo?: string;
}

let cachedStatus: {
  latestRelease: UpdateReleaseInfo | null;
  checkedAt: string | null;
  error: string | null;
  repo: string;
} = {
  latestRelease: null,
  checkedAt: null,
  error: null,
  repo: '',
};

let updateInProgress = false;

export function isValidGithubRepo(repo: string): boolean {
  const trimmed = repo.trim();
  if (!GITHUB_REPO_RE.test(trimmed)) return false;
  if (trimmed.includes('..')) return false;
  return true;
}

export function normalizeGithubRepo(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  const ghPrefix = /^https?:\/\/(?:www\.)?github\.com\/([^/]+\/[^/]+?)(?:\.git)?(?:\/.*)?$/i;
  const m = trimmed.match(ghPrefix);
  return (m ? m[1] : trimmed).trim();
}

export function isPortableMode(): boolean {
  return process.env.CRYO_OPS_PORTABLE === '1' && Boolean(process.env.CRYO_OPS_HOME);
}

function getAppDir(): string {
  if (process.env.CRYO_OPS_APP_DIR) {
    return path.resolve(process.env.CRYO_OPS_APP_DIR);
  }
  if (isPortableMode()) {
    return path.join(ROOT_DIR, 'app');
  }
  return process.cwd();
}

export function readVersionManifest(): { appName: string; currentVersion: string; defaultRepo: string } {
  const candidates = [
    path.join(getAppDir(), 'version.json'),
    path.join(process.cwd(), 'version.json'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as VersionManifest;
        return {
          appName: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Cryo Ops',
          currentVersion: typeof parsed.version === 'string' && parsed.version.trim() ? parsed.version.trim() : '1.0.0',
          defaultRepo: typeof parsed.defaultRepo === 'string' ? parsed.defaultRepo.trim() : '',
        };
      }
    } catch {
      // try next candidate
    }
  }
  return { appName: 'Cryo Ops', currentVersion: '1.0.0', defaultRepo: '' };
}

function resolveConfiguredRepo(override?: string): string {
  if (override && override.trim()) {
    return normalizeGithubRepo(override);
  }
  const settingsRepo = getSettings().updateRepo?.trim();
  if (settingsRepo) return normalizeGithubRepo(settingsRepo);
  const envRepo = (process.env.CRYO_OPS_GITHUB_REPO ?? '').trim();
  if (envRepo) return normalizeGithubRepo(envRepo);
  return normalizeGithubRepo(readVersionManifest().defaultRepo);
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => {
        const n = Number.parseInt(part, 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function assertAllowedGithubUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Ungültige Update-URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Update-Downloads sind nur über HTTPS erlaubt.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_GITHUB_HOSTS.has(host)) {
    throw new Error(`Nicht zugelassener Download-Host: ${host}`);
  }
  return parsed;
}

async function fetchGithubSafe(
  rawUrl: string,
  options: { accept: string; token?: string; maxBytes?: number },
): Promise<Buffer> {
  let currentUrl = assertAllowedGithubUrl(rawUrl);
  const maxRedirects = 5;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const headers: Record<string, string> = {
      Accept: options.accept,
      'User-Agent': 'Cryo-Ops-Updater/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (options.token && AUTH_ALLOWED_HOSTS.has(currentUrl.hostname.toLowerCase())) {
      headers.Authorization = `Bearer ${options.token}`;
    }

    const res = await fetch(currentUrl.toString(), {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error(`Ungültige Weiterleitung (HTTP ${res.status}).`);
      currentUrl = assertAllowedGithubUrl(new URL(loc, currentUrl).toString());
      continue;
    }

    if (res.status === 404) {
      throw new Error('Repository oder Release auf GitHub nicht gefunden (HTTP 404).');
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error('Zugriff verweigert (HTTP ' + res.status + '). Prüfe Repo-Sichtbarkeit oder GitHub-Token.');
    }
    if (!res.ok) {
      throw new Error(`GitHub antwortete mit HTTP ${res.status}.`);
    }

    const limit = options.maxBytes ?? MAX_UPDATE_ZIP_BYTES;
    const declaredLen = Number(res.headers.get('content-length') ?? '0');
    if (Number.isFinite(declaredLen) && declaredLen > limit) {
      throw new Error('Update-Paket überschreitet die maximal erlaubte Dateigröße.');
    }

    const chunks: Buffer[] = [];
    let total = 0;
    const reader = res.body?.getReader();
    if (!reader) {
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    }
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel().catch(() => {});
          throw new Error('Update-Paket überschreitet die maximal erlaubte Dateigröße.');
        }
        chunks.push(Buffer.from(value));
      }
    }
    return Buffer.concat(chunks, total);
  }

  throw new Error('Zu viele Weiterleitungen beim Abruf von GitHub.');
}

export function getUpdateStatus(): UpdateStatus {
  const manifest = readVersionManifest();
  const repo = resolveConfiguredRepo();
  const hasToken = Boolean(getUpdateToken());
  const latest = cachedStatus.repo === repo ? cachedStatus.latestRelease : null;
  const updateAvailable = Boolean(latest && compareSemver(latest.version, manifest.currentVersion) > 0);
  return {
    appName: manifest.appName,
    currentVersion: manifest.currentVersion,
    portable: isPortableMode(),
    repo,
    hasToken,
    updateAvailable,
    latestRelease: latest,
    checkedAt: cachedStatus.repo === repo ? cachedStatus.checkedAt : null,
    error: cachedStatus.repo === repo ? cachedStatus.error : null,
  };
}

interface GithubReleaseAsset {
  name?: string;
  url?: string;
  browser_download_url?: string;
  size?: number;
}

interface GithubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GithubReleaseAsset[];
}

export async function checkForUpdate(repoOverride?: string): Promise<UpdateStatus> {
  const manifest = readVersionManifest();
  const repo = resolveConfiguredRepo(repoOverride);
  const token = getUpdateToken();
  const checkedAt = new Date().toISOString();

  if (!repo) {
    return {
      appName: manifest.appName,
      currentVersion: manifest.currentVersion,
      portable: isPortableMode(),
      repo: '',
      hasToken: Boolean(token),
      updateAvailable: false,
      latestRelease: null,
      checkedAt,
      error: 'Bitte zuerst das GitHub-Repository (z. B. Benutzername/cryo-ops) eintragen.',
    };
  }

  if (!isValidGithubRepo(repo)) {
    return {
      appName: manifest.appName,
      currentVersion: manifest.currentVersion,
      portable: isPortableMode(),
      repo,
      hasToken: Boolean(token),
      updateAvailable: false,
      latestRelease: null,
      checkedAt,
      error: 'Ungültiges Format. Bitte „Benutzername/Repo-Name“ verwenden.',
    };
  }

  try {
    const buf = await fetchGithubSafe(`https://api.github.com/repos/${repo}/releases/latest`, {
      accept: 'application/vnd.github+json',
      token,
      maxBytes: 2 * 1024 * 1024,
    });
    const payload = JSON.parse(buf.toString('utf8')) as GithubReleasePayload;
    const tagName = String(payload.tag_name ?? '').trim();
    if (!tagName) {
      throw new Error('Release enthält kein gültiges Versions-Tag.');
    }
    const version = tagName.replace(/^v/i, '');
    const assets = Array.isArray(payload.assets) ? payload.assets : [];
    const updateAsset = assets.find((a) => a.name === UPDATE_ASSET_NAME);
    const portableAsset = assets.find((a) => a.name === PORTABLE_ASSET_NAME);

    // For private repos, the API asset URL with Accept: application/octet-stream works with Bearer token
    const updateDownloadUrl = updateAsset
      ? token && updateAsset.url
        ? updateAsset.url
        : (updateAsset.browser_download_url ?? null)
      : null;
    const portableDownloadUrl = portableAsset?.browser_download_url ?? null;

    if (updateDownloadUrl) assertAllowedGithubUrl(updateDownloadUrl);
    if (portableDownloadUrl) assertAllowedGithubUrl(portableDownloadUrl);

    const release: UpdateReleaseInfo = {
      version,
      tagName,
      name: String(payload.name ?? tagName),
      body: String(payload.body ?? ''),
      publishedAt: payload.published_at ?? null,
      htmlUrl:
        typeof payload.html_url === 'string' && payload.html_url.startsWith('https://github.com/')
          ? payload.html_url
          : `https://github.com/${repo}/releases`,
      portableDownloadUrl,
      updateDownloadUrl,
      updateAssetSize: typeof updateAsset?.size === 'number' ? updateAsset.size : null,
    };

    cachedStatus = { latestRelease: release, checkedAt, error: null, repo };
    return getUpdateStatus();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    cachedStatus = { latestRelease: null, checkedAt, error: msg, repo };
    return getUpdateStatus();
  }
}

// Pure-Node ZIP extractor (supports Store method 0 & Deflate method 8) with strict ZipSlip confinement.
export function extractZipSafely(zipBuffer: Buffer, targetDir: string): number {
  const resolvedTarget = path.resolve(targetDir);
  fs.mkdirSync(resolvedTarget, { recursive: true });

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from end of buffer
  const minEocdOffset = Math.max(0, zipBuffer.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= minEocdOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Update-Datei ist kein gültiges ZIP-Archiv.');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > zipBuffer.length || totalEntries > 5000) {
    throw new Error('Ungültige ZIP-Struktur im Update-Archiv.');
  }

  let offset = cdOffset;
  let filesWritten = 0;
  let totalUncompressedBytes = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > zipBuffer.length || zipBuffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Beschädigter ZIP-Eintrag im Update-Archiv.');
    }
    const method = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(offset + 24);
    const nameLen = zipBuffer.readUInt16LE(offset + 28);
    const extraLen = zipBuffer.readUInt16LE(offset + 30);
    const commentLen = zipBuffer.readUInt16LE(offset + 32);
    const externalAttr = zipBuffer.readUInt32LE(offset + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(offset + 42);

    const rawName = zipBuffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;

    // Reject symlinks (Unix file mode 0120000 in upper 16 bits of external attributes)
    const unixMode = (externalAttr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`Unsicherer Symlink im Update-Archiv abgelehnt: ${rawName}`);
    }

    // Guard against oversized entries / decompression bombs before inflating
    if (uncompressedSize > MAX_UNCOMPRESSED_ENTRY_BYTES) {
      throw new Error(`Datei im Update-Archiv überschreitet das Größenlimit: ${rawName}`);
    }
    if (totalUncompressedBytes + uncompressedSize > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error('Entpackte Gesamtgröße des Update-Archivs überschreitet das Sicherheitslimit.');
    }

    const normalized = rawName.replace(/\\/g, '/');
    if (
      !normalized ||
      normalized.includes('\0') ||
      normalized.startsWith('/') ||
      /^[a-zA-Z]:/.test(normalized) ||
      normalized.split('/').some((seg) => seg === '..')
    ) {
      throw new Error(`Unsicherer Pfad im Update-Archiv abgelehnt: ${rawName}`);
    }

    const destPath = path.resolve(resolvedTarget, normalized);
    if (destPath !== resolvedTarget && !destPath.startsWith(resolvedTarget + path.sep)) {
      throw new Error(`Pfad verlässt Zielverzeichnis: ${rawName}`);
    }

    if (normalized.endsWith('/')) {
      fs.mkdirSync(destPath, { recursive: true });
      continue;
    }

    if (
      localHeaderOffset + 30 > zipBuffer.length ||
      zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      throw new Error('Ungültiger Local Header im Update-Archiv.');
    }
    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) {
      throw new Error('Update-Archiv ist abgeschnitten.');
    }

    const compressedData = zipBuffer.subarray(dataStart, dataEnd);
    let content: Buffer;
    if (method === 0) {
      content = compressedData;
    } else if (method === 8) {
      try {
        content = zlib.inflateRawSync(compressedData, {
          maxOutputLength: Math.min(
            MAX_UNCOMPRESSED_ENTRY_BYTES,
            MAX_TOTAL_UNCOMPRESSED_BYTES - totalUncompressedBytes,
          ),
        });
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'ERR_BUFFER_TOO_LARGE' || code === 'ERR_OUT_OF_RANGE') {
          throw new Error(`Update-Archiv überschreitet das Entpack-Sicherheitslimit (${normalized}).`);
        }
        throw err;
      }
    } else {
      throw new Error(`Nicht unterstützte ZIP-Kompression (Methode ${method}).`);
    }

    if (content.length !== uncompressedSize) {
      throw new Error(`Größenprüfung fehlgeschlagen für ${normalized}.`);
    }
    totalUncompressedBytes += content.length;
    if (totalUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error('Entpackte Gesamtgröße des Update-Archivs überschreitet das Sicherheitslimit.');
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, content);
    filesWritten++;
  }

  return filesWritten;
}

export async function applyPortableUpdate(
  repoOverride?: string,
): Promise<{ version: string; filesWritten: number; restarting: boolean }> {
  if (!isPortableMode()) {
    throw new Error(
      'Automatische Installation ist nur in der portablen Windows-Version (Cryo-Ops-Start.bat) aktiv.',
    );
  }
  if (updateInProgress) {
    throw new Error('Es läuft bereits eine Update-Installation.');
  }

  updateInProgress = true;
  const stageDir = path.join(ROOT_DIR, 'app-next');
  try {
    const status = await checkForUpdate(repoOverride);
    if (status.error) {
      throw new Error(status.error);
    }
    const release = status.latestRelease;
    if (!release) {
      throw new Error('Kein Release auf GitHub gefunden.');
    }
    if (!release.updateDownloadUrl) {
      throw new Error(`Im Release ${release.tagName} fehlt das Update-Paket (${UPDATE_ASSET_NAME}).`);
    }

    const token = getUpdateToken();
    const zipBuffer = await fetchGithubSafe(release.updateDownloadUrl, {
      accept: 'application/octet-stream',
      token,
      maxBytes: MAX_UPDATE_ZIP_BYTES,
    });

    // Clean any previous staging folder and extract safely into app-next/
    fs.rmSync(stageDir, { recursive: true, force: true });
    const filesWritten = extractZipSafely(zipBuffer, stageDir);

    // Verify essential files exist before signaling Cryo-Ops-Start.bat to swap
    const requiredFiles = [
      path.join(stageDir, 'server.cjs'),
      path.join(stageDir, 'dist', 'index.html'),
      path.join(stageDir, 'version.json'),
    ];
    for (const reqFile of requiredFiles) {
      if (!fs.existsSync(reqFile)) {
        fs.rmSync(stageDir, { recursive: true, force: true });
        throw new Error('Update-Paket ist unvollständig – vorherige Version bleibt unverändert.');
      }
    }

    // Schedule graceful shutdown with exit code 42 so Cryo-Ops-Start.bat swaps app/ and restarts
    setTimeout(() => {
      try {
        closeDb();
      } catch {
        // ignore
      }
      process.exit(RESTART_EXIT_CODE);
    }, 450);

    return { version: release.version, filesWritten, restarting: true };
  } catch (err) {
    fs.rmSync(stageDir, { recursive: true, force: true });
    updateInProgress = false;
    throw err;
  }
}
