import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  ExcludeFlags,
  RouteFlag,
  ScannerBandKey,
  ScannerDays,
  ScannerFeeConfig,
  ServerEvent,
} from './shared/types.ts';
import {
  DEFAULT_EXCLUDE_FLAGS,
  IMPORTED_LOGS_DIR,
  SAMPLE_LOGS_DIR,
  clearSessionFrozenPrices,
  closeDb,
  createSession,
  deleteSession,
  ensureDirectories,
  getDb,
  getItemPriceHistory,
  getItemSnapshots,
  getMarketItemById,
  getRefineryMarketPrices,
  getRegionPriceQuotes,
  getRegions,
  getScannerCandidateTypeIds,
  getScannerRegionScans,
  getSessionDetail,
  getSettings,
  getSyncCacheTimestamp,
  listMarketGroups,
  listSessions,
  runArbitrageScanQuery,
  runLiquidityScanQuery,
  runShortageScanQuery,
  searchMarketItems,
  setUpdateToken,
  updateSession,
  updateSettings,
  upsertItemTypes,
} from './server/db.ts';
import {
  applyPortableUpdate,
  checkForUpdate,
  getUpdateStatus,
  isPortableMode,
  isValidGithubRepo,
  normalizeGithubRepo,
} from './server/updater.ts';
import {
  abortActiveScanner,
  abortActiveSync,
  compareItemAcrossRegions,
  estimatePriceSync,
  getEsiBudgetStatus,
  getEsiStats,
  getScannerJobStatus,
  getSyncStatus,
  loadMarketGroupDetails,
  resolveNamesViaEsi,
  resolveOrderStations,
  resolveScannerArbitrageMetadata,
  resolveSessionEntities,
  runPriceSync,
  runRegionBulkOrderScan,
  runScannerHistorySync,
  searchItemsViaEsiFallback,
  setEsiEmitter,
  syncAllRegions,
  syncMarketGroupsTree,
} from './server/esi.ts';
import {
  getWatcherStatus,
  restartWatcher,
  scanWatchFolder,
  setWatcherEmitter,
  stopWatcher,
} from './server/watcher.ts';
import {
  evaluateIndustryBlueprint,
  evaluatePiSchematics,
  getBlueprintRelatedTypeIds,
  getIndustrySdeStats,
  getPiRelatedTypeIds,
  searchIndustryBlueprints,
  type IndustryPriceMetric,
} from './server/sdeIndustry.ts';
import { computeOfflineRouteJumps } from './server/sdeRouting.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === 'production';
const MAX_SSE_CLIENTS = 50;
const SSE_KEEPALIVE_MS = 25_000;
const MAX_IMPORT_TEXT_BYTES = 4 * 1024 * 1024;

// Strict input parsing helpers
function parsePositiveInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseOptionalPositiveInt(val: unknown): number | null | undefined {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

// SSE clients registry
const sseClients = new Set<Response>();
let sseKeepaliveTimer: NodeJS.Timeout | null = null;

function broadcast(event: ServerEvent): void {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function cleanupAndExit(exitCode: number): void {
  if (sseKeepaliveTimer) {
    clearInterval(sseKeepaliveTimer);
    sseKeepaliveTimer = null;
  }
  stopWatcher();
  abortActiveSync();
  abortActiveScanner();
  for (const client of sseClients) {
    try {
      client.end();
    } catch {
      // ignore
    }
  }
  sseClients.clear();
  try {
    closeDb();
  } catch {
    // ignore
  }
  process.exit(exitCode);
}

function parseExcludeFromQuery(query: Request['query']): ExcludeFlags {
  const toBool = (v: unknown) => v === 'true' || v === '1';
  if (
    query.nullsec === undefined &&
    query.lowsec === undefined &&
    query.highsec === undefined &&
    query.npcStations === undefined &&
    query.playerStations === undefined
  ) {
    return getSettings().excludeFlags;
  }
  return {
    ...DEFAULT_EXCLUDE_FLAGS,
    nullsec: toBool(query.nullsec),
    lowsec: toBool(query.lowsec),
    highsec: toBool(query.highsec),
    npcStations: toBool(query.npcStations),
    playerStations: toBool(query.playerStations),
  };
}

function parseExcludeFromBody(body: Record<string, unknown>): ExcludeFlags {
  if (body.excludeFlags && typeof body.excludeFlags === 'object') {
    const f = body.excludeFlags as Record<string, unknown>;
    return {
      ...DEFAULT_EXCLUDE_FLAGS,
      nullsec: Boolean(f.nullsec),
      lowsec: Boolean(f.lowsec),
      highsec: Boolean(f.highsec),
      npcStations: Boolean(f.npcStations),
      playerStations: Boolean(f.playerStations),
    };
  }
  return getSettings().excludeFlags;
}

async function startServer(): Promise<void> {
  ensureDirectories();
  getDb();
  setWatcherEmitter(broadcast);
  setEsiEmitter(broadcast);

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  // SSE keepalive prevents idle proxies from dropping long-lived event streams
  sseKeepaliveTimer = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(': ping\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, SSE_KEEPALIVE_MS);

  // SSE endpoint for live watcher & ESI progress updates
  app.get('/api/events', (req: Request, res: Response) => {
    if (sseClients.size >= MAX_SSE_CLIENTS) {
      res.status(503).json({ error: 'Zu viele gleichzeitige Live-Verbindungen.' });
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'watcher_update', status: getWatcherStatus() })}\n\n`);
    res.write(`data: ${JSON.stringify({ type: 'sync_progress', status: getSyncStatus() })}\n\n`);
    res.write(`data: ${JSON.stringify({ type: 'scanner_progress', status: getScannerJobStatus() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Settings & Watcher
  app.get('/api/settings', (_req, res) => {
    res.json({ settings: getSettings(), watcher: getWatcherStatus() });
  });

  app.put('/api/settings', (req, res) => {
    const body = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (typeof body.watchPath === 'string') {
      const cleaned = body.watchPath.trim();
      if (cleaned.includes('\0') || cleaned.length > 500) {
        res.status(400).json({ error: 'Ungültiger Ordnerpfad.' });
        return;
      }
      patch.watchPath = cleaned;
    }
    if (body.activeSessionId === null || typeof body.activeSessionId === 'string') {
      patch.activeSessionId = body.activeSessionId;
    }
    if (body.defaultRegionId !== undefined) {
      const rid = parsePositiveInt(body.defaultRegionId);
      if (rid === null) {
        res.status(400).json({ error: 'Ungültige Standard-Region-ID.' });
        return;
      }
      patch.defaultRegionId = rid;
    }
    if (typeof body.defaultPayoutRate === 'number' && Number.isFinite(body.defaultPayoutRate)) {
      patch.defaultPayoutRate = Math.max(0, Math.min(200, body.defaultPayoutRate));
    }
    if (typeof body.watcherEnabled === 'boolean') patch.watcherEnabled = body.watcherEnabled;
    if (body.excludeFlags && typeof body.excludeFlags === 'object') {
      patch.excludeFlags = { ...DEFAULT_EXCLUDE_FLAGS, ...body.excludeFlags };
    }
    if (typeof body.updateRepo === 'string') {
      const normalized = normalizeGithubRepo(body.updateRepo);
      if (normalized && !isValidGithubRepo(normalized)) {
        res.status(400).json({ error: 'Ungültiges GitHub-Repository. Bitte „Benutzername/Repo-Name“ verwenden.' });
        return;
      }
      patch.updateRepo = normalized;
    }
    if (typeof body.updateToken === 'string') {
      setUpdateToken(body.updateToken);
    } else if (body.clearUpdateToken === true) {
      setUpdateToken(null);
    }

    const updated = updateSettings(patch);
    if ('watchPath' in patch || 'watcherEnabled' in patch) {
      restartWatcher();
    }
    res.json({ settings: updated, watcher: getWatcherStatus(), update: getUpdateStatus() });
  });

  // Cryo Ops Updates (GitHub Releases)
  app.get('/api/update/status', (_req, res) => {
    res.json(getUpdateStatus());
  });

  app.post('/api/update/check', async (req, res) => {
    try {
      const repoOverride = typeof req.body?.repo === 'string' ? req.body.repo : undefined;
      const status = await checkForUpdate(repoOverride);
      res.json(status);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/update/apply', async (req, res) => {
    try {
      const repoOverride = typeof req.body?.repo === 'string' ? req.body.repo : undefined;
      const result = await applyPortableUpdate(repoOverride);
      res.json(result);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Clean shutdown for portable Windows tray launcher & in-app Beenden button
  app.post('/api/app/shutdown', (req, res) => {
    if (!isPortableMode()) {
      res.status(403).json({ error: 'Beenden über die App ist nur im Portable-Modus verfügbar.' });
      return;
    }
    const remote = req.socket.remoteAddress ?? '';
    const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    if (!isLoopback) {
      res.status(403).json({ error: 'Zugriff nur lokal erlaubt.' });
      return;
    }

    res.json({ ok: true });
    setTimeout(() => cleanupAndExit(0), 200);
  });

  app.post('/api/watcher/scan', async (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined;
    const result = await scanWatchFolder(sessionId);
    res.json({ result, watcher: getWatcherStatus() });
  });

  // Copies the example EVE TSV into the watched inbox so user can test cut-and-move immediately
  app.post('/api/watcher/drop-sample', async (req, res) => {
    const settings = getSettings();
    const src = path.join(SAMPLE_LOGS_DIR, 'example-fleet-loot.txt');
    if (!fs.existsSync(src)) {
      res.status(404).json({ error: 'Beispieldatei nicht gefunden.' });
      return;
    }
    if (!fs.existsSync(settings.watchPath)) {
      fs.mkdirSync(settings.watchPath, { recursive: true });
    }
    const targetName = `Fleet_Loot_Sample_${Date.now()}.txt`;
    fs.copyFileSync(src, path.join(settings.watchPath, targetName));
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined;
    const result = await scanWatchFolder(sessionId);
    res.json({ dropped: targetName, result, watcher: getWatcherStatus() });
  });

  // Sessions CRUD
  app.get('/api/sessions', (_req, res) => {
    res.json({ sessions: listSessions(), activeSessionId: getSettings().activeSessionId });
  });

  app.post('/api/sessions', (req, res) => {
    const name = String(req.body?.name ?? '').trim().slice(0, 160);
    if (!name) {
      res.status(400).json({ error: 'Session-Name ist erforderlich.' });
      return;
    }
    const priceRegionId =
      req.body?.priceRegionId !== undefined ? parsePositiveInt(req.body.priceRegionId) : null;
    if (req.body?.priceRegionId !== undefined && priceRegionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    const payoutRate =
      typeof req.body?.payoutRate === 'number' && Number.isFinite(req.body.payoutRate)
        ? Math.max(0, Math.min(200, req.body.payoutRate))
        : undefined;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 5000) : '';
    const session = createSession({
      name,
      payoutRate,
      priceRegionId: priceRegionId ?? undefined,
      notes,
    });
    broadcast({ type: 'sessions_changed' });
    res.status(201).json({ session });
  });

  app.get('/api/sessions/:id', (req, res) => {
    const flags = parseExcludeFromQuery(req.query);
    const detail = getSessionDetail(req.params.id, flags);
    if (!detail) {
      res.status(404).json({ error: 'Session nicht gefunden.' });
      return;
    }
    res.json(detail);
  });

  app.patch('/api/sessions/:id', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const sanitized: Record<string, unknown> = { ...body };
    if (typeof body.name === 'string') sanitized.name = body.name.trim().slice(0, 160);
    if (typeof body.notes === 'string') sanitized.notes = body.notes.slice(0, 5000);
    if (body.payoutRate !== undefined) {
      const rate = Number(body.payoutRate);
      if (!Number.isFinite(rate)) {
        res.status(400).json({ error: 'Ungültige Auszahlungsrate.' });
        return;
      }
      sanitized.payoutRate = Math.max(0, Math.min(200, rate));
    }
    if (body.orcaTaxRate !== undefined) {
      const taxRate = Number(body.orcaTaxRate);
      if (!Number.isFinite(taxRate)) {
        res.status(400).json({ error: 'Ungültige Orca-Tax-Rate.' });
        return;
      }
      sanitized.orcaTaxRate = Math.max(0, Math.min(10, taxRate));
    }
    if (body.orcaTaxExcludedPilots !== undefined) {
      if (!Array.isArray(body.orcaTaxExcludedPilots)) {
        res.status(400).json({ error: 'Ungültige Pilotenliste für Orca-Tax.' });
        return;
      }
      sanitized.orcaTaxExcludedPilots = body.orcaTaxExcludedPilots
        .map((p) => String(p).trim())
        .filter((p) => p.length > 0 && p.length <= 160);
    }
    if (body.orcaTaxPaidPilots !== undefined) {
      if (!Array.isArray(body.orcaTaxPaidPilots)) {
        res.status(400).json({ error: 'Ungültige Pilotenliste für bezahlte Orca-Tax.' });
        return;
      }
      sanitized.orcaTaxPaidPilots = body.orcaTaxPaidPilots
        .slice(0, 500)
        .map((p) => String(p).trim())
        .filter((p) => p.length > 0 && p.length <= 160);
    }
    if (body.useLivePrices !== undefined) {
      sanitized.useLivePrices = body.useLivePrices === true;
    }
    if (body.priceRegionId !== undefined) {
      const rid = parsePositiveInt(body.priceRegionId);
      if (rid === null) {
        res.status(400).json({ error: 'Ungültige Region-ID.' });
        return;
      }
      sanitized.priceRegionId = rid;
    }
    const updated = updateSession(req.params.id, sanitized);
    if (!updated) {
      res.status(404).json({ error: 'Session nicht gefunden.' });
      return;
    }
    broadcast({ type: 'sessions_changed' });
    res.json({ session: updated });
  });

  app.delete('/api/sessions/:id', (req, res) => {
    const deleteFiles = req.query.deleteFiles === 'true' || req.body?.deleteFiles === true;
    const outcome = deleteSession(req.params.id, deleteFiles);
    if (!outcome.deleted) {
      res.status(404).json({ error: 'Session nicht gefunden.' });
      return;
    }
    broadcast({ type: 'sessions_changed' });
    broadcast({
      type: 'toast',
      level: 'info',
      message: deleteFiles
        ? `Session gelöscht (${outcome.filesRemoved} Log-Datei(en) entfernt).`
        : 'Session gelöscht (archivierte Logs bleiben in imported-logs/).',
    });
    res.json(outcome);
  });

  // Resolve Character & Item Type IDs + optionally switch unlocked session back to live prices on explicit button press
  app.post('/api/sessions/:id/resolve-esi', async (req, res) => {
    try {
      const detail = getSessionDetail(req.params.id);
      if (!detail) {
        res.status(404).json({ error: 'Session nicht gefunden.' });
        return;
      }
      if (req.body?.refreshPrices === true && detail.session.status !== 'archived') {
        clearSessionFrozenPrices(req.params.id);
      }
      const resolved = await resolveSessionEntities(req.params.id);
      const updated = getSessionDetail(req.params.id);
      broadcast({ type: 'sessions_changed' });
      res.json({ resolved, detail: updated });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: msg });
    }
  });

  // Manual file upload fallback (saves into watch folder and triggers cut-and-move)
  app.post('/api/sessions/:id/import-text', async (req, res) => {
    const sessionId = req.params.id;
    const detail = getSessionDetail(sessionId);
    if (!detail) {
      res.status(404).json({ error: 'Session nicht gefunden.' });
      return;
    }
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    if (!content.trim()) {
      res.status(400).json({ error: 'Dateiinhalt ist leer.' });
      return;
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_IMPORT_TEXT_BYTES) {
      res.status(413).json({ error: 'Dateiinhalt überschreitet das Limit von 4 MB.' });
      return;
    }
    const rawFileName = path
      .basename(String(req.body?.fileName ?? `upload_${Date.now()}.txt`))
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/^\.+/, '');
    const baseName = rawFileName || `upload_${Date.now()}.txt`;
    const safeName = /\.(txt|tsv)$/i.test(baseName) ? baseName : `${baseName}.txt`;

    const settings = getSettings();
    const watchRoot = path.resolve(settings.watchPath);
    if (!fs.existsSync(watchRoot)) fs.mkdirSync(watchRoot, { recursive: true });
    const targetPath = path.resolve(watchRoot, safeName);
    if (!targetPath.startsWith(watchRoot + path.sep)) {
      res.status(400).json({ error: 'Ungültiger Dateiname.' });
      return;
    }

    fs.writeFileSync(targetPath, content, 'utf8');
    const result = await scanWatchFolder(sessionId);
    res.json({ result, detail: getSessionDetail(sessionId) });
  });

  // Market & Regions
  app.get('/api/market/regions', (_req, res) => {
    res.json({ regions: getRegions() });
  });

  app.post('/api/market/regions/sync', async (_req, res) => {
    try {
      const count = await syncAllRegions();
      res.json({ count, regions: getRegions() });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/market/stats', (_req, res) => {
    res.json({ stats: getEsiStats(), sync: getSyncStatus() });
  });

  app.get('/api/market/groups', (_req, res) => {
    res.json({ groups: listMarketGroups() });
  });

  app.post('/api/market/groups/sync', (req, res) => {
    const force = req.body?.force === true;
    syncMarketGroupsTree(force).catch(() => {});
    res.status(202).json({ status: getSyncStatus() });
  });

  app.post('/api/market/groups/:id/load', async (req, res) => {
    try {
      const gid = parsePositiveInt(req.params.id);
      if (gid === null) {
        res.status(400).json({ error: 'Ungültige Gruppen-ID.' });
        return;
      }
      const loaded = await loadMarketGroupDetails(gid);
      res.json({ loaded, groups: listMarketGroups() });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/market/items', (req, res) => {
    const regionId =
      req.query.regionId !== undefined && req.query.regionId !== ''
        ? parsePositiveInt(req.query.regionId)
        : getSettings().defaultRegionId;
    if (regionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const groupId = parseOptionalPositiveInt(req.query.groupId);
    if (groupId === undefined) {
      res.status(400).json({ error: 'Ungültige Gruppen-ID.' });
      return;
    }
    const rawTypeIds = typeof req.query.typeIds === 'string' ? req.query.typeIds : undefined;
    const typeIds = rawTypeIds !== undefined
      ? rawTypeIds.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0)
      : undefined;
    const rawLimit = Number(req.query.limit ?? 200);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(500, Math.floor(rawLimit))) : 200;
    const excludeFlags = parseExcludeFromQuery(req.query);
    const items = searchMarketItems({ query, groupId, typeIds, regionId, excludeFlags, limit });
    res.json({ items });
  });

  app.post('/api/market/stations/resolve', async (req, res) => {
    try {
      const rawLocations = Array.isArray(req.body?.locations) ? req.body.locations : [];
      const locations = rawLocations
        .map((entry: unknown) => {
          const obj = (entry ?? {}) as Record<string, unknown>;
          return {
            locationId: Number(obj.locationId),
            systemId: obj.systemId != null ? Number(obj.systemId) : null,
          };
        })
        .filter((l: { locationId: number }) => Number.isInteger(l.locationId) && l.locationId > 0)
        .slice(0, 100);
      if (locations.length === 0) {
        res.json({ npcResolved: 0, systemsResolved: 0, playerStructures: 0 });
        return;
      }
      const result = await resolveOrderStations(locations);
      res.json(result);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/market/items/lookup-esi', async (req, res) => {
    try {
      const q = String(req.body?.query ?? '').trim();
      if (!q) {
        res.status(400).json({ error: 'Suchbegriff fehlt.' });
        return;
      }
      const found = await searchItemsViaEsiFallback(q);
      res.json({ found });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/routes/jumps', (req, res) => {
    const from = parsePositiveInt(req.query.from);
    const to = parsePositiveInt(req.query.to);
    if (from === null || to === null) {
      res.status(400).json({ error: 'Ungültige System-IDs.' });
      return;
    }
    const shortestJumps = computeOfflineRouteJumps(from, to, 'shortest');
    const secureJumps = computeOfflineRouteJumps(from, to, 'secure');
    res.json({ from, to, shortestJumps, secureJumps });
  });

  app.get('/api/market/items/:typeId/compare', (req, res) => {
    const typeId = Number(req.params.typeId);
    if (!Number.isInteger(typeId) || typeId <= 0) {
      res.status(400).json({ error: 'Ungültige Item-ID.' });
      return;
    }
    const excludeFlags = parseExcludeFromQuery(req.query);
    const quotes = getRegionPriceQuotes(typeId, excludeFlags);
    let lastFetchedAt: string | null = null;
    for (const q of quotes) {
      if (q.fetchedAt && (!lastFetchedAt || q.fetchedAt > lastFetchedAt)) {
        lastFetchedAt = q.fetchedAt;
      }
    }
    res.json({ quotes, lastFetchedAt });
  });

  app.post('/api/market/items/:typeId/compare', async (req, res) => {
    const typeId = Number(req.params.typeId);
    if (!Number.isInteger(typeId) || typeId <= 0) {
      res.status(400).json({ error: 'Ungültige Item-ID.' });
      return;
    }

    const scope = req.body?.scope === 'all' ? 'all' : 'hubs';
    const excludeFlags = parseExcludeFromBody((req.body ?? {}) as Record<string, unknown>);
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeLine = (payload: Record<string, unknown>) => {
      if (!res.writableEnded && !res.destroyed && !abort.signal.aborted) {
        res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    try {
      let targetRegions = getRegions();
      if (scope === 'all' && targetRegions.length < 15) {
        writeLine({ type: 'status', message: 'Lade alle K-Space-Regionen aus ESI…' });
        await syncAllRegions();
        targetRegions = getRegions();
        writeLine({ type: 'regions', regions: targetRegions });
      }
      if (scope === 'hubs') {
        targetRegions = targetRegions.filter((r) => r.isHub);
      }

      const existingQuotes = getRegionPriceQuotes(typeId, excludeFlags);
      const cachedQuotes = new Map(existingQuotes.map((q) => [q.regionId, q]));

      writeLine({ type: 'start', total: targetRegions.length });
      const stats = await compareItemAcrossRegions({
        typeId,
        regions: targetRegions,
        excludeFlags,
        cachedQuotes,
        signal: abort.signal,
        onQuote: (quote, completed, total, ruleExceeded) => {
          writeLine({ type: 'quote', quote, completed, total, ruleExceeded });
        },
      });
      writeLine({ type: 'done', fetched: stats.fetched, ruleExceeded: stats.ruleExceeded });
    } catch (err: unknown) {
      writeLine({ type: 'error', error: err instanceof Error ? err.message : String(err) });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  app.get('/api/market/items/:typeId', (req, res) => {
    const typeId = parsePositiveInt(req.params.typeId);
    if (typeId === null) {
      res.status(400).json({ error: 'Ungültige Item-ID.' });
      return;
    }
    const regionId =
      req.query.regionId !== undefined && req.query.regionId !== ''
        ? parsePositiveInt(req.query.regionId)
        : getSettings().defaultRegionId;
    if (regionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    const excludeFlags = parseExcludeFromQuery(req.query);

    const dbMatch = getMarketItemById(typeId, regionId, excludeFlags);
    const history = getItemPriceHistory(regionId, typeId, 500);
    const snap = getItemSnapshots(regionId, typeId, excludeFlags);

    res.json({
      item: dbMatch ?? {
        typeId,
        name: `Type #${typeId}`,
        marketGroupId: null,
      },
      regionId,
      history,
      snapshots: snap.snapshots,
      topSellOrders: snap.topSellOrders,
      topBuyOrders: snap.topBuyOrders,
      filteredSummary: snap.latestSummary,
      marketDepth: snap.marketDepth,
      syncMeta: {
        ordersFetchedAt: getSyncCacheTimestamp(regionId, typeId, 'orders'),
        historyFetchedAt: getSyncCacheTimestamp(regionId, typeId, 'history'),
      },
    });
  });

  app.post('/api/market/sync/estimate', (req, res) => {
    const regionId =
      req.body?.regionId !== undefined && req.body?.regionId !== ''
        ? parsePositiveInt(req.body.regionId)
        : getSettings().defaultRegionId;
    if (regionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    const typeIds = Array.isArray(req.body?.typeIds)
      ? req.body.typeIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    const includeHistory = req.body?.includeHistory !== false;
    const includeOrders = req.body?.includeOrders !== false;
    const forceHistory = req.body?.forceHistory === true;
    const estimate = estimatePriceSync({ regionId, typeIds, includeHistory, includeOrders, forceHistory });
    res.json({ estimate });
  });

  app.post('/api/market/sync/start', (req, res) => {
    const regionId =
      req.body?.regionId !== undefined && req.body?.regionId !== ''
        ? parsePositiveInt(req.body.regionId)
        : getSettings().defaultRegionId;
    if (regionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    const typeIds = Array.isArray(req.body?.typeIds)
      ? req.body.typeIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    const includeHistory = req.body?.includeHistory !== false;
    const includeOrders = req.body?.includeOrders !== false;
    const forceHistory = req.body?.forceHistory === true;

    if (typeIds.length === 0) {
      res.status(400).json({ error: 'Keine Items zum Abrufen ausgewählt.' });
      return;
    }
    if (!includeHistory && !includeOrders) {
      res.status(400).json({ error: 'Mindestens Live-Orders oder Market History muss aktiv sein.' });
      return;
    }
    if (getSyncStatus().running) {
      res.status(409).json({ error: 'Es läuft bereits ein Abruf.' });
      return;
    }

    runPriceSync({ regionId, typeIds, includeHistory, includeOrders, forceHistory }).catch(() => {});
    res.status(202).json({ status: getSyncStatus() });
  });

  app.post('/api/market/sync/abort', (_req, res) => {
    abortActiveSync();
    res.json({ ok: true, status: getSyncStatus() });
  });

  // ============================================================================
  // Refinery Calculator Price Lookup & Live ESI Sync
  // ============================================================================

  app.post('/api/refinery/prices', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const regionId =
      body.regionId !== undefined && body.regionId !== ''
        ? parsePositiveInt(body.regionId)
        : getSettings().defaultRegionId;
    if (regionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 250) : [];
    const items = rawItems
      .map((entry) => {
        if (typeof entry === 'string') {
          return { name: entry.trim().slice(0, 140), typeId: null as number | null };
        }
        if (entry && typeof entry === 'object') {
          const obj = entry as Record<string, unknown>;
          const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 140) : '';
          const tid = parsePositiveInt(obj.typeId);
          return { name, typeId: tid };
        }
        return { name: '', typeId: null as number | null };
      })
      .filter((it) => it.name.length > 0);

    const excludeFlags = getSettings().excludeFlags;
    const quotes = getRefineryMarketPrices({ items, regionId, excludeFlags });
    res.json({ regionId, quotes });
  });

  app.post('/api/refinery/sync-prices', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const regionId =
      body.regionId !== undefined && body.regionId !== ''
        ? parsePositiveInt(body.regionId)
        : getSettings().defaultRegionId;
    if (regionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    if (getSyncStatus().running) {
      res.status(409).json({ error: 'Es läuft bereits ein ESI-Preisabruf.' });
      return;
    }
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 250) : [];
    const parsedItems = rawItems
      .map((entry) => {
        if (typeof entry === 'string') {
          return { name: entry.trim().slice(0, 140), typeId: null as number | null };
        }
        if (entry && typeof entry === 'object') {
          const obj = entry as Record<string, unknown>;
          const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 140) : '';
          const tid = parsePositiveInt(obj.typeId);
          return { name, typeId: tid };
        }
        return { name: '', typeId: null as number | null };
      })
      .filter((it) => it.name.length > 0);

    if (parsedItems.length === 0) {
      res.status(400).json({ error: 'Keine Items für den Preisabruf angegeben.' });
      return;
    }

    try {
      const existingQuotes = getRefineryMarketPrices({
        items: parsedItems,
        regionId,
        excludeFlags: getSettings().excludeFlags,
      });

      const unresolvedNames: string[] = [];
      const typeIdSet = new Set<number>();
      for (const it of parsedItems) {
        const lower = it.name.toLowerCase();
        const tid = existingQuotes[lower]?.typeId ?? it.typeId ?? null;
        if (tid != null) {
          typeIdSet.add(tid);
        } else {
          unresolvedNames.push(it.name);
        }
      }

      if (unresolvedNames.length > 0) {
        const resolved = await resolveNamesViaEsi(Array.from(new Set(unresolvedNames)));
        if (resolved.inventoryTypes.length > 0) {
          upsertItemTypes(
            resolved.inventoryTypes.map((t) => ({
              typeId: t.id,
              name: t.name,
            })),
          );
          for (const t of resolved.inventoryTypes) {
            typeIdSet.add(t.id);
          }
        }
      }

      const typeIds = Array.from(typeIdSet);
      if (typeIds.length === 0) {
        res.status(404).json({ error: 'Keine passenden ESI-Item-IDs gefunden.' });
        return;
      }

      runPriceSync({
        regionId,
        typeIds,
        includeHistory: true,
        includeOrders: true,
        forceHistory: false,
      }).catch(() => {});

      res.status(202).json({
        status: getSyncStatus(),
        resolvedCount: typeIds.length,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'ESI-Auflösung fehlgeschlagen.',
      });
    }
  });

  // ============================================================================
  // Market Scanner Endpoints (Liquidity, Shortage, Arbitrage + Ticket Budget)
  // ============================================================================

  const parseFees = (body: Record<string, unknown>): ScannerFeeConfig => {
    const rawTax = Number(body.salesTaxPct);
    const rawBroker = Number(body.brokerFeePct);
    return {
      salesTaxPct: Number.isFinite(rawTax) ? Math.max(0, Math.min(25, rawTax)) : 4.5,
      brokerFeePct: Number.isFinite(rawBroker) ? Math.max(0, Math.min(25, rawBroker)) : 3.0,
    };
  };

  app.get('/api/scanner/status', (_req, res) => {
    res.json({
      job: getScannerJobStatus(),
      budget: getEsiBudgetStatus(),
      regionScans: getScannerRegionScans(),
    });
  });

  app.post('/api/scanner/bulk-orders', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawIds = Array.isArray(body.regionIds) ? body.regionIds : [];
    const regionIds = rawIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const force = body.force === true;
    if (regionIds.length === 0) {
      res.status(400).json({ error: 'Bitte mindestens eine Region auswählen.' });
      return;
    }
    if (getScannerJobStatus().running) {
      res.status(409).json({ error: 'Es läuft bereits ein Scanner-Abruf.' });
      return;
    }
    runRegionBulkOrderScan(regionIds, force).catch(() => {});
    res.status(202).json({ job: getScannerJobStatus(), budget: getEsiBudgetStatus() });
  });

  app.post('/api/scanner/history-sync', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const regionId =
      body.regionId !== undefined && body.regionId !== ''
        ? parsePositiveInt(body.regionId)
        : getSettings().defaultRegionId;
    if (regionId === null) {
      res.status(400).json({ error: 'Ungültige Region-ID.' });
      return;
    }
    const groupId = parseOptionalPositiveInt(body.groupId);
    if (groupId === undefined) {
      res.status(400).json({ error: 'Ungültige Gruppen-ID.' });
      return;
    }
    const limit = Number.isFinite(Number(body.limit)) ? Math.max(5, Math.min(200, Number(body.limit))) : 60;
    const explicitIds = Array.isArray(body.typeIds)
      ? body.typeIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    if (getScannerJobStatus().running) {
      res.status(409).json({ error: 'Es läuft bereits ein Scanner-Abruf.' });
      return;
    }

    const typeIds =
      explicitIds.length > 0
        ? explicitIds.slice(0, 200)
        : getScannerCandidateTypeIds({ regionId, groupId, limit });

    if (typeIds.length === 0) {
      res.status(400).json({
        error:
          'Keine Kandidaten-Items gefunden. Bitte zuerst einen regionalen Bulk-Order-Scan starten oder eine Marktgruppe wählen.',
      });
      return;
    }

    runScannerHistorySync({ regionId, typeIds }).catch(() => {});
    res.status(202).json({
      count: typeIds.length,
      job: getScannerJobStatus(),
      budget: getEsiBudgetStatus(),
    });
  });

  app.post('/api/scanner/abort', (_req, res) => {
    abortActiveScanner();
    res.json({ ok: true, job: getScannerJobStatus() });
  });

  app.post('/api/scanner/liquidity', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const regionId =
        body.regionId !== undefined && body.regionId !== ''
          ? parsePositiveInt(body.regionId)
          : getSettings().defaultRegionId;
      if (regionId === null) {
        res.status(400).json({ error: 'Ungültige Region-ID.' });
        return;
      }
      const groupId = parseOptionalPositiveInt(body.groupId);
      if (groupId === undefined) {
        res.status(400).json({ error: 'Ungültige Gruppen-ID.' });
        return;
      }
      const days: ScannerDays = Number(body.days) === 14 ? 14 : 7;
      const bandRaw = String(body.band ?? 'pct5');
      const band: ScannerBandKey =
        bandRaw === 'pct2' || bandRaw === 'pct5' || bandRaw === 'pct10' || bandRaw === 'all'
          ? bandRaw
          : 'pct5';
      const fees = parseFees(body);
      const excludeFlags = parseExcludeFromBody(body);
      const minDailyIsk = Number.isFinite(Number(body.minDailyIsk)) ? Math.max(0, Number(body.minDailyIsk)) : 0;
      const minNetMarginPct = Number.isFinite(Number(body.minNetMarginPct)) ? Number(body.minNetMarginPct) : -100;
      const maxTurnoverDays =
        body.maxTurnoverDays != null && body.maxTurnoverDays !== '' && Number.isFinite(Number(body.maxTurnoverDays))
          ? Math.max(0, Number(body.maxTurnoverDays))
          : null;
      const minDailyVolume = Number.isFinite(Number(body.minDailyVolume)) ? Math.max(0, Number(body.minDailyVolume)) : 0;
      const limit = Number.isFinite(Number(body.limit)) ? Number(body.limit) : 150;

      const out = runLiquidityScanQuery({
        regionId,
        groupId,
        days,
        band,
        fees,
        excludeFlags,
        minDailyIsk,
        minNetMarginPct,
        maxTurnoverDays,
        minDailyVolume,
        limit,
      });
      res.json({ ...out, budget: getEsiBudgetStatus() });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/scanner/shortage', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const regionId =
        body.regionId !== undefined && body.regionId !== ''
          ? parsePositiveInt(body.regionId)
          : getSettings().defaultRegionId;
      if (regionId === null) {
        res.status(400).json({ error: 'Ungültige Region-ID.' });
        return;
      }
      const refRegionId = parseOptionalPositiveInt(body.refRegionId);
      if (refRegionId === undefined) {
        res.status(400).json({ error: 'Ungültige Referenz-Region-ID.' });
        return;
      }
      const groupId = parseOptionalPositiveInt(body.groupId);
      if (groupId === undefined) {
        res.status(400).json({ error: 'Ungültige Gruppen-ID.' });
        return;
      }
      const days: ScannerDays = Number(body.days) === 14 ? 14 : 7;
      const bandRaw = String(body.band ?? 'pct5');
      const band: ScannerBandKey =
        bandRaw === 'pct2' || bandRaw === 'pct5' || bandRaw === 'pct10' || bandRaw === 'all'
          ? bandRaw
          : 'pct5';
      const fees = parseFees(body);
      const excludeFlags = parseExcludeFromBody(body);
      const maxTurnoverDays = Number.isFinite(Number(body.maxTurnoverDays))
        ? Math.max(0, Number(body.maxTurnoverDays))
        : 1.5;
      const includeStockouts = body.includeStockouts !== false;
      const minDailyVolume = Number.isFinite(Number(body.minDailyVolume)) ? Math.max(0, Number(body.minDailyVolume)) : 5;
      const minDailyIsk = Number.isFinite(Number(body.minDailyIsk)) ? Math.max(0, Number(body.minDailyIsk)) : 0;
      const minPricePremiumPct = Number.isFinite(Number(body.minPricePremiumPct))
        ? Number(body.minPricePremiumPct)
        : 0;
      const limit = Number.isFinite(Number(body.limit)) ? Number(body.limit) : 150;

      const out = runShortageScanQuery({
        regionId,
        refRegionId,
        groupId,
        days,
        band,
        fees,
        excludeFlags,
        maxTurnoverDays,
        includeStockouts,
        minDailyVolume,
        minDailyIsk,
        minPricePremiumPct,
        limit,
      });
      res.json({ ...out, budget: getEsiBudgetStatus() });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/scanner/arbitrage', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const mode = body.mode === 'listing' ? 'listing' : 'instant';
      const scopeRaw = String(body.scope ?? 'all_scanned');
      const scope: 'all_scanned' | 'region_pair' | 'intra_region' =
        scopeRaw === 'region_pair' || scopeRaw === 'intra_region' ? scopeRaw : 'all_scanned';
      const buyRegionId = parseOptionalPositiveInt(body.buyRegionId);
      if (buyRegionId === undefined) {
        res.status(400).json({ error: 'Ungültige Einkaufs-Region-ID.' });
        return;
      }
      const sellRegionId = parseOptionalPositiveInt(body.sellRegionId);
      if (sellRegionId === undefined) {
        res.status(400).json({ error: 'Ungültige Verkaufs-Region-ID.' });
        return;
      }
      const groupId = parseOptionalPositiveInt(body.groupId);
      if (groupId === undefined) {
        res.status(400).json({ error: 'Ungültige Gruppen-ID.' });
        return;
      }
      const fees = parseFees(body);
      const excludeFlags = parseExcludeFromBody(body);
      const routeFlag: RouteFlag = body.routeFlag === 'shortest' ? 'shortest' : 'secure';
      const maxJumps =
        body.maxJumps != null && body.maxJumps !== '' && Number.isFinite(Number(body.maxJumps))
          ? Math.max(0, Math.floor(Number(body.maxJumps)))
          : null;
      const minNetProfitIsk = Number.isFinite(Number(body.minNetProfitIsk))
        ? Math.max(0, Number(body.minNetProfitIsk))
        : 100_000;
      const minNetMarginPct = Number.isFinite(Number(body.minNetMarginPct))
        ? Number(body.minNetMarginPct)
        : 3;
      const limit = Number.isFinite(Number(body.limit)) ? Number(body.limit) : 150;
      const resolveRoutes = body.resolveRoutes !== false;

      let out = runArbitrageScanQuery({
        mode,
        scope,
        buyRegionId,
        sellRegionId,
        groupId,
        fees,
        excludeFlags,
        routeFlag,
        maxJumps,
        minNetProfitIsk,
        minNetMarginPct,
        limit,
      });

      let routesResolved = 0;
      let namesResolved = 0;

      if (
        resolveRoutes &&
        (out.uncachedRoutePairs.length > 0 ||
          out.uncachedStationIds.length > 0 ||
          out.uncachedTypeIds.length > 0)
      ) {
        const metaRes = await resolveScannerArbitrageMetadata({
          routePairs: out.uncachedRoutePairs,
          stationIds: out.uncachedStationIds,
          typeIds: out.uncachedTypeIds,
          routeFlag,
          maxRoutes: 25,
        });
        routesResolved = metaRes.routesResolved;
        namesResolved = metaRes.namesResolved;

        if (routesResolved > 0 || namesResolved > 0) {
          out = runArbitrageScanQuery({
            mode,
            scope,
            buyRegionId,
            sellRegionId,
            groupId,
            fees,
            excludeFlags,
            routeFlag,
            maxJumps,
            minNetProfitIsk,
            minNetMarginPct,
            limit,
          });
        }
      }

      // If maxJumps is set, drop any still-unresolved unknown-jump rows only if user asked strict?
      // Better: keep them clearly marked as "—" or filter out known > maxJumps (already done in query).
      res.json({
        results: out.results,
        scannedRegionIds: out.scannedRegionIds,
        remainingUncachedRoutes: out.uncachedRoutePairs.length,
        routesResolved,
        namesResolved,
        budget: getEsiBudgetStatus(),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ============================================================================
  // Industry (Manufacturing & Reactions) + Planetary Industry (PI) SDE Routes
  // ============================================================================

  const parsePriceMetric = (val: unknown): IndustryPriceMetric =>
    val === 'buyMax' || val === 'avg30d' ? val : 'sellMin';

  app.get('/api/industry/blueprints', (req, res) => {
    const q = String(req.query.q ?? '').slice(0, 120);
    const actRaw = String(req.query.activity ?? 'all');
    const activity =
      actRaw === 'manufacturing' || actRaw === 'reaction' ? actRaw : 'all';
    const limit = parsePositiveInt(req.query.limit) ?? 60;
    res.json({
      blueprints: searchIndustryBlueprints({ query: q, activity, limit }),
      stats: getIndustrySdeStats(),
    });
  });

  app.post('/api/industry/blueprint/evaluate', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const blueprintTypeId = parsePositiveInt(body.blueprintTypeId);
    if (blueprintTypeId === null) {
      res.status(400).json({ error: 'Ungültige Blueprint-Type-ID.' });
      return;
    }
    const regionId = parsePositiveInt(body.regionId) ?? getSettings().defaultRegionId;
    const activity =
      body.activity === 'manufacturing' || body.activity === 'reaction'
        ? body.activity
        : undefined;
    const excludeFlags = parseExcludeFromBody(body);

    const priceOverrides: Record<number, number> = {};
    if (body.priceOverrides && typeof body.priceOverrides === 'object') {
      let count = 0;
      for (const [k, v] of Object.entries(body.priceOverrides as Record<string, unknown>)) {
        if (count >= 200) break;
        const tid = Number(k);
        const price = Number(v);
        if (Number.isInteger(tid) && tid > 0 && Number.isFinite(price) && price >= 0) {
          priceOverrides[tid] = price;
          count++;
        }
      }
    }

    const evaluation = evaluateIndustryBlueprint({
      blueprintTypeId,
      activity,
      regionId,
      excludeFlags,
      runs: Number.isFinite(Number(body.runs)) ? Number(body.runs) : 1,
      meLevel: Number.isFinite(Number(body.meLevel)) ? Number(body.meLevel) : 10,
      teLevel: Number.isFinite(Number(body.teLevel)) ? Number(body.teLevel) : 20,
      facilityMaterialBonusPct: Number.isFinite(Number(body.facilityMaterialBonusPct))
        ? Number(body.facilityMaterialBonusPct)
        : 0,
      facilityTimeBonusPct: Number.isFinite(Number(body.facilityTimeBonusPct))
        ? Number(body.facilityTimeBonusPct)
        : 0,
      systemCostIndexPct: Number.isFinite(Number(body.systemCostIndexPct))
        ? Number(body.systemCostIndexPct)
        : 3.0,
      facilityTaxPct: Number.isFinite(Number(body.facilityTaxPct))
        ? Number(body.facilityTaxPct)
        : 0.25,
      salesTaxPct: Number.isFinite(Number(body.salesTaxPct))
        ? Number(body.salesTaxPct)
        : 3.6,
      inputPriceMetric: parsePriceMetric(body.inputPriceMetric),
      outputPriceMetric: parsePriceMetric(body.outputPriceMetric),
      priceOverrides,
    });

    if (!evaluation) {
      res.status(404).json({ error: 'Blueprint nicht im SDE-Katalog gefunden.' });
      return;
    }
    res.json({ evaluation });
  });

  app.post('/api/industry/pi/evaluate', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const regionId = parsePositiveInt(body.regionId) ?? getSettings().defaultRegionId;
    const excludeFlags = parseExcludeFromBody(body);
    const tierRaw = parseOptionalPositiveInt(body.tier);
    const tier = tierRaw != null && tierRaw >= 1 && tierRaw <= 4 ? tierRaw : null;

    const schematics = evaluatePiSchematics({
      regionId,
      excludeFlags,
      tier,
      pocoTaxPct: Number.isFinite(Number(body.pocoTaxPct)) ? Number(body.pocoTaxPct) : 10,
      salesTaxPct: Number.isFinite(Number(body.salesTaxPct)) ? Number(body.salesTaxPct) : 3.6,
      includeImportTax: body.includeImportTax !== false,
      inputPriceMetric: parsePriceMetric(body.inputPriceMetric),
      outputPriceMetric: parsePriceMetric(body.outputPriceMetric),
    });

    res.json({ schematics, stats: getIndustrySdeStats() });
  });

  app.post('/api/industry/sync-prices', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const regionId = parsePositiveInt(body.regionId) ?? getSettings().defaultRegionId;
    if (getSyncStatus().running) {
      res.status(409).json({ error: 'Es läuft bereits ein Markt-Abruf.' });
      return;
    }

    const typeIdSet = new Set<number>();
    if (Array.isArray(body.typeIds)) {
      for (const id of body.typeIds) {
        const n = parsePositiveInt(id);
        if (n !== null) typeIdSet.add(n);
      }
    }
    const bpId = parsePositiveInt(body.blueprintTypeId);
    if (bpId !== null) {
      const act =
        body.activity === 'manufacturing' || body.activity === 'reaction'
          ? body.activity
          : undefined;
      for (const id of getBlueprintRelatedTypeIds(bpId, act)) {
        typeIdSet.add(id);
      }
    }
    if (body.mode === 'pi') {
      const tierRaw = parseOptionalPositiveInt(body.piTier);
      for (const id of getPiRelatedTypeIds(tierRaw ?? null)) {
        typeIdSet.add(id);
      }
    }

    const typeIds = Array.from(typeIdSet).slice(0, 400);
    if (typeIds.length === 0) {
      res.status(400).json({ error: 'Keine gültigen Item-IDs für den Preis-Sync.' });
      return;
    }

    runPriceSync({
      regionId,
      typeIds,
      includeHistory: true,
      includeOrders: true,
      forceHistory: false,
    }).catch(() => {});

    res.status(202).json({ status: getSyncStatus(), count: typeIds.length });
  });

  // Also expose archived logs directory info cleanly
  app.get('/api/imported-dir', (_req, res) => {
    res.json({ importedDir: IMPORTED_LOGS_DIR });
  });

  // Download standalone Python 3.14 Windows bundle
  app.get('/api/download/python-zip', (_req, res) => {
    const zipPath = path.join(process.cwd(), 'downloads', 'eve-fleet-dashboard-python.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'Python-Downloadpaket nicht gefunden.' });
      return;
    }
    const buf = fs.readFileSync(zipPath);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="eve-fleet-dashboard-python.zip"');
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).end(buf);
  });

  // Global error handler (returns clean JSON instead of HTML stack traces on malformed JSON or runtime errors)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status = (err as { status?: number })?.status;
    if (status === 400 || err instanceof SyntaxError) {
      res.status(400).json({ error: 'Ungültiges JSON-Format in der Anfrage.' });
      return;
    }
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: 'Interner Serverfehler.' });
      return;
    }
    next(err);
  });

  // Vite dev middleware vs static dist
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const appDir = process.env.CRYO_OPS_APP_DIR
      ? path.resolve(process.env.CRYO_OPS_APP_DIR)
      : typeof __dirname !== 'undefined'
        ? __dirname
        : process.cwd();
    const distDir = fs.existsSync(path.join(appDir, 'dist'))
      ? path.join(appDir, 'dist')
      : path.join(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  restartWatcher();

  const bindHost = isPortableMode() ? '127.0.0.1' : '0.0.0.0';
  app.listen(PORT, bindHost, () => {
    console.log(`Cryo Ops läuft auf http://${bindHost === '0.0.0.0' ? 'localhost' : bindHost}:${PORT}`);
  });

  process.once('SIGINT', () => cleanupAndExit(0));
  process.once('SIGTERM', () => cleanupAndExit(0));
}

startServer().catch((err) => {
  console.error('Server-Start fehlgeschlagen:', err);
  process.exit(1);
});
