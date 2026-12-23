import {
  MARKET_HISTORY_TTL_MS,
  MARKET_ORDERS_TTL_MS,
  type PriceHistoryPoint,
  type RegionInfo,
  type RegionPriceQuote,
  type ServerEvent,
  type SyncEstimate,
  type SyncJobStatus,
} from '../shared/types.ts';
import {
  getCachedStationNames,
  getCachedSystemSecurity,
  getCompressedItemName,
  getDb,
  getDbMarketStats,
  getHistoryCoverage,
  getSyncCacheTimestamp,
  saveOrderSnapshot,
  savePriceHistory,
  setSyncCacheTimestamp,
  upsertCharacterIds,
  upsertItemTypes,
  upsertMarketGroups,
  upsertRegions,
  upsertStationNames,
  upsertSystemSecurity,
} from './db.ts';

const ESI_BASE = 'https://esi.evetech.net/latest';
const USER_AGENT = 'EVE-Fleet-Loot-Dashboard/1.0 (local-desktop-tool)';
const PLAYER_STRUCTURE_THRESHOLD = 1_000_000_000_000;
const CONCURRENCY = 4;

type EventEmitter = (ev: ServerEvent) => void;
let emitEvent: EventEmitter = () => {};

let errorLimitRemain: number | null = null;
let errorLimitReset: number | null = null;

let activeAbort: AbortController | null = null;
let syncStatus: SyncJobStatus = {
  running: false,
  total: 0,
  completed: 0,
  skipped: 0,
  failed: 0,
  currentItem: '',
  errorLimitRemain: null,
  errorLimitReset: null,
  lastError: null,
  finishedAt: null,
};

export function setEsiEmitter(fn: EventEmitter): void {
  emitEvent = fn;
}

export function getSyncStatus(): SyncJobStatus {
  return {
    ...syncStatus,
    errorLimitRemain,
    errorLimitReset,
  };
}

export function getEsiStats() {
  return {
    errorLimitRemain,
    errorLimitReset,
    ...getDbMarketStats(),
  };
}

export function abortActiveSync(): void {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(new Error('Abgebrochen'));
        },
        { once: true },
      );
    }
  });
}

async function esiFetch(
  pathWithQuery: string,
  options?: { method?: string; body?: unknown; signal?: AbortSignal },
): Promise<{ status: number; data: unknown; headers: Headers }> {
  // Respect ESI error limit proactively
  if (errorLimitRemain !== null && errorLimitRemain < 15 && errorLimitReset && errorLimitReset > 0) {
    const waitMs = Math.min(errorLimitReset, 60) * 1000;
    await sleep(waitMs, options?.signal);
  }

  const url = `${ESI_BASE}${pathWithQuery}`;
  const res = await fetch(url, {
    method: options?.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
      ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options?.signal,
  });

  const remain = res.headers.get('x-esi-error-limit-remain');
  const reset = res.headers.get('x-esi-error-limit-reset');
  if (remain !== null) errorLimitRemain = Number(remain);
  if (reset !== null) errorLimitReset = Number(reset);

  if (res.status === 420 || res.status === 429) {
    const retrySec = Number(res.headers.get('retry-after') ?? reset ?? 15);
    throw new Error(`ESI Rate-Limit erreicht (HTTP ${res.status}). Bitte ${retrySec}s warten.`);
  }

  if (res.status === 404) {
    return { status: 404, data: null, headers: res.headers };
  }

  if (!res.ok) {
    throw new Error(`ESI HTTP ${res.status} bei ${pathWithQuery}`);
  }

  const data = await res.json();
  return { status: res.status, data, headers: res.headers };
}

async function resolveUniverseNames(ids: number[], signal?: AbortSignal): Promise<Map<number, string>> {
  const unique = Array.from(new Set(ids.filter((id) => Number.isFinite(id) && id > 0)));
  const result = new Map<number, string>();
  for (let i = 0; i < unique.length; i += 500) {
    const chunk = unique.slice(i, i + 500);
    const { data } = await esiFetch('/universe/names/', {
      method: 'POST',
      body: chunk,
      signal,
    });
    if (Array.isArray(data)) {
      for (const row of data as Array<{ id: number; name: string }>) {
        result.set(row.id, row.name);
      }
    }
  }
  return result;
}

export async function resolveNamesViaEsi(names: string[]): Promise<{
  characters: Array<{ id: number; name: string }>;
  inventoryTypes: Array<{ id: number; name: string }>;
}> {
  const unique = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  const characters: Array<{ id: number; name: string }> = [];
  const inventoryTypes: Array<{ id: number; name: string }> = [];

  for (let i = 0; i < unique.length; i += 400) {
    const chunk = unique.slice(i, i + 400);
    const { data } = await esiFetch('/universe/ids/', {
      method: 'POST',
      body: chunk,
    });
    const payload = (data ?? {}) as {
      characters?: Array<{ id: number; name: string }>;
      inventory_types?: Array<{ id: number; name: string }>;
    };
    if (payload.characters) characters.push(...payload.characters);
    if (payload.inventory_types) inventoryTypes.push(...payload.inventory_types);
  }

  if (characters.length > 0) upsertCharacterIds(characters);
  if (inventoryTypes.length > 0) {
    upsertItemTypes(inventoryTypes.map((t) => ({ typeId: t.id, name: t.name })));
  }

  return { characters, inventoryTypes };
}

export async function resolveSessionEntities(sessionId: string): Promise<{
  charactersResolved: number;
  typesResolved: number;
}> {
  const db = getDb();
  const chars = db
    .prepare(`SELECT DISTINCT character_name FROM loot_entries WHERE session_id = ? AND character_id IS NULL`)
    .all(sessionId) as Array<{ character_name: string }>;
  const items = db
    .prepare(`SELECT DISTINCT item_name FROM loot_entries WHERE session_id = ? AND type_id IS NULL`)
    .all(sessionId) as Array<{ item_name: string }>;

  // Resolve non-batch "Compressed <ItemName>" type IDs when auto_compress is enabled
  const sessionRow = db
    .prepare(`SELECT compressed_items, auto_compress FROM fleet_sessions WHERE id = ?`)
    .get(sessionId) as { compressed_items: string; auto_compress?: number } | undefined;

  const baseNamesToCheck = new Set<string>();
  if (sessionRow?.auto_compress) {
    const allSessionItems = db
      .prepare(`SELECT DISTINCT item_name FROM loot_entries WHERE session_id = ?`)
      .all(sessionId) as Array<{ item_name: string }>;
    for (const row of allSessionItems) {
      baseNamesToCheck.add(row.item_name);
    }
  } else if (sessionRow?.compressed_items) {
    try {
      const parsed = JSON.parse(sessionRow.compressed_items);
      if (Array.isArray(parsed)) {
        for (const rawKey of parsed.map(String)) {
          const sepIdx = rawKey.indexOf('||');
          baseNamesToCheck.add(sepIdx >= 0 ? rawKey.slice(sepIdx + 2) : rawKey);
        }
      }
    } catch {
      // ignore malformed json
    }
  }

  const missingCompressed: string[] = [];
  for (const baseName of baseNamesToCheck) {
    const compName = getCompressedItemName(baseName);
    if (!compName) continue;
    const exists = db
      .prepare(`SELECT type_id FROM item_types WHERE LOWER(name) = LOWER(?)`)
      .get(compName);
    if (!exists) missingCompressed.push(compName);
  }

  const allNames = [
    ...chars.map((c) => c.character_name),
    ...items.map((i) => i.item_name),
    ...missingCompressed,
  ];
  if (allNames.length === 0) return { charactersResolved: 0, typesResolved: 0 };

  const res = await resolveNamesViaEsi(allNames);
  return {
    charactersResolved: res.characters.length,
    typesResolved: res.inventoryTypes.length,
  };
}

export async function syncAllRegions(): Promise<number> {
  const { data } = await esiFetch('/universe/regions/');
  if (!Array.isArray(data)) return 0;
  // Exclude wormhole (11xxxxxx) and abyssal/hidden regions (>= 12xxxxxx) without classic markets
  const ids = (data as number[]).filter((id) => id >= 10000000 && id < 11000000);
  const namesMap = await resolveUniverseNames(ids);
  const rows = Array.from(namesMap.entries()).map(([regionId, name]) => ({ regionId, name }));
  upsertRegions(rows);
  return rows.length;
}

// Loads a single market group's details + its item types (cached in SQLite)
export async function loadMarketGroupDetails(groupId: number, signal?: AbortSignal): Promise<{
  loadedTypes: number;
  subgroups: number;
}> {
  const { data, status } = await esiFetch(`/markets/groups/${groupId}/`, { signal });
  if (status === 404 || !data) return { loadedTypes: 0, subgroups: 0 };

  const g = data as {
    market_group_id: number;
    parent_group_id?: number;
    name: string;
    description?: string;
    types?: number[];
  };

  const types = Array.isArray(g.types) ? g.types : [];
  upsertMarketGroups([
    {
      marketGroupId: g.market_group_id,
      parentGroupId: g.parent_group_id ?? null,
      name: g.name,
      description: g.description ?? '',
      hasTypes: types.length > 0,
      loaded: true,
    },
  ]);

  if (types.length > 0) {
    const namesMap = await resolveUniverseNames(types, signal);
    upsertItemTypes(
      types
        .filter((id) => namesMap.has(id))
        .map((id) => ({ typeId: id, name: namesMap.get(id)!, marketGroupId: g.market_group_id })),
    );
  }

  return { loadedTypes: types.length, subgroups: 0 };
}

// Syncs all EVE market groups from ESI with gentle concurrency & abort support.
// Reuses already-loaded groups unless force=true.
export async function syncMarketGroupsTree(force = false): Promise<void> {
  if (syncStatus.running) {
    throw new Error('Es läuft bereits eine ESI-Synchronisation.');
  }
  const abort = new AbortController();
  activeAbort = abort;

  syncStatus = {
    running: true,
    total: 0,
    completed: 0,
    skipped: 0,
    failed: 0,
    currentItem: 'Lade Marktgruppen-Liste…',
    errorLimitRemain,
    errorLimitReset,
    lastError: null,
    finishedAt: null,
  };
  emitEvent({ type: 'sync_progress', status: getSyncStatus() });

  try {
    const { data } = await esiFetch('/markets/groups/', { signal: abort.signal });
    const allIds = Array.isArray(data) ? (data as number[]) : [];

    const db = getDb();
    const existingRows = force
      ? []
      : (db.prepare(`SELECT market_group_id FROM market_groups WHERE loaded = 1`).all() as Array<{
          market_group_id: number;
        }>);
    const loadedSet = new Set(existingRows.map((r) => r.market_group_id));
    const pendingIds = allIds.filter((id) => !loadedSet.has(id));

    syncStatus.total = allIds.length;
    syncStatus.skipped = loadedSet.size;
    syncStatus.completed = loadedSet.size;
    emitEvent({ type: 'sync_progress', status: getSyncStatus() });

    let idx = 0;
    const worker = async () => {
      while (idx < pendingIds.length && !abort.signal.aborted) {
        const myIdx = idx++;
        const gid = pendingIds[myIdx];
        try {
          await loadMarketGroupDetails(gid, abort.signal);
          syncStatus.completed++;
          syncStatus.currentItem = `Marktgruppe #${gid}`;
        } catch (err: unknown) {
          if (abort.signal.aborted) break;
          syncStatus.failed++;
          syncStatus.lastError = err instanceof Error ? err.message : String(err);
          if (syncStatus.lastError.includes('Rate-Limit')) {
            break;
          }
        }
        if (syncStatus.completed % 5 === 0 || idx === pendingIds.length) {
          emitEvent({ type: 'sync_progress', status: getSyncStatus() });
        }
      }
    };

    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    emitEvent({
      type: 'toast',
      level: syncStatus.failed > 0 ? 'warn' : 'success',
      message: abort.signal.aborted
        ? 'Marktgruppen-Sync abgebrochen.'
        : `Marktgruppen aktualisiert (${syncStatus.completed}/${syncStatus.total}).`,
    });
  } catch (err: unknown) {
    syncStatus.lastError = err instanceof Error ? err.message : String(err);
    emitEvent({ type: 'toast', level: 'error', message: syncStatus.lastError });
  } finally {
    syncStatus.running = false;
    syncStatus.currentItem = '';
    syncStatus.finishedAt = new Date().toISOString();
    activeAbort = null;
    emitEvent({ type: 'sync_progress', status: getSyncStatus() });
  }
}

export async function searchItemsViaEsiFallback(query: string): Promise<Array<{ typeId: number; name: string }>> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const res = await resolveNamesViaEsi([trimmed]);
  return res.inventoryTypes.map((t) => ({ typeId: t.id, name: t.name }));
}

function getYesterdayUtcStr(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function isFreshIso(iso: string | null | undefined, ttlMs: number, nowMs = Date.now()): boolean {
  if (!iso) return false;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return false;
  return nowMs - parsed < ttlMs;
}

function isHistoryFresh(regionId: number, typeId: number, forceHistory: boolean, yesterday: string): boolean {
  if (forceHistory) return false;
  const fetchedAt = getSyncCacheTimestamp(regionId, typeId, 'history');
  if (fetchedAt) {
    return isFreshIso(fetchedAt, MARKET_HISTORY_TTL_MS);
  }
  const cov = getHistoryCoverage(regionId, typeId);
  return Boolean(cov.latestDate && cov.latestDate >= yesterday && cov.count >= 25);
}

function isOrdersFresh(regionId: number, typeId: number): boolean {
  const fetchedAt = getSyncCacheTimestamp(regionId, typeId, 'orders');
  return isFreshIso(fetchedAt, MARKET_ORDERS_TTL_MS);
}

export function estimatePriceSync(params: {
  regionId: number;
  typeIds: number[];
  includeHistory?: boolean;
  includeOrders: boolean;
  forceHistory: boolean;
}): SyncEstimate {
  const uniqueIds = Array.from(new Set(params.typeIds));
  const yesterday = getYesterdayUtcStr();
  const includeHistory = params.includeHistory !== false;
  const historyOnly = includeHistory && !params.includeOrders;

  let historyRequestsNeeded = 0;
  let orderRequestsNeeded = 0;
  let skippedHistory = 0;
  let ordersWithinRule = 0;
  let historyWithinRule = 0;
  let skippedCached = 0;

  for (const tid of uniqueIds) {
    let needsHistory = false;
    if (includeHistory) {
      const historyFresh = isHistoryFresh(params.regionId, tid, false, yesterday);
      needsHistory = historyOnly || params.forceHistory || !historyFresh;
      if (needsHistory) {
        historyRequestsNeeded++;
        if (historyFresh) {
          historyWithinRule++;
        }
      } else {
        skippedHistory++;
      }
    }

    if (params.includeOrders) {
      const ordersFresh = isOrdersFresh(params.regionId, tid);
      orderRequestsNeeded++;
      if (ordersFresh) {
        ordersWithinRule++;
      }
    }

    if (!needsHistory && !params.includeOrders) {
      skippedCached++;
    }
  }

  const ruleWarnings: string[] = [];
  if (ordersWithinRule > 0) {
    ruleWarnings.push(
      `${ordersWithinRule} ${ordersWithinRule === 1 ? 'Item wurde' : 'Items wurden'} bereits in den letzten 5 Min. für Market Orders abgerufen (Regel: alle 5 Min.).`,
    );
  }
  if (historyWithinRule > 0) {
    ruleWarnings.push(
      `${historyWithinRule} ${historyWithinRule === 1 ? 'Item wurde' : 'Items wurden'} bereits innerhalb von 24 Std. für Market History abgerufen (Regel: 1× täglich).`,
    );
  }

  const totalRequests = historyRequestsNeeded + orderRequestsNeeded;

  let warningLevel: SyncEstimate['warningLevel'] = 'none';
  const modeHint =
    params.includeOrders && !includeHistory
      ? 'Nur Live-Orders · Regel: alle 5 Min.'
      : includeHistory && !params.includeOrders
        ? 'Nur Market History · Regel: 1× täglich'
        : 'History: 1× täglich, Orders: alle 5 Min.';
  let message =
    ruleWarnings.length > 0
      ? `Hinweis: ${ruleWarnings.join(' ')}`
      : `${totalRequests} ESI-Anfragen geplant (${skippedCached} aus Cache · ${modeHint}).`;

  if (totalRequests > 100) {
    warningLevel = 'high';
    message = `Hohe Anfrageanzahl: ${totalRequests} ESI-Requests (Limit ca. 300/Min bzw. 100 Fehler/Min). Bitte bestätigen oder Untergruppe wählen.`;
  } else if (totalRequests > 25) {
    warningLevel = 'warn';
    message = `Mittlere Anfrageanzahl: ${totalRequests} ESI-Requests. Der Abruf erfolgt gedrosselt und kann jederzeit abgebrochen werden.`;
  } else if (ruleWarnings.length > 0) {
    warningLevel = 'warn';
  }

  return {
    totalItems: uniqueIds.length,
    historyRequestsNeeded,
    orderRequestsNeeded,
    skippedCached,
    skippedHistory,
    skippedOrders: 0,
    ordersWithinRule,
    historyWithinRule,
    ruleWarnings,
    totalRequests,
    warningLevel,
    message,
  };
}

async function resolveSystemSecurityBatch(systemIds: number[], signal?: AbortSignal): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  const missing: number[] = [];
  for (const sid of new Set(systemIds)) {
    const cached = getCachedSystemSecurity(sid);
    if (cached !== null) map.set(sid, cached);
    else missing.push(sid);
  }

  if (missing.length === 0) return map;

  const toSave: Array<{ systemId: number; securityStatus: number }> = [];
  // Fetch missing solar systems with small concurrency
  let idx = 0;
  const worker = async () => {
    while (idx < missing.length && !signal?.aborted) {
      const sid = missing[idx++];
      try {
        const { data } = await esiFetch(`/universe/systems/${sid}/`, { signal });
        if (data && typeof (data as { security_status?: number }).security_status === 'number') {
          const sec = (data as { security_status: number }).security_status;
          map.set(sid, sec);
          toSave.push({ systemId: sid, securityStatus: sec });
        }
      } catch {
        // skip single failure
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missing.length) }, () => worker()));
  if (toSave.length > 0) upsertSystemSecurity(toSave);
  return map;
}

async function fetchItemHistory30d(regionId: number, typeId: number, signal?: AbortSignal): Promise<number> {
  const { status, data } = await esiFetch(`/markets/${regionId}/history/?type_id=${typeId}`, { signal });
  if (status === 404 || !Array.isArray(data)) {
    setSyncCacheTimestamp(regionId, typeId, 'history');
    return 0;
  }

  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 500);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  const rows: PriceHistoryPoint[] = (data as Array<Record<string, unknown>>)
    .filter((r) => typeof r.date === 'string' && r.date >= cutoffStr)
    .map((r) => ({
      date: String(r.date),
      average: Number(r.average ?? 0),
      highest: Number(r.highest ?? 0),
      lowest: Number(r.lowest ?? 0),
      volume: Number(r.volume ?? 0),
      orderCount: Number(r.order_count ?? 0),
    }));

  if (rows.length > 0) {
    savePriceHistory(regionId, typeId, rows);
  } else {
    setSyncCacheTimestamp(regionId, typeId, 'history');
  }
  return rows.length;
}

type RawEsiOrder = {
  is_buy_order?: boolean;
  price?: number;
  volume_remain?: number;
  location_id?: number;
  system_id?: number;
};

async function persistFetchedOrders(
  regionId: number,
  typeId: number,
  fetchedAt: string,
  collected: RawEsiOrder[],
  signal?: AbortSignal,
): Promise<void> {
  if (collected.length === 0) {
    setSyncCacheTimestamp(regionId, typeId, 'orders', fetchedAt);
    return;
  }

  const validOrders = collected.filter(
    (o) => Number.isFinite(Number(o.price)) && Number(o.price) > 0,
  );
  if (validOrders.length === 0) {
    setSyncCacheTimestamp(regionId, typeId, 'orders', fetchedAt);
    return;
  }

  const secMap = await resolveSystemSecurityBatch(
    validOrders.map((o) => Number(o.system_id ?? 0)).filter((sid) => sid > 0),
    signal,
  );

  // Batch-resolve uncached NPC station names (avoid 403s on player structures >= 1e12)
  const npcLocationIds = Array.from(
    new Set(
      validOrders
        .map((o) => Number(o.location_id ?? 0))
        .filter((id) => id > 0 && id < PLAYER_STRUCTURE_THRESHOLD),
    ),
  );
  if (npcLocationIds.length > 0) {
    const cachedStations = getCachedStationNames(npcLocationIds);
    const missingStations = npcLocationIds.filter((id) => !cachedStations.has(id));
    if (missingStations.length > 0) {
      try {
        const namesMap = await resolveUniverseNames(missingStations, signal);
        upsertStationNames(
          Array.from(namesMap.entries()).map(([locationId, name]) => ({ locationId, name })),
        );
      } catch {
        // non-fatal: fallback label Station #<id> will be displayed
      }
    }
  }

  saveOrderSnapshot(
    regionId,
    typeId,
    fetchedAt,
    validOrders.map((o) => {
      const locId = Number(o.location_id ?? 0);
      const sysId = Number(o.system_id ?? 0);
      return {
        isBuy: Boolean(o.is_buy_order),
        price: Number(o.price),
        volumeRemain: Number(o.volume_remain ?? 0),
        locationId: locId,
        systemId: sysId,
        securityStatus: secMap.get(sysId) ?? null,
        isPlayerStructure: locId >= PLAYER_STRUCTURE_THRESHOLD,
      };
    }),
  );
}

async function fetchItemLiveOrders(regionId: number, typeId: number, signal?: AbortSignal): Promise<number> {
  const fetchedAt = new Date().toISOString();
  const collected: RawEsiOrder[] = [];

  const maxPages = 3;
  for (let page = 1; page <= maxPages; page++) {
    const { status, data, headers } = await esiFetch(
      `/markets/${regionId}/orders/?order_type=all&type_id=${typeId}&page=${page}`,
      { signal },
    );
    if (status === 404 || !Array.isArray(data)) break;
    collected.push(...(data as RawEsiOrder[]));
    const totalPages = Number(headers.get('x-pages') ?? 1);
    if (page >= totalPages) break;
  }

  await persistFetchedOrders(regionId, typeId, fetchedAt, collected, signal);
  return collected.length;
}

export async function runPriceSync(params: {
  regionId: number;
  typeIds: number[];
  includeHistory?: boolean;
  includeOrders: boolean;
  forceHistory: boolean;
}): Promise<void> {
  if (syncStatus.running) {
    throw new Error('Es läuft bereits eine ESI-Synchronisation.');
  }

  const uniqueIds = Array.from(new Set(params.typeIds));
  if (uniqueIds.length === 0) return;

  const includeHistory = params.includeHistory !== false;
  const historyOnly = includeHistory && !params.includeOrders;

  const db = getDb();
  const nameMap = new Map<number, string>();
  const rows = db
    .prepare(`SELECT type_id, name FROM item_types WHERE type_id IN (${uniqueIds.map(() => '?').join(',')})`)
    .all(...uniqueIds) as Array<{ type_id: number; name: string }>;
  for (const r of rows) nameMap.set(r.type_id, r.name);

  const abort = new AbortController();
  activeAbort = abort;
  const yesterday = getYesterdayUtcStr();

  syncStatus = {
    running: true,
    total: uniqueIds.length,
    completed: 0,
    skipped: 0,
    failed: 0,
    currentItem: 'Starte Abruf…',
    errorLimitRemain,
    errorLimitReset,
    lastError: null,
    finishedAt: null,
  };
  emitEvent({ type: 'sync_progress', status: getSyncStatus() });

  try {
    let idx = 0;
    let ordersWithinRule = 0;
    let historyWithinRule = 0;
    const worker = async () => {
      while (idx < uniqueIds.length && !abort.signal.aborted) {
        const tid = uniqueIds[idx++];
        const label = nameMap.get(tid) ?? `Item #${tid}`;
        syncStatus.currentItem = label;
        try {
          let didWork = false;
          if (includeHistory) {
            const historyFresh = isHistoryFresh(params.regionId, tid, false, yesterday);
            const needsHistory = historyOnly || params.forceHistory || !historyFresh;
            if (needsHistory) {
              if (historyFresh) historyWithinRule++;
              await fetchItemHistory30d(params.regionId, tid, abort.signal);
              didWork = true;
            }
          }
          if (params.includeOrders) {
            const ordersFresh = isOrdersFresh(params.regionId, tid);
            if (ordersFresh) ordersWithinRule++;
            await fetchItemLiveOrders(params.regionId, tid, abort.signal);
            didWork = true;
          }
          if (!didWork) {
            syncStatus.skipped++;
          }
          syncStatus.completed++;
        } catch (err: unknown) {
          if (abort.signal.aborted) break;
          syncStatus.failed++;
          syncStatus.lastError = err instanceof Error ? err.message : String(err);
          if (syncStatus.lastError.includes('Rate-Limit')) {
            break;
          }
        }
        emitEvent({ type: 'sync_progress', status: getSyncStatus() });
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, uniqueIds.length) }, () => worker()));
    const ruleHints: string[] = [];
    if (ordersWithinRule > 0) ruleHints.push(`${ordersWithinRule}× Orders < 5 Min.`);
    if (historyWithinRule > 0) ruleHints.push(`${historyWithinRule}× History < 24 Std.`);
    const hintSuffix = ruleHints.length > 0 ? ` · Regel-Hinweis: ${ruleHints.join(', ')}` : '';
    const actionLabel =
      params.includeOrders && !includeHistory
        ? 'Live-Orders aktualisiert'
        : includeHistory && !params.includeOrders
          ? 'Preishistorie aktualisiert'
          : 'Preise aktualisiert';
    const cacheSuffix = syncStatus.skipped > 0 ? `, ${syncStatus.skipped} aus Cache` : '';
    emitEvent({
      type: 'toast',
      level: syncStatus.failed > 0 || ruleHints.length > 0 ? 'warn' : 'success',
      message: abort.signal.aborted
        ? 'Preisabruf abgebrochen.'
        : `${actionLabel} (${syncStatus.completed}/${syncStatus.total}${cacheSuffix})${hintSuffix}.`,
    });
  } catch (err: unknown) {
    syncStatus.lastError = err instanceof Error ? err.message : String(err);
    emitEvent({ type: 'toast', level: 'error', message: syncStatus.lastError });
  } finally {
    syncStatus.running = false;
    syncStatus.currentItem = '';
    syncStatus.finishedAt = new Date().toISOString();
    activeAbort = null;
    emitEvent({ type: 'sync_progress', status: getSyncStatus() });
    emitEvent({ type: 'sessions_changed' });
  }
}

export async function resolveOrderStations(
  locations: Array<{ locationId: number; systemId?: number | null }>,
): Promise<{
  npcResolved: number;
  systemsResolved: number;
  playerStructures: number;
}> {
  const uniqueMap = new Map<number, number | null>();
  for (const loc of locations) {
    const lid = Number(loc.locationId);
    if (!Number.isFinite(lid) || lid <= 0) continue;
    const sid = loc.systemId != null && Number.isFinite(Number(loc.systemId)) && Number(loc.systemId) > 0
      ? Number(loc.systemId)
      : null;
    if (!uniqueMap.has(lid) || (uniqueMap.get(lid) == null && sid != null)) {
      uniqueMap.set(lid, sid);
    }
  }

  const allIds = Array.from(uniqueMap.keys());
  if (allIds.length === 0) {
    return { npcResolved: 0, systemsResolved: 0, playerStructures: 0 };
  }

  const cached = getCachedStationNames(allIds);
  const npcToResolve: number[] = [];
  const playerEntries: Array<{ locationId: number; systemId: number | null }> = [];

  for (const [locationId, systemId] of uniqueMap.entries()) {
    if (locationId >= PLAYER_STRUCTURE_THRESHOLD) {
      playerEntries.push({ locationId, systemId });
    } else if (!cached.has(locationId)) {
      npcToResolve.push(locationId);
    }
  }

  const toUpsert: Array<{ locationId: number; name: string }> = [];
  let npcResolved = 0;

  if (npcToResolve.length > 0) {
    const names = await resolveUniverseNames(npcToResolve);
    for (const [id, name] of names.entries()) {
      toUpsert.push({ locationId: id, name });
      npcResolved++;
    }
  }

  let systemsResolved = 0;
  const playerNeedingLabel = playerEntries.filter((p) => {
    const existing = cached.get(p.locationId);
    return !existing || existing.startsWith('Player Structure #');
  });

  if (playerNeedingLabel.length > 0) {
    const sysIds = Array.from(
      new Set(
        playerNeedingLabel
          .map((p) => p.systemId)
          .filter((sid): sid is number => sid != null && sid > 0),
      ),
    );
    const sysNames = sysIds.length > 0 ? await resolveUniverseNames(sysIds) : new Map<number, string>();
    for (const p of playerNeedingLabel) {
      const sysName = p.systemId != null ? sysNames.get(p.systemId) : undefined;
      if (sysName) {
        toUpsert.push({
          locationId: p.locationId,
          name: `${sysName} — Spielerstruktur #${p.locationId}`,
        });
        systemsResolved++;
      }
    }
  }

  if (toUpsert.length > 0) {
    upsertStationNames(toUpsert);
  }

  return {
    npcResolved,
    systemsResolved,
    playerStructures: playerEntries.length,
  };
}

export async function compareItemAcrossRegions(params: {
  typeId: number;
  regions: RegionInfo[];
  cachedQuotes?: Map<number, RegionPriceQuote>;
  signal?: AbortSignal;
  onQuote: (quote: RegionPriceQuote, completed: number, total: number, ruleExceeded: boolean) => void;
}): Promise<{ fetched: number; ruleExceeded: number }> {
  const { typeId, regions, cachedQuotes, signal, onQuote } = params;
  const total = regions.length;
  if (total === 0) return { fetched: 0, ruleExceeded: 0 };

  let idx = 0;
  let completed = 0;
  let fetchedCount = 0;
  let ruleExceededCount = 0;
  const nowMs = Date.now();
  const concurrency = Math.min(6, total);

  const worker = async () => {
    while (idx < total && !signal?.aborted) {
      const region = regions[idx++];
      const existing = cachedQuotes?.get(region.regionId);
      const lastOrderTs = existing?.fetchedAt ?? getSyncCacheTimestamp(region.regionId, typeId, 'orders');
      const ruleExceeded = isFreshIso(lastOrderTs, MARKET_ORDERS_TTL_MS, nowMs);
      if (ruleExceeded) ruleExceededCount++;

      let sellMin: number | null = null;
      let sellVolume = 0;
      let sellCount = 0;
      let buyMax: number | null = null;
      let buyVolume = 0;
      let buyCount = 0;
      let error: string | undefined;
      const fetchedAt = new Date().toISOString();
      const collected: RawEsiOrder[] = [];

      try {
        const maxPages = 3;
        for (let page = 1; page <= maxPages; page++) {
          const { status, data, headers } = await esiFetch(
            `/markets/${region.regionId}/orders/?order_type=all&type_id=${typeId}&page=${page}`,
            { signal },
          );
          if (status === 404 || !Array.isArray(data)) break;
          const pageOrders = data as RawEsiOrder[];
          collected.push(...pageOrders);
          for (const raw of pageOrders) {
            const price = Number(raw.price ?? 0);
            const vol = Number(raw.volume_remain ?? 0);
            if (!Number.isFinite(price) || price <= 0) continue;
            if (raw.is_buy_order) {
              buyCount++;
              buyVolume += vol;
              if (buyMax == null || price > buyMax) buyMax = price;
            } else {
              sellCount++;
              sellVolume += vol;
              if (sellMin == null || price < sellMin) sellMin = price;
            }
          }
          const totalPages = Number(headers.get('x-pages') ?? 1);
          if (page >= totalPages) break;
        }

        if (!signal?.aborted) {
          await persistFetchedOrders(region.regionId, typeId, fetchedAt, collected, signal);
        }
      } catch (err: unknown) {
        if (signal?.aborted) break;
        error = err instanceof Error ? err.message : String(err);
      }

      if (signal?.aborted) break;
      completed++;
      if (!error) fetchedCount++;
      onQuote(
        {
          regionId: region.regionId,
          regionName: region.name,
          hubName: region.hubName,
          isHub: region.isHub,
          sellMin,
          sellVolume,
          sellCount,
          buyMax,
          buyVolume,
          buyCount,
          fetchedAt: error ? undefined : fetchedAt,
          error,
        },
        completed,
        total,
        ruleExceeded,
      );
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { fetched: fetchedCount, ruleExceeded: ruleExceededCount };
}


