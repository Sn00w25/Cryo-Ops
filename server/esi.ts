import {
  MARKET_HISTORY_TTL_MS,
  MARKET_ORDERS_TTL_MS,
  type EsiBudgetStatus,
  type ExcludeFlags,
  type PriceHistoryPoint,
  type RegionInfo,
  type RegionPriceQuote,
  type RouteFlag,
  type ScannerJobStatus,
  type ServerEvent,
  type SyncEstimate,
  type SyncJobStatus,
} from '../shared/types.ts';
import {
  DEFAULT_EXCLUDE_FLAGS,
  getCachedRouteJumps,
  getCachedStationNames,
  getCachedSystemSecurity,
  getCompressedItemName,
  getDb,
  getDbMarketStats,
  getHistoryCoverage,
  getRegionPriceQuoteForRegion,
  getRegions,
  getScannerRegionScans,
  getSyncCacheTimestamp,
  saveOrderSnapshot,
  savePriceHistory,
  saveRegionBulkOrders,
  setSyncCacheTimestamp,
  upsertCharacterIds,
  upsertItemTypes,
  upsertMarketGroups,
  upsertRegionPriceQuote,
  upsertRegions,
  upsertRouteJumps,
  upsertStationNames,
  upsertSystemSecurity,
} from './db.ts';
import { computeOfflineRouteJumps } from './sdeRouting.ts';

const ESI_BASE = 'https://esi.evetech.net/latest';
const USER_AGENT = 'EVE-Fleet-Loot-Dashboard/1.0 (local-desktop-tool)';
const PLAYER_STRUCTURE_THRESHOLD = 1_000_000_000_000;
const CONCURRENCY = 4;
const ESI_FETCH_TIMEOUT_MS = 20_000;

// Centralized ESI Request Ticket Budget (60s sliding window)
// Strictly reserves >= 20 tickets/min exclusively for manual requests
// (= guaranteed >= 10 manual single-item refreshes/min even with Orders + History = 2 req/item).
export const TICKET_WINDOW_MS = 60_000;
export const TOTAL_GENERAL_LIMIT_PER_MIN = 150;
export const MANUAL_RESERVED_PER_MIN = 20;
export const MANUAL_MIN_SINGLE_ITEM_OPS = 10;
export const SCANNER_CAP_PER_MIN = TOTAL_GENERAL_LIMIT_PER_MIN - MANUAL_RESERVED_PER_MIN; // 130/min
export const HISTORY_TOTAL_LIMIT_PER_MIN = 100;
export const MANUAL_HISTORY_RESERVED_PER_MIN = 12;
export const SCANNER_HISTORY_CAP_PER_MIN = HISTORY_TOTAL_LIMIT_PER_MIN - MANUAL_HISTORY_RESERVED_PER_MIN; // 88/min
export const SCANNER_ERROR_LIMIT_FLOOR = 25;

export type EsiPriority = 'manual' | 'scanner';
export type EsiRequestKind = 'general' | 'history';

/**
 * Sliding-window ESI request scheduler that strictly protects manual single-item
 * operations (>= 20 tickets/min = >= 10 Orders+History refreshes/min) against
 * background bulk or history scanner traffic.
 */
export class EsiTicketBudget {
  private manualTicketTimestamps: number[] = [];
  private scannerTicketTimestamps: number[] = [];
  private manualHistoryTimestamps: number[] = [];
  private scannerHistoryTimestamps: number[] = [];

  public prune(now = Date.now()): void {
    const cutoff = now - TICKET_WINDOW_MS;
    while (this.manualTicketTimestamps.length > 0 && this.manualTicketTimestamps[0] <= cutoff) {
      this.manualTicketTimestamps.shift();
    }
    while (this.scannerTicketTimestamps.length > 0 && this.scannerTicketTimestamps[0] <= cutoff) {
      this.scannerTicketTimestamps.shift();
    }
    while (this.manualHistoryTimestamps.length > 0 && this.manualHistoryTimestamps[0] <= cutoff) {
      this.manualHistoryTimestamps.shift();
    }
    while (this.scannerHistoryTimestamps.length > 0 && this.scannerHistoryTimestamps[0] <= cutoff) {
      this.scannerHistoryTimestamps.shift();
    }
  }

  public getStatus(
    errRemain: number | null,
    errReset: number | null,
    now = Date.now(),
  ): EsiBudgetStatus {
    this.prune(now);
    const manualUsed = this.manualTicketTimestamps.length;
    const scannerUsed = this.scannerTicketTimestamps.length;
    const totalUsed = manualUsed + scannerUsed;
    const historyUsed = this.manualHistoryTimestamps.length + this.scannerHistoryTimestamps.length;
    const scannerPausedByErrorLimit =
      errRemain !== null && errRemain < SCANNER_ERROR_LIMIT_FLOOR;

    const manualAvailableNow = Math.max(0, TOTAL_GENERAL_LIMIT_PER_MIN - totalUsed);
    const scannerByCap = Math.max(0, SCANNER_CAP_PER_MIN - scannerUsed);
    const scannerByTotal = Math.max(
      0,
      TOTAL_GENERAL_LIMIT_PER_MIN - totalUsed - Math.max(0, MANUAL_RESERVED_PER_MIN - manualUsed),
    );
    const scannerAvailableNow = scannerPausedByErrorLimit
      ? 0
      : Math.min(scannerByCap, scannerByTotal);

    return {
      windowSeconds: TICKET_WINDOW_MS / 1000,
      totalLimitPerMin: TOTAL_GENERAL_LIMIT_PER_MIN,
      manualReservedPerMin: MANUAL_RESERVED_PER_MIN,
      manualMinSingleItemOps: MANUAL_MIN_SINGLE_ITEM_OPS,
      scannerCapPerMin: SCANNER_CAP_PER_MIN,
      manualUsedLastMin: manualUsed,
      scannerUsedLastMin: scannerUsed,
      manualAvailableNow,
      scannerAvailableNow,
      historyLimitPerMin: HISTORY_TOTAL_LIMIT_PER_MIN,
      historyUsedLastMin: historyUsed,
      errorLimitRemain: errRemain,
      errorLimitReset: errReset,
      scannerPausedByErrorLimit,
    };
  }

  /**
   * Attempts to reserve a ticket immediately without sleeping.
   * Returns `{ granted: true }` on success or `{ granted: false, waitMs }` when throttled.
   */
  public tryAcquire(
    priority: EsiPriority,
    kind: EsiRequestKind,
    errRemain: number | null,
    errReset: number | null,
    now = Date.now(),
  ): { granted: true } | { granted: false; waitMs: number } {
    this.prune(now);

    if (priority === 'manual') {
      const totalUsed = this.manualTicketTimestamps.length + this.scannerTicketTimestamps.length;
      const historyUsed = this.manualHistoryTimestamps.length + this.scannerHistoryTimestamps.length;
      const canGeneral = totalUsed < TOTAL_GENERAL_LIMIT_PER_MIN;
      const canHistory = kind !== 'history' || historyUsed < HISTORY_TOTAL_LIMIT_PER_MIN;
      if (canGeneral && canHistory) {
        this.manualTicketTimestamps.push(now);
        if (kind === 'history') this.manualHistoryTimestamps.push(now);
        return { granted: true };
      }
      return { granted: false, waitMs: 350 };
    }

    // Scanner lane: strictly respects error-limit floor AND manual reservation
    if (errRemain !== null && errRemain < SCANNER_ERROR_LIMIT_FLOOR) {
      const waitSec = Math.min(Math.max(errReset ?? 5, 2), 30);
      return { granted: false, waitMs: waitSec * 1000 };
    }

    const manualUsed = this.manualTicketTimestamps.length;
    const scannerUsed = this.scannerTicketTimestamps.length;
    const totalUsed = manualUsed + scannerUsed;
    const remainingManualReserve = Math.max(0, MANUAL_RESERVED_PER_MIN - manualUsed);

    const canGeneral =
      scannerUsed < SCANNER_CAP_PER_MIN &&
      totalUsed + remainingManualReserve < TOTAL_GENERAL_LIMIT_PER_MIN;

    const historyManualUsed = this.manualHistoryTimestamps.length;
    const historyScannerUsed = this.scannerHistoryTimestamps.length;
    const historyTotalUsed = historyManualUsed + historyScannerUsed;
    const remainingHistoryReserve = Math.max(
      0,
      MANUAL_HISTORY_RESERVED_PER_MIN - historyManualUsed,
    );
    const canHistory =
      kind !== 'history' ||
      (historyScannerUsed < SCANNER_HISTORY_CAP_PER_MIN &&
        historyTotalUsed + remainingHistoryReserve < HISTORY_TOTAL_LIMIT_PER_MIN);

    if (canGeneral && canHistory) {
      this.scannerTicketTimestamps.push(now);
      if (kind === 'history') this.scannerHistoryTimestamps.push(now);
      return { granted: true };
    }

    const oldest =
      kind === 'history' && !canHistory
        ? this.scannerHistoryTimestamps[0] ?? now
        : this.scannerTicketTimestamps[0] ?? now;
    const waitMs = Math.max(250, Math.min(1500, oldest + TICKET_WINDOW_MS - now + 50));
    return { granted: false, waitMs };
  }
}

const esiTicketBudget = new EsiTicketBudget();

type EventEmitter = (ev: ServerEvent) => void;
let emitEvent: EventEmitter = () => {};

let errorLimitRemain: number | null = null;
let errorLimitReset: number | null = null;

export function getEsiBudgetStatus(): EsiBudgetStatus {
  return esiTicketBudget.getStatus(errorLimitRemain, errorLimitReset);
}

async function acquireEsiTicket(
  priority: EsiPriority,
  kind: EsiRequestKind,
  signal?: AbortSignal,
): Promise<void> {
  while (true) {
    if (signal?.aborted) throw new Error('Abgebrochen');
    const attempt = esiTicketBudget.tryAcquire(priority, kind, errorLimitRemain, errorLimitReset);
    if (attempt.granted) return;
    await sleep(attempt.waitMs, signal);
  }
}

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

function composeAbortSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

async function esiFetch(
  pathWithQuery: string,
  options?: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
    priority?: EsiPriority;
    kind?: EsiRequestKind;
  },
): Promise<{ status: number; data: unknown; headers: Headers }> {
  const priority: EsiPriority = options?.priority ?? 'manual';
  const kind: EsiRequestKind =
    options?.kind ?? (pathWithQuery.includes('/history/') ? 'history' : 'general');

  // Acquire a rate-limit ticket (reserves >= 20/min for manual requests)
  await acquireEsiTicket(priority, kind, options?.signal);

  // Respect ESI error limit proactively
  const errorFloor = priority === 'scanner' ? SCANNER_ERROR_LIMIT_FLOOR : 10;
  if (errorLimitRemain !== null && errorLimitRemain < errorFloor && errorLimitReset && errorLimitReset > 0) {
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
    signal: composeAbortSignal(options?.signal, ESI_FETCH_TIMEOUT_MS),
  });

  const remain = res.headers.get('x-esi-error-limit-remain');
  const reset = res.headers.get('x-esi-error-limit-reset');
  if (remain !== null) {
    const parsedRemain = Number(remain);
    if (Number.isFinite(parsedRemain)) errorLimitRemain = parsedRemain;
  }
  if (reset !== null) {
    const parsedReset = Number(reset);
    if (Number.isFinite(parsedReset)) errorLimitReset = parsedReset;
  }

  if (res.status === 420 || res.status === 429) {
    const parsedRetry = Number(res.headers.get('retry-after') ?? reset ?? 15);
    const retrySec = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 15;
    throw new Error(`ESI Rate-Limit erreicht (HTTP ${res.status}). Bitte ${retrySec}s warten.`);
  }

  if (res.status === 404) {
    return { status: 404, data: null, headers: res.headers };
  }

  if (!res.ok) {
    throw new Error(`ESI HTTP ${res.status} bei ${pathWithQuery}`);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Ungültige JSON-Antwort von ESI bei ${pathWithQuery}`);
  }
  return { status: res.status, data, headers: res.headers };
}

async function resolveUniverseNames(
  ids: number[],
  signal?: AbortSignal,
  priority: EsiPriority = 'manual',
): Promise<Map<number, string>> {
  const unique = Array.from(new Set(ids.filter((id) => Number.isFinite(id) && id > 0)));
  const result = new Map<number, string>();
  for (let i = 0; i < unique.length; i += 500) {
    const chunk = unique.slice(i, i + 500);
    const { data } = await esiFetch('/universe/names/', {
      method: 'POST',
      body: chunk,
      signal,
      priority,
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

async function resolveSystemSecurityBatch(
  systemIds: number[],
  signal?: AbortSignal,
  priority: EsiPriority = 'manual',
): Promise<Map<number, number>> {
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
        const { data } = await esiFetch(`/universe/systems/${sid}/`, { signal, priority });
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

async function fetchItemHistory30d(
  regionId: number,
  typeId: number,
  signal?: AbortSignal,
  priority: EsiPriority = 'manual',
): Promise<number> {
  const { status, data } = await esiFetch(`/markets/${regionId}/history/?type_id=${typeId}`, {
    signal,
    priority,
    kind: 'history',
  });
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
  type_id?: number;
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
  priority: EsiPriority = 'manual',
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
    priority,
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
        const namesMap = await resolveUniverseNames(missingStations, signal, priority);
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

async function fetchItemLiveOrders(
  regionId: number,
  typeId: number,
  signal?: AbortSignal,
  priority: EsiPriority = 'manual',
): Promise<number> {
  const fetchedAt = new Date().toISOString();
  const collected: RawEsiOrder[] = [];

  const maxPages = 3;
  for (let page = 1; page <= maxPages; page++) {
    const { status, data, headers } = await esiFetch(
      `/markets/${regionId}/orders/?order_type=all&type_id=${typeId}&page=${page}`,
      { signal, priority },
    );
    if (status === 404 || !Array.isArray(data)) break;
    collected.push(...(data as RawEsiOrder[]));
    const totalPages = Number(headers.get('x-pages') ?? 1);
    if (page >= totalPages) break;
  }

  await persistFetchedOrders(regionId, typeId, fetchedAt, collected, signal, priority);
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
    // Small single-item / few-item requests get guaranteed manual priority; large batch syncs use scanner priority
    const lanePriority: EsiPriority = uniqueIds.length <= 5 ? 'manual' : 'scanner';
    let idx = 0;
    let ordersWithinRule = 0;
    let historyWithinRule = 0;
    const unavailableNames: string[] = [];
    const regionRow = db
      .prepare(`SELECT name, hub_name FROM regions WHERE region_id = ?`)
      .get(params.regionId) as { name: string; hub_name: string | null } | undefined;
    const regionLabel = regionRow
      ? regionRow.hub_name
        ? `${regionRow.name} (${regionRow.hub_name})`
        : regionRow.name
      : `Region #${params.regionId}`;

    const worker = async () => {
      while (idx < uniqueIds.length && !abort.signal.aborted) {
        const tid = uniqueIds[idx++];
        const label = nameMap.get(tid) ?? `Item #${tid}`;
        syncStatus.currentItem = label;
        try {
          let didWork = false;
          let historyCount: number | null = null;
          let ordersCount: number | null = null;

          if (includeHistory) {
            const historyFresh = isHistoryFresh(params.regionId, tid, false, yesterday);
            const needsHistory = historyOnly || params.forceHistory || !historyFresh;
            if (needsHistory) {
              if (historyFresh) historyWithinRule++;
              historyCount = await fetchItemHistory30d(params.regionId, tid, abort.signal, lanePriority);
              didWork = true;
            } else {
              const existingHist = db
                .prepare(`SELECT COUNT(*) AS cnt FROM price_history WHERE region_id = ? AND type_id = ?`)
                .get(params.regionId, tid) as { cnt: number } | undefined;
              historyCount = Number(existingHist?.cnt ?? 0);
            }
          }
          if (params.includeOrders) {
            const ordersFresh = isOrdersFresh(params.regionId, tid);
            if (ordersFresh) ordersWithinRule++;
            ordersCount = await fetchItemLiveOrders(params.regionId, tid, abort.signal, lanePriority);
            didWork = true;
          }
          if (!didWork) {
            syncStatus.skipped++;
          }

          const historyUnavailable = includeHistory && historyCount === 0;
          const ordersUnavailable = params.includeOrders && ordersCount === 0;
          const allRequestedUnavailable =
            (includeHistory && params.includeOrders && historyUnavailable && ordersUnavailable) ||
            (includeHistory && !params.includeOrders && historyUnavailable) ||
            (!includeHistory && params.includeOrders && ordersUnavailable);
          if (allRequestedUnavailable) {
            unavailableNames.push(label);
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
    const dataKindLabel =
      params.includeOrders && !includeHistory
        ? 'Live-Orders'
        : includeHistory && !params.includeOrders
          ? 'Preishistorie'
          : 'Preise';
    const cacheSuffix = syncStatus.skipped > 0 ? `, ${syncStatus.skipped} aus Cache` : '';

    let toastLevel: 'success' | 'warn' = syncStatus.failed > 0 || ruleHints.length > 0 || unavailableNames.length > 0 ? 'warn' : 'success';
    let toastMessage: string;
    if (abort.signal.aborted) {
      toastMessage = 'Preisabruf abgebrochen.';
      toastLevel = 'warn';
    } else if (uniqueIds.length === 1 && unavailableNames.length === 1 && syncStatus.failed === 0) {
      toastMessage = `Keine ${dataKindLabel} für „${unavailableNames[0]}“ in ${regionLabel} verfügbar${hintSuffix}.`;
      toastLevel = 'warn';
    } else if (unavailableNames.length > 0 && unavailableNames.length === syncStatus.completed && syncStatus.failed === 0) {
      toastMessage = `In ${regionLabel} sind für die ${unavailableNames.length} angefragten Items keine ${dataKindLabel} verfügbar${hintSuffix}.`;
      toastLevel = 'warn';
    } else {
      const emptySuffix =
        unavailableNames.length > 0
          ? ` · Keine ${dataKindLabel} in ${regionLabel} für ${unavailableNames.length} Item(s)`
          : '';
      toastMessage = `${actionLabel} (${syncStatus.completed}/${syncStatus.total}${cacheSuffix})${emptySuffix}${hintSuffix}.`;
    }

    emitEvent({
      type: 'toast',
      level: toastLevel,
      message: toastMessage,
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
  excludeFlags?: ExcludeFlags;
  cachedQuotes?: Map<number, RegionPriceQuote>;
  signal?: AbortSignal;
  onQuote: (quote: RegionPriceQuote, completed: number, total: number, ruleExceeded: boolean) => void;
}): Promise<{ fetched: number; ruleExceeded: number }> {
  const { typeId, regions, cachedQuotes, signal, onQuote } = params;
  const excludeFlags = params.excludeFlags ?? DEFAULT_EXCLUDE_FLAGS;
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

      const rawQuote: RegionPriceQuote = {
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
      };

      let displayQuote = rawQuote;
      if (!error) {
        fetchedCount++;
        const savedTs = upsertRegionPriceQuote(typeId, rawQuote);
        displayQuote =
          collected.length > 0
            ? {
                ...getRegionPriceQuoteForRegion(typeId, region, excludeFlags),
                fetchedAt: savedTs,
              }
            : { ...rawQuote, fetchedAt: savedTs };
      }

      onQuote(displayQuote, completed, total, ruleExceeded);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { fetched: fetchedCount, ruleExceeded: ruleExceededCount };
}

// ============================================================================
// Market Scanner ESI Engine (strictly runs on 'scanner' priority lane)
// ============================================================================

let activeScannerAbort: AbortController | null = null;
let scannerJob: Omit<ScannerJobStatus, 'budget'> = {
  running: false,
  kind: 'idle',
  label: '',
  total: 0,
  completed: 0,
  failed: 0,
  currentDetail: '',
  lastError: null,
  finishedAt: null,
};

export function getScannerJobStatus(): ScannerJobStatus {
  return {
    ...scannerJob,
    budget: getEsiBudgetStatus(),
  };
}

function emitScannerProgress(): void {
  emitEvent({ type: 'scanner_progress', status: getScannerJobStatus() });
}

export function abortActiveScanner(): void {
  if (activeScannerAbort) {
    activeScannerAbort.abort();
    activeScannerAbort = null;
  }
}

export async function runRegionBulkOrderScan(
  regionIds: number[],
  force = false,
): Promise<void> {
  if (scannerJob.running) {
    throw new Error('Es läuft bereits ein Scanner-Abruf.');
  }

  const uniqueRegionIds = Array.from(new Set(regionIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueRegionIds.length === 0) return;

  const existingScans = new Map(getScannerRegionScans().map((s) => [s.regionId, s]));
  const regionNames = new Map(
    getRegions().map((r) => [r.regionId, r.hubName ? `${r.name} (${r.hubName})` : r.name]),
  );

  const pendingRegionIds = force
    ? uniqueRegionIds
    : uniqueRegionIds.filter((rid) => !existingScans.get(rid)?.fresh);

  if (pendingRegionIds.length === 0) {
    emitEvent({
      type: 'toast',
      level: 'info',
      message: 'Ausgewählte Regionen sind bereits frisch (< 5 Min. Cache).',
    });
    return;
  }

  const abort = new AbortController();
  activeScannerAbort = abort;

  scannerJob = {
    running: true,
    kind: 'bulk_orders',
    label: `Bulk-Orders (${pendingRegionIds.length} ${pendingRegionIds.length === 1 ? 'Region' : 'Regionen'})`,
    total: pendingRegionIds.length,
    completed: 0,
    failed: 0,
    currentDetail: 'Starte regionalen Bulk-Order-Scan…',
    lastError: null,
    finishedAt: null,
  };
  emitScannerProgress();

  let totalOrdersSaved = 0;
  let regionsCompleted = 0;

  try {
    for (const rid of pendingRegionIds) {
      if (abort.signal.aborted) break;
      const rName = regionNames.get(rid) ?? `Region #${rid}`;
      scannerJob.currentDetail = `${rName}: Lade Seite 1…`;
      emitScannerProgress();

      try {
        const first = await esiFetch(`/markets/${rid}/orders/?order_type=all&page=1`, {
          signal: abort.signal,
          priority: 'scanner',
        });

        const totalPages = Math.max(1, Math.min(Number(first.headers.get('x-pages') ?? 1), 600));
        const allOrders: RawEsiOrder[] = Array.isArray(first.data) ? [...(first.data as RawEsiOrder[])] : [];

        scannerJob.total = totalPages;
        scannerJob.completed = 1;
        scannerJob.currentDetail = `${rName}: Seite 1/${totalPages} (${allOrders.length.toLocaleString('de-DE')} Orders)`;
        emitScannerProgress();

        if (totalPages > 1) {
          const pagesToFetch = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
          let pIdx = 0;
          const worker = async () => {
            while (pIdx < pagesToFetch.length && !abort.signal.aborted) {
              const page = pagesToFetch[pIdx++];
              let lastPageErr: unknown = null;
              let pageSucceeded = false;

              for (let attempt = 0; attempt < 2; attempt++) {
                try {
                  const res = await esiFetch(`/markets/${rid}/orders/?order_type=all&page=${page}`, {
                    signal: abort.signal,
                    priority: 'scanner',
                  });
                  if (Array.isArray(res.data)) {
                    allOrders.push(...(res.data as RawEsiOrder[]));
                  }
                  pageSucceeded = true;
                  break;
                } catch (err: unknown) {
                  lastPageErr = err;
                  if (abort.signal.aborted) break;
                  const msg = err instanceof Error ? err.message : String(err);
                  // Never retry rate-limit responses; retry transient network/5xx errors once
                  if (msg.includes('Rate-Limit') || attempt === 1) break;
                  await sleep(800, abort.signal);
                }
              }

              if (abort.signal.aborted) break;
              if (pageSucceeded) {
                scannerJob.completed++;
                if (scannerJob.completed % 5 === 0 || scannerJob.completed === totalPages) {
                  scannerJob.currentDetail = `${rName}: Seite ${scannerJob.completed}/${totalPages} (${allOrders.length.toLocaleString('de-DE')} Orders)`;
                  emitScannerProgress();
                }
              } else {
                scannerJob.failed++;
                scannerJob.lastError =
                  lastPageErr instanceof Error ? lastPageErr.message : String(lastPageErr);
                if (scannerJob.lastError.includes('Rate-Limit')) break;
              }
            }
          };
          await Promise.all(Array.from({ length: 3 }, () => worker()));
        }

        if (abort.signal.aborted) break;

        // Resolve security statuses for uncached solar systems in this region (cached permanently in SQLite)
        const valid = allOrders.filter(
          (o) =>
            Number.isFinite(Number(o.type_id)) &&
            Number(o.type_id) > 0 &&
            Number.isFinite(Number(o.price)) &&
            Number(o.price) > 0,
        );
        const sysIds = Array.from(
          new Set(valid.map((o) => Number(o.system_id ?? 0)).filter((sid) => sid > 0)),
        );
        const uncachedSys = sysIds.filter((sid) => getCachedSystemSecurity(sid) === null);
        if (uncachedSys.length > 0 && !abort.signal.aborted) {
          scannerJob.currentDetail = `${rName}: Lade Sicherheitsstatus (${uncachedSys.length} Systeme)…`;
          emitScannerProgress();
        }
        const secMap = await resolveSystemSecurityBatch(sysIds, abort.signal, 'scanner');

        if (abort.signal.aborted) break;

        scannerJob.currentDetail = `${rName}: Speichere ${valid.length.toLocaleString('de-DE')} Orders…`;
        emitScannerProgress();

        const saved = saveRegionBulkOrders(
          rid,
          valid.map((o) => {
            const locId = Number(o.location_id ?? 0);
            const sysId = Number(o.system_id ?? 0);
            return {
              typeId: Number(o.type_id),
              isBuy: Boolean(o.is_buy_order),
              price: Number(o.price),
              volumeRemain: Number(o.volume_remain ?? 0),
              locationId: locId,
              systemId: sysId,
              securityStatus: secMap.get(sysId) ?? null,
              isPlayerStructure: locId >= PLAYER_STRUCTURE_THRESHOLD,
            };
          }),
          totalPages,
        );

        totalOrdersSaved += saved.orderCount;
        regionsCompleted++;
      } catch (err: unknown) {
        if (abort.signal.aborted) break;
        scannerJob.failed++;
        scannerJob.lastError = err instanceof Error ? err.message : String(err);
        if (scannerJob.lastError.includes('Rate-Limit')) break;
      }
    }

    emitEvent({
      type: 'toast',
      level: abort.signal.aborted ? 'info' : scannerJob.failed > 0 ? 'warn' : 'success',
      message: abort.signal.aborted
        ? 'Regionaler Bulk-Scan abgebrochen.'
        : `Bulk-Scan abgeschlossen: ${regionsCompleted} ${regionsCompleted === 1 ? 'Region' : 'Regionen'} (${totalOrdersSaved.toLocaleString('de-DE')} Orders).`,
    });
  } finally {
    scannerJob.running = false;
    scannerJob.kind = 'idle';
    scannerJob.currentDetail = '';
    scannerJob.finishedAt = new Date().toISOString();
    activeScannerAbort = null;
    emitScannerProgress();
  }
}

export async function runScannerHistorySync(params: {
  regionId: number;
  typeIds: number[];
}): Promise<void> {
  if (scannerJob.running) {
    throw new Error('Es läuft bereits ein Scanner-Abruf.');
  }

  const yesterday = getYesterdayUtcStr();
  const uniqueIds = Array.from(new Set(params.typeIds.filter((id) => Number.isInteger(id) && id > 0)));
  const pendingIds = uniqueIds.filter((tid) => !isHistoryFresh(params.regionId, tid, false, yesterday));

  if (pendingIds.length === 0) {
    emitEvent({
      type: 'toast',
      level: 'info',
      message: `Alle ${uniqueIds.length} ausgewählten Items haben bereits aktuelle 24h-Preishistorie.`,
    });
    return;
  }

  const abort = new AbortController();
  activeScannerAbort = abort;

  const db = getDb();
  const nameRows = db
    .prepare(`SELECT type_id, name FROM item_types WHERE type_id IN (${pendingIds.map(() => '?').join(',')})`)
    .all(...pendingIds) as Array<{ type_id: number; name: string }>;
  const nameMap = new Map(nameRows.map((r) => [r.type_id, r.name]));

  scannerJob = {
    running: true,
    kind: 'history_sync',
    label: `Historie nachladen (${pendingIds.length} Items)`,
    total: pendingIds.length,
    completed: 0,
    failed: 0,
    currentDetail: 'Starte gedrosselten Historien-Abruf…',
    lastError: null,
    finishedAt: null,
  };
  emitScannerProgress();

  try {
    let idx = 0;
    const worker = async () => {
      while (idx < pendingIds.length && !abort.signal.aborted) {
        const tid = pendingIds[idx++];
        const itemName = nameMap.get(tid) ?? `Item #${tid}`;
        scannerJob.currentDetail = `${itemName} (${scannerJob.completed + 1}/${pendingIds.length})`;
        try {
          await fetchItemHistory30d(params.regionId, tid, abort.signal, 'scanner');
          scannerJob.completed++;
        } catch (err: unknown) {
          if (abort.signal.aborted) break;
          scannerJob.failed++;
          scannerJob.lastError = err instanceof Error ? err.message : String(err);
          if (scannerJob.lastError.includes('Rate-Limit')) break;
        }
        emitScannerProgress();
      }
    };

    await Promise.all(Array.from({ length: 2 }, () => worker()));

    emitEvent({
      type: 'toast',
      level: abort.signal.aborted ? 'info' : scannerJob.failed > 0 ? 'warn' : 'success',
      message: abort.signal.aborted
        ? `Historien-Abruf abgebrochen (${scannerJob.completed}/${pendingIds.length}).`
        : `Historie aktualisiert: ${scannerJob.completed}/${pendingIds.length} Items geladen.`,
    });
  } finally {
    scannerJob.running = false;
    scannerJob.kind = 'idle';
    scannerJob.currentDetail = '';
    scannerJob.finishedAt = new Date().toISOString();
    activeScannerAbort = null;
    emitScannerProgress();
  }
}

export async function resolveScannerArbitrageMetadata(params: {
  routePairs: Array<{ origin: number; dest: number }>;
  stationIds: number[];
  typeIds: number[];
  routeFlag: RouteFlag;
  maxRoutes?: number;
  signal?: AbortSignal;
}): Promise<{ routesResolved: number; namesResolved: number }> {
  let routesResolved = 0;
  let namesResolved = 0;

  // 1. Batch-resolve missing NPC station names & item names in minimal POST /universe/names/ calls
  const idsToResolve = Array.from(
    new Set([
      ...params.stationIds.filter((id) => id > 0 && id < PLAYER_STRUCTURE_THRESHOLD),
      ...params.typeIds.filter((id) => id > 0),
    ]),
  );
  if (idsToResolve.length > 0 && !params.signal?.aborted) {
    try {
      const resolvedNames = await resolveUniverseNames(idsToResolve, params.signal, 'scanner');
      const stationSet = new Set(params.stationIds);
      const typeSet = new Set(params.typeIds);
      const stationsToSave: Array<{ locationId: number; name: string }> = [];
      const typesToSave: Array<{ typeId: number; name: string }> = [];
      for (const [id, name] of resolvedNames.entries()) {
        if (stationSet.has(id)) stationsToSave.push({ locationId: id, name });
        if (typeSet.has(id)) typesToSave.push({ typeId: id, name });
        namesResolved++;
      }
      if (stationsToSave.length > 0) upsertStationNames(stationsToSave);
      if (typesToSave.length > 0) upsertItemTypes(typesToSave);
    } catch {
      // non-fatal
    }
  }

  // 2. Resolve uncached system routes (capped per request so scanner tickets stay gentle)
  const budget = getEsiBudgetStatus();
  const maxAllowed = Math.min(params.maxRoutes ?? 25, Math.max(0, budget.scannerAvailableNow));
  const pendingPairs: Array<{ origin: number; dest: number }> = [];
  const seen = new Set<string>();
  for (const p of params.routePairs) {
    if (p.origin === p.dest || p.origin <= 0 || p.dest <= 0) continue;
    const key = p.origin < p.dest ? `${p.origin}:${p.dest}` : `${p.dest}:${p.origin}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (computeOfflineRouteJumps(p.origin, p.dest, params.routeFlag) !== null) continue;
    if (getCachedRouteJumps(p.origin, p.dest, params.routeFlag) !== null) continue;
    pendingPairs.push(p);
    if (pendingPairs.length >= maxAllowed) break;
  }

  if (pendingPairs.length > 0 && !params.signal?.aborted) {
    const toUpsert: Array<{
      originSystemId: number;
      destinationSystemId: number;
      routeFlag: RouteFlag;
      jumps: number;
    }> = [];

    let idx = 0;
    const worker = async () => {
      while (idx < pendingPairs.length && !params.signal?.aborted) {
        const pair = pendingPairs[idx++];
        try {
          const { status, data } = await esiFetch(
            `/route/${pair.origin}/${pair.dest}/?flag=${params.routeFlag}`,
            { signal: params.signal, priority: 'scanner' },
          );
          if (status === 200 && Array.isArray(data)) {
            const jumps = Math.max(0, data.length - 1);
            toUpsert.push({
              originSystemId: pair.origin,
              destinationSystemId: pair.dest,
              routeFlag: params.routeFlag,
              jumps,
            });
            routesResolved++;
          }
        } catch {
          // unreachable route (e.g. disconnected/Pochven) or rate limit — skip gracefully
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(3, pendingPairs.length) }, () => worker()));
    if (toUpsert.length > 0) upsertRouteJumps(toUpsert);
  }

  return { routesResolved, namesResolved };
}



