import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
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
  closeDb,
  createSession,
  deleteSession,
  ensureDirectories,
  getDb,
  getItemPriceHistory,
  getItemSnapshots,
  getMarketItemById,
  getRegionPriceQuotes,
  getRegions,
  getScannerCandidateTypeIds,
  getScannerRegionScans,
  getSessionDetail,
  getSettings,
  listMarketGroups,
  listSessions,
  runArbitrageScanQuery,
  runLiquidityScanQuery,
  runShortageScanQuery,
  searchMarketItems,
  setUpdateToken,
  updateSession,
  updateSettings,
  upsertRegionPriceQuote,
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
} from './server/watcher.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === 'production';

// SSE clients registry
const sseClients = new Set<Response>();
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

async function startServer(): Promise<void> {
  ensureDirectories();
  getDb();
  setWatcherEmitter(broadcast);
  setEsiEmitter(broadcast);

  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // SSE endpoint for live watcher & ESI progress updates
  app.get('/api/events', (req: Request, res: Response) => {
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
    if (typeof body.watchPath === 'string') patch.watchPath = body.watchPath.trim();
    if (body.activeSessionId === null || typeof body.activeSessionId === 'string') {
      patch.activeSessionId = body.activeSessionId;
    }
    if (typeof body.defaultRegionId === 'number') patch.defaultRegionId = body.defaultRegionId;
    if (typeof body.defaultPayoutRate === 'number') patch.defaultPayoutRate = body.defaultPayoutRate;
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
    setTimeout(() => {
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
      closeDb();
      process.exit(0);
    }, 200);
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
    const name = String(req.body?.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Session-Name ist erforderlich.' });
      return;
    }
    const session = createSession({
      name,
      payoutRate: typeof req.body?.payoutRate === 'number' ? req.body.payoutRate : undefined,
      priceRegionId: typeof req.body?.priceRegionId === 'number' ? req.body.priceRegionId : undefined,
      notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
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
    const updated = updateSession(req.params.id, req.body ?? {});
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

  // Resolve Character & Item Type IDs + fetch ESI prices for a session's items
  app.post('/api/sessions/:id/resolve-esi', async (req, res) => {
    try {
      const detail = getSessionDetail(req.params.id);
      if (!detail) {
        res.status(404).json({ error: 'Session nicht gefunden.' });
        return;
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
    const content = String(req.body?.content ?? '');
    const fileName = path.basename(String(req.body?.fileName ?? `upload_${Date.now()}.txt`)).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!content.trim()) {
      res.status(400).json({ error: 'Dateiinhalt ist leer.' });
      return;
    }
    const settings = getSettings();
    if (!fs.existsSync(settings.watchPath)) fs.mkdirSync(settings.watchPath, { recursive: true });
    const safeName = /\.(txt|tsv)$/i.test(fileName) ? fileName : `${fileName}.txt`;
    fs.writeFileSync(path.join(settings.watchPath, safeName), content, 'utf8');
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
      const gid = Number(req.params.id);
      if (!Number.isFinite(gid)) {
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
    const regionId = Number(req.query.regionId ?? getSettings().defaultRegionId);
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const groupId = req.query.groupId !== undefined && req.query.groupId !== '' ? Number(req.query.groupId) : null;
    const rawTypeIds = typeof req.query.typeIds === 'string' ? req.query.typeIds : undefined;
    const typeIds = rawTypeIds !== undefined
      ? rawTypeIds.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0)
      : undefined;
    const limit = Number(req.query.limit ?? 200);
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

  app.get('/api/market/items/:typeId/compare', (req, res) => {
    const typeId = Number(req.params.typeId);
    if (!Number.isInteger(typeId) || typeId <= 0) {
      res.status(400).json({ error: 'Ungültige Item-ID.' });
      return;
    }
    const quotes = getRegionPriceQuotes(typeId);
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

      const existingQuotes = getRegionPriceQuotes(typeId);
      const cachedQuotes = new Map(existingQuotes.map((q) => [q.regionId, q]));

      writeLine({ type: 'start', total: targetRegions.length });
      const stats = await compareItemAcrossRegions({
        typeId,
        regions: targetRegions,
        cachedQuotes,
        signal: abort.signal,
        onQuote: (quote, completed, total, ruleExceeded) => {
          const savedQuote = quote.error
            ? quote
            : { ...quote, fetchedAt: upsertRegionPriceQuote(typeId, quote) };
          writeLine({ type: 'quote', quote: savedQuote, completed, total, ruleExceeded });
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
    const typeId = Number(req.params.typeId);
    const regionId = Number(req.query.regionId ?? getSettings().defaultRegionId);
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
    });
  });

  app.post('/api/market/sync/estimate', (req, res) => {
    const regionId = Number(req.body?.regionId ?? getSettings().defaultRegionId);
    const typeIds = Array.isArray(req.body?.typeIds) ? req.body.typeIds.map(Number).filter(Number.isFinite) : [];
    const includeHistory = req.body?.includeHistory !== false;
    const includeOrders = req.body?.includeOrders !== false;
    const forceHistory = req.body?.forceHistory === true;
    const estimate = estimatePriceSync({ regionId, typeIds, includeHistory, includeOrders, forceHistory });
    res.json({ estimate });
  });

  app.post('/api/market/sync/start', (req, res) => {
    const regionId = Number(req.body?.regionId ?? getSettings().defaultRegionId);
    const typeIds = Array.isArray(req.body?.typeIds) ? req.body.typeIds.map(Number).filter(Number.isFinite) : [];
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

  const parseExcludeFromBody = (body: Record<string, unknown>): ExcludeFlags => {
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
    const regionId = Number(body.regionId ?? getSettings().defaultRegionId);
    const groupId = body.groupId != null && body.groupId !== '' ? Number(body.groupId) : null;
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
      const regionId = Number(body.regionId ?? getSettings().defaultRegionId);
      const groupId = body.groupId != null && body.groupId !== '' ? Number(body.groupId) : null;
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
      const regionId = Number(body.regionId ?? getSettings().defaultRegionId);
      const refRegionId =
        body.refRegionId != null && body.refRegionId !== '' && Number.isFinite(Number(body.refRegionId))
          ? Number(body.refRegionId)
          : null;
      const groupId = body.groupId != null && body.groupId !== '' ? Number(body.groupId) : null;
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
      const buyRegionId =
        body.buyRegionId != null && body.buyRegionId !== '' && Number.isFinite(Number(body.buyRegionId))
          ? Number(body.buyRegionId)
          : null;
      const sellRegionId =
        body.sellRegionId != null && body.sellRegionId !== '' && Number.isFinite(Number(body.sellRegionId))
          ? Number(body.sellRegionId)
          : null;
      const groupId = body.groupId != null && body.groupId !== '' ? Number(body.groupId) : null;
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
}

startServer().catch((err) => {
  console.error('Server-Start fehlgeschlagen:', err);
  process.exit(1);
});
