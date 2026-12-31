import type {
  ArbitrageScanResult,
  ExcludeFlags,
  LiquidityScanResult,
  RouteFlag,
  ScannerBandKey,
  ScannerDays,
  ScannerFeeConfig,
  ScannerRegionScanInfo,
  ShortageScanResult,
} from '../shared/types.ts';
import { MARKET_ORDERS_TTL_MS } from '../shared/types.ts';
import {
  calcMedian,
  clampFeeRate,
  computeBandDepth,
  computeLiquidityMetrics,
  computeSpreadAndNetMargin,
  evaluateListingArbitrage,
  getBandPct,
  matchInstantArbitrageBook,
} from '../shared/tradingMath.ts';
import {
  getCachedStationNames,
  getDb,
  getDescendantGroupIds,
  getRegions,
} from './db.ts';
import { computeOfflineRouteJumps } from './sdeRouting.ts';

type RawRegionOrderRow = {
  region_id: number;
  type_id: number;
  is_buy: number;
  price: number;
  volume_remain: number;
  location_id: number;
  system_id: number;
  security_status: number | null;
  is_player_structure: number;
};

interface RollingHistoryStat {
  dailyVolume: number;
  dailyIskVolume: number;
  avgPrice: number;
  medianPrice: number | null;
  activeDays: number;
}

/**
 * Replaces the cached bulk order book for a region atomically inside a transaction
 * and updates scan freshness metadata.
 */
export function saveRegionBulkOrders(
  regionId: number,
  orders: Array<{
    typeId: number;
    isBuy: boolean;
    price: number;
    volumeRemain: number;
    locationId: number;
    systemId: number;
    securityStatus: number | null;
    isPlayerStructure: boolean;
  }>,
  pages: number,
): { orderCount: number; itemCount: number; scannedAt: string } {
  const db = getDb();
  const scannedAt = new Date().toISOString();
  const typeSet = new Set<number>();
  const insert = db.prepare(`
    INSERT INTO scanner_region_orders
      (region_id, type_id, is_buy, price, volume_remain, location_id, system_id, security_status, is_player_structure)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM scanner_region_orders WHERE region_id = ?`).run(regionId);
    for (const o of orders) {
      typeSet.add(o.typeId);
      insert.run(
        regionId,
        o.typeId,
        o.isBuy ? 1 : 0,
        o.price,
        o.volumeRemain,
        o.locationId,
        o.systemId,
        o.securityStatus,
        o.isPlayerStructure ? 1 : 0,
      );
    }
    db.prepare(`
      INSERT INTO scanner_region_scans (region_id, scanned_at, order_count, item_count, pages)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(region_id) DO UPDATE SET
        scanned_at = excluded.scanned_at,
        order_count = excluded.order_count,
        item_count = excluded.item_count,
        pages = excluded.pages
    `).run(regionId, scannedAt, orders.length, typeSet.size, pages);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { orderCount: orders.length, itemCount: typeSet.size, scannedAt };
}

export function getScannerRegionScans(): ScannerRegionScanInfo[] {
  const db = getDb();
  const nowMs = Date.now();
  const rows = db
    .prepare(`
      SELECT
        r.region_id,
        r.name,
        r.hub_name,
        r.is_hub,
        s.scanned_at,
        COALESCE(s.order_count, 0) AS order_count,
        COALESCE(s.item_count, 0) AS item_count,
        COALESCE(s.pages, 0) AS pages
      FROM regions r
      LEFT JOIN scanner_region_scans s ON s.region_id = r.region_id
      WHERE r.region_id >= 10000000 AND r.region_id < 11000000
      ORDER BY r.is_hub DESC, s.scanned_at DESC, r.name ASC
    `)
    .all() as Array<{
    region_id: number;
    name: string;
    hub_name: string | null;
    is_hub: number;
    scanned_at: string | null;
    order_count: number;
    item_count: number;
    pages: number;
  }>;

  return rows.map((r) => {
    const parsed = r.scanned_at ? Date.parse(r.scanned_at) : NaN;
    const fresh = Number.isFinite(parsed) && nowMs - parsed < MARKET_ORDERS_TTL_MS;
    return {
      regionId: r.region_id,
      regionName: r.name,
      hubName: r.hub_name ?? undefined,
      isHub: r.is_hub === 1,
      scannedAt: r.scanned_at,
      orderCount: Number(r.order_count ?? 0),
      itemCount: Number(r.item_count ?? 0),
      pages: Number(r.pages ?? 0),
      fresh,
    };
  });
}

export function getCachedRouteJumps(
  originSystemId: number,
  destSystemId: number,
  flag: RouteFlag,
): number | null {
  if (originSystemId === destSystemId) return 0;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT jumps FROM system_routes WHERE origin_system_id = ? AND destination_system_id = ? AND route_flag = ?`,
    )
    .get(originSystemId, destSystemId, flag) as { jumps: number } | undefined;
  if (row) return Number(row.jumps);
  return computeOfflineRouteJumps(originSystemId, destSystemId, flag);
}

export function getCachedRouteJumpsMap(
  pairs: Array<{ origin: number; dest: number }>,
  flag: RouteFlag,
): Map<string, number> {
  const result = new Map<string, number>();
  if (pairs.length === 0) return result;
  const db = getDb();
  const stmt = db.prepare(
    `SELECT jumps FROM system_routes WHERE origin_system_id = ? AND destination_system_id = ? AND route_flag = ?`,
  );
  for (const p of pairs) {
    const key = `${p.origin}:${p.dest}`;
    if (result.has(key)) continue;
    if (p.origin === p.dest) {
      result.set(key, 0);
      continue;
    }
    const row = stmt.get(p.origin, p.dest, flag) as { jumps: number } | undefined;
    if (row) {
      result.set(key, Number(row.jumps));
      continue;
    }
    const offline = computeOfflineRouteJumps(p.origin, p.dest, flag);
    if (offline != null) {
      result.set(key, offline);
    }
  }
  return result;
}

export function upsertRouteJumps(
  entries: Array<{ originSystemId: number; destinationSystemId: number; routeFlag: RouteFlag; jumps: number }>,
): void {
  if (entries.length === 0) return;
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO system_routes (origin_system_id, destination_system_id, route_flag, jumps, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(origin_system_id, destination_system_id, route_flag) DO UPDATE SET
      jumps = excluded.jumps,
      updated_at = excluded.updated_at
  `);
  db.exec('BEGIN');
  try {
    for (const e of entries) {
      stmt.run(e.originSystemId, e.destinationSystemId, e.routeFlag, e.jumps, now);
      // Routes in EVE are undirected graphs between stargates
      stmt.run(e.destinationSystemId, e.originSystemId, e.routeFlag, e.jumps, now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getScannerCandidateTypeIds(params: {
  regionId: number;
  groupId?: number | null;
  limit?: number;
}): number[] {
  const db = getDb();
  const limit = Math.min(Math.max(params.limit ?? 80, 1), 300);

  if (params.groupId != null) {
    const gids = getDescendantGroupIds(params.groupId);
    if (gids.length === 0) return [];
    const hasBulk = db
      .prepare(`SELECT 1 FROM scanner_region_scans WHERE region_id = ?`)
      .get(params.regionId);
    if (hasBulk) {
      const rows = db
        .prepare(`
          SELECT o.type_id, COUNT(*) AS order_cnt
          FROM scanner_region_orders o
          JOIN item_types t ON t.type_id = o.type_id
          WHERE o.region_id = ? AND t.market_group_id IN (${gids.map(() => '?').join(',')})
          GROUP BY o.type_id
          ORDER BY order_cnt DESC
          LIMIT ?
        `)
        .all(params.regionId, ...gids, limit) as Array<{ type_id: number }>;
      if (rows.length > 0) return rows.map((r) => r.type_id);
    }
    const fallback = db
      .prepare(`
        SELECT type_id FROM item_types
        WHERE market_group_id IN (${gids.map(() => '?').join(',')})
        ORDER BY name ASC
        LIMIT ?
      `)
      .all(...gids, limit) as Array<{ type_id: number }>;
    return fallback.map((r) => r.type_id);
  }

  const rows = db
    .prepare(`
      SELECT type_id, COUNT(*) AS order_cnt
      FROM scanner_region_orders
      WHERE region_id = ?
      GROUP BY type_id
      ORDER BY order_cnt DESC
      LIMIT ?
    `)
    .all(params.regionId, limit) as Array<{ type_id: number }>;
  return rows.map((r) => r.type_id);
}

function buildExcludeSql(alias: string, flags: ExcludeFlags, onlySells = false): string {
  const parts: string[] = [];
  if (onlySells) parts.push(`${alias}.is_buy = 0`);
  if (flags.playerStations) parts.push(`${alias}.is_player_structure = 0`);
  if (flags.npcStations) parts.push(`${alias}.is_player_structure = 1`);
  if (flags.highsec) parts.push(`(${alias}.security_status IS NULL OR ${alias}.security_status < 0.45)`);
  if (flags.lowsec) parts.push(`(${alias}.security_status IS NULL OR ${alias}.security_status <= 0.0 OR ${alias}.security_status >= 0.45)`);
  if (flags.nullsec) parts.push(`(${alias}.security_status IS NULL OR ${alias}.security_status > 0.0)`);
  return parts.length > 0 ? ` AND ${parts.join(' AND ')}` : '';
}

function loadRegionOrdersForScanner(
  regionId: number,
  excludeFlags: ExcludeFlags,
  groupTypeIds: Set<number> | null,
  onlySells = false,
): { rows: RawRegionOrderRow[]; source: 'bulk' | 'snapshot'; scannedAt: string | null } {
  const db = getDb();
  const scanMeta = db
    .prepare(`SELECT scanned_at FROM scanner_region_scans WHERE region_id = ?`)
    .get(regionId) as { scanned_at: string } | undefined;

  const exclSql = buildExcludeSql('o', excludeFlags, onlySells);

  if (scanMeta) {
    let rows: RawRegionOrderRow[];
    if (groupTypeIds && groupTypeIds.size > 0) {
      const ids = Array.from(groupTypeIds);
      rows = [];
      for (let i = 0; i < ids.length; i += 400) {
        const chunk = ids.slice(i, i + 400);
        const part = db
          .prepare(`
            SELECT o.region_id, o.type_id, o.is_buy, o.price, o.volume_remain,
                   o.location_id, o.system_id, o.security_status, o.is_player_structure
            FROM scanner_region_orders o
            WHERE o.region_id = ? AND o.type_id IN (${chunk.map(() => '?').join(',')})${exclSql}
          `)
          .all(regionId, ...chunk) as RawRegionOrderRow[];
        rows.push(...part);
      }
    } else if (groupTypeIds && groupTypeIds.size === 0) {
      rows = [];
    } else {
      rows = db
        .prepare(`
          SELECT o.region_id, o.type_id, o.is_buy, o.price, o.volume_remain,
                 o.location_id, o.system_id, o.security_status, o.is_player_structure
          FROM scanner_region_orders o
          WHERE o.region_id = ?${exclSql}
        `)
        .all(regionId) as RawRegionOrderRow[];
    }
    return { rows, source: 'bulk', scannedAt: scanMeta.scanned_at };
  }

  // Seamless fallback to latest per-item order_snapshots when no bulk scan exists yet
  const rows = db
    .prepare(`
      WITH latest AS (
        SELECT type_id, MAX(fetched_at) AS max_at
        FROM order_snapshots
        WHERE region_id = ?
        GROUP BY type_id
      )
      SELECT o.region_id, o.type_id, o.is_buy, o.price, o.volume_remain,
             o.location_id, o.system_id, o.security_status, o.is_player_structure
      FROM order_snapshots o
      JOIN latest l ON l.type_id = o.type_id AND l.max_at = o.fetched_at
      WHERE o.region_id = ?${exclSql}
    `)
    .all(regionId, regionId) as RawRegionOrderRow[];

  const filtered = groupTypeIds ? rows.filter((r) => groupTypeIds.has(r.type_id)) : rows;
  return { rows: filtered, source: 'snapshot', scannedAt: null };
}

function getGroupTypeIdSet(groupId: number | null | undefined): Set<number> | null {
  if (groupId == null) return null;
  const gids = getDescendantGroupIds(groupId);
  if (gids.length === 0) return new Set<number>();
  const db = getDb();
  const rows = db
    .prepare(`SELECT type_id FROM item_types WHERE market_group_id IN (${gids.map(() => '?').join(',')})`)
    .all(...gids) as Array<{ type_id: number }>;
  return new Set(rows.map((r) => r.type_id));
}

function getItemMetaMap(
  typeIds: number[],
): Map<number, { name: string; groupName?: string; unitVolumeM3: number | null }> {
  const map = new Map<number, { name: string; groupName?: string; unitVolumeM3: number | null }>();
  const unique = Array.from(new Set(typeIds));
  if (unique.length === 0) return map;
  const db = getDb();
  for (let i = 0; i < unique.length; i += 400) {
    const chunk = unique.slice(i, i + 400);
    const rows = db
      .prepare(`
        SELECT t.type_id, t.name, t.volume, t.packaged_volume, g.name AS group_name
        FROM item_types t
        LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
        WHERE t.type_id IN (${chunk.map(() => '?').join(',')})
      `)
      .all(...chunk) as Array<{
      type_id: number;
      name: string;
      volume: number | null;
      packaged_volume: number | null;
      group_name: string | null;
    }>;
    for (const r of rows) {
      const pkg = r.packaged_volume != null && Number(r.packaged_volume) > 0 ? Number(r.packaged_volume) : null;
      const vol = r.volume != null && Number(r.volume) > 0 ? Number(r.volume) : null;
      map.set(r.type_id, {
        name: r.name,
        groupName: r.group_name ?? undefined,
        unitVolumeM3: pkg ?? vol,
      });
    }
  }
  return map;
}

function getRegionNameMap(): Map<number, string> {
  const map = new Map<number, string>();
  for (const r of getRegions()) {
    map.set(r.regionId, r.hubName ? `${r.name} (${r.hubName})` : r.name);
  }
  return map;
}

/**
 * Loads rolling calendar-day volume and median statistics for a region using the
 * composite (region_id, date) index.
 */
function loadRollingHistoryStats(
  regionId: number,
  days: ScannerDays,
  typeIdsFilter?: Set<number> | null,
): Map<number, RollingHistoryStat> {
  const db = getDb();
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - Math.max(days, 14));
  const cutoffAllStr = cutoff.toISOString().slice(0, 10);

  const windowCutoff = new Date();
  windowCutoff.setUTCDate(windowCutoff.getUTCDate() - days);
  const windowCutoffStr = windowCutoff.toISOString().slice(0, 10);

  const rows = db
    .prepare(`
      SELECT type_id, date, average, volume
      FROM price_history
      WHERE region_id = ? AND date >= ?
    `)
    .all(regionId, cutoffAllStr) as Array<{
    type_id: number;
    date: string;
    average: number;
    volume: number;
  }>;

  const grouped = new Map<
    number,
    {
      volSum: number;
      iskSum: number;
      activeDays: number;
      medianPrices: number[];
    }
  >();

  for (const r of rows) {
    if (typeIdsFilter && !typeIdsFilter.has(r.type_id)) continue;
    let entry = grouped.get(r.type_id);
    if (!entry) {
      entry = { volSum: 0, iskSum: 0, activeDays: 0, medianPrices: [] };
      grouped.set(r.type_id, entry);
    }
    if (r.average > 0) entry.medianPrices.push(r.average);
    if (r.date >= windowCutoffStr) {
      entry.volSum += r.volume;
      entry.iskSum += r.volume * r.average;
      if (r.volume > 0) entry.activeDays += 1;
    }
  }

  const out = new Map<number, RollingHistoryStat>();
  for (const [tid, g] of grouped.entries()) {
    const dailyVolume = g.volSum / days;
    const dailyIskVolume = g.iskSum / days;
    const avgPrice = g.volSum > 0 ? g.iskSum / g.volSum : 0;
    out.set(tid, {
      dailyVolume,
      dailyIskVolume,
      avgPrice,
      medianPrice: calcMedian(g.medianPrices),
      activeDays: g.activeDays,
    });
  }

  return out;
}

export function runLiquidityScanQuery(params: {
  regionId: number;
  groupId?: number | null;
  days: ScannerDays;
  band: ScannerBandKey;
  fees: ScannerFeeConfig;
  excludeFlags: ExcludeFlags;
  minDailyIsk?: number;
  minNetMarginPct?: number;
  maxTurnoverDays?: number | null;
  minDailyVolume?: number;
  limit?: number;
}): {
  results: LiquidityScanResult[];
  meta: {
    source: 'bulk' | 'snapshot';
    scannedAt: string | null;
    itemsWithOrders: number;
    itemsWithHistory: number;
  };
} {
  const groupSet = getGroupTypeIdSet(params.groupId);
  const { rows, source, scannedAt } = loadRegionOrdersForScanner(params.regionId, params.excludeFlags, groupSet);
  const histMap = loadRollingHistoryStats(params.regionId, params.days, groupSet);

  const byType = new Map<number, { sells: Array<{ price: number; volumeRemain: number }>; buys: Array<{ price: number; volumeRemain: number }> }>();
  for (const r of rows) {
    let bucket = byType.get(r.type_id);
    if (!bucket) {
      bucket = { sells: [], buys: [] };
      byType.set(r.type_id, bucket);
    }
    const entry = { price: r.price, volumeRemain: r.volume_remain };
    if (r.is_buy === 0) bucket.sells.push(entry);
    else bucket.buys.push(entry);
  }

  const bandPct = getBandPct(params.band);
  const regionName = getRegionNameMap().get(params.regionId) ?? `Region #${params.regionId}`;
  const minDailyIsk = params.minDailyIsk ?? 0;
  const minNetMarginPct = params.minNetMarginPct ?? -100;
  const maxTurnoverDays = params.maxTurnoverDays ?? null;
  const minDailyVolume = params.minDailyVolume ?? 0;

  const rawResults: Array<Omit<LiquidityScanResult, 'itemName' | 'groupName'>> = [];

  for (const [typeId, book] of byType.entries()) {
    const hist = histMap.get(typeId);
    if (!hist || hist.dailyVolume <= 0) continue;
    if (hist.dailyVolume < minDailyVolume) continue;
    if (hist.dailyIskVolume < minDailyIsk) continue;

    let sellMin: number | null = null;
    for (const s of book.sells) {
      if (sellMin == null || s.price < sellMin) sellMin = s.price;
    }
    let buyMax: number | null = null;
    for (const b of book.buys) {
      if (buyMax == null || b.price > buyMax) buyMax = b.price;
    }

    const sellDepth = computeBandDepth(book.sells, sellMin, 'sell', bandPct);
    const buyDepth = computeBandDepth(book.buys, buyMax, 'buy', bandPct);

    const sellLiq = computeLiquidityMetrics(hist.dailyVolume, sellDepth.volume);
    const buyLiq = computeLiquidityMetrics(hist.dailyVolume, buyDepth.volume);
    const sellTurnoverDays = sellLiq.turnoverDays ?? 0;
    const buyTurnoverDays = buyLiq.turnoverDays ?? 0;

    if (maxTurnoverDays != null && sellTurnoverDays > maxTurnoverDays) continue;

    const { grossSpreadPct, netProfitPerUnit, netMarginPct } = computeSpreadAndNetMargin(
      sellMin,
      buyMax,
      params.fees,
    );

    if (netMarginPct != null && netMarginPct < minNetMarginPct) continue;
    if (netMarginPct == null && minNetMarginPct > 0) continue;

    rawResults.push({
      typeId,
      regionId: params.regionId,
      regionName,
      sellMin,
      buyMax,
      grossSpreadPct,
      netMarginPct,
      netProfitPerUnit,
      dailyVolume: hist.dailyVolume,
      dailyIskVolume: hist.dailyIskVolume,
      avgPrice: hist.avgPrice,
      activeDays: hist.activeDays,
      bandSellVolume: sellDepth.volume,
      bandBuyVolume: buyDepth.volume,
      bandSellOrders: sellDepth.orderCount,
      bandBuyOrders: buyDepth.orderCount,
      sellLiquidity: sellLiq.liquidity,
      buyLiquidity: buyLiq.liquidity,
      sellTurnoverDays,
      buyTurnoverDays,
      source,
      scannedAt,
    });
  }

  rawResults.sort((a, b) => b.dailyIskVolume - a.dailyIskVolume);
  const sliced = rawResults.slice(0, Math.min(params.limit ?? 150, 300));
  const itemMeta = getItemMetaMap(sliced.map((r) => r.typeId));

  return {
    results: sliced.map((r) => ({
      ...r,
      itemName: itemMeta.get(r.typeId)?.name ?? `Type #${r.typeId}`,
      groupName: itemMeta.get(r.typeId)?.groupName,
    })),
    meta: {
      source,
      scannedAt,
      itemsWithOrders: byType.size,
      itemsWithHistory: histMap.size,
    },
  };
}

export function runShortageScanQuery(params: {
  regionId: number;
  refRegionId?: number | null;
  groupId?: number | null;
  days: ScannerDays;
  band: ScannerBandKey;
  fees: ScannerFeeConfig;
  excludeFlags: ExcludeFlags;
  maxTurnoverDays: number;
  includeStockouts: boolean;
  minDailyVolume: number;
  minDailyIsk?: number;
  minPricePremiumPct?: number;
  limit?: number;
}): {
  results: ShortageScanResult[];
  meta: {
    source: 'bulk' | 'snapshot';
    scannedAt: string | null;
    itemsWithHistory: number;
    hasRefScan: boolean;
  };
} {
  const groupSet = getGroupTypeIdSet(params.groupId);
  const { rows, source, scannedAt } = loadRegionOrdersForScanner(params.regionId, params.excludeFlags, groupSet);
  const histMap = loadRollingHistoryStats(params.regionId, params.days, groupSet);

  const byType = new Map<number, { sells: Array<{ price: number; volumeRemain: number }>; buys: Array<{ price: number; volumeRemain: number }> }>();
  for (const r of rows) {
    let bucket = byType.get(r.type_id);
    if (!bucket) {
      bucket = { sells: [], buys: [] };
      byType.set(r.type_id, bucket);
    }
    const entry = { price: r.price, volumeRemain: r.volume_remain };
    if (r.is_buy === 0) bucket.sells.push(entry);
    else bucket.buys.push(entry);
  }

  // Reference hub (e.g. Jita) minimum sell prices for import margin calculation (onlySells=true halves SQL read)
  const refSellMap = new Map<number, number>();
  let hasRefScan = false;
  if (params.refRegionId && params.refRegionId !== params.regionId) {
    const refData = loadRegionOrdersForScanner(params.refRegionId, params.excludeFlags, groupSet, true);
    hasRefScan = refData.rows.length > 0;
    for (const r of refData.rows) {
      const cur = refSellMap.get(r.type_id);
      if (cur == null || r.price < cur) refSellMap.set(r.type_id, r.price);
    }
  }

  const bandPct = getBandPct(params.band);
  const salesTax = clampFeeRate(params.fees.salesTaxPct);
  const brokerFee = clampFeeRate(params.fees.brokerFeePct);
  const regionMap = getRegionNameMap();
  const regionName = regionMap.get(params.regionId) ?? `Region #${params.regionId}`;
  const refRegionName = params.refRegionId ? (regionMap.get(params.refRegionId) ?? `Region #${params.refRegionId}`) : null;
  const minDailyIsk = params.minDailyIsk ?? 0;
  const minPricePremiumPct = params.minPricePremiumPct ?? 0;

  const rawResults: Array<Omit<ShortageScanResult, 'itemName' | 'groupName'>> = [];

  for (const [typeId, hist] of histMap.entries()) {
    if (hist.dailyVolume < params.minDailyVolume) continue;
    if (hist.dailyIskVolume < minDailyIsk) continue;

    const book = byType.get(typeId);
    const sells = book?.sells ?? [];
    const buys = book?.buys ?? [];

    let sellMin: number | null = null;
    let totalSellVolume = 0;
    for (const s of sells) {
      totalSellVolume += s.volumeRemain;
      if (sellMin == null || s.price < sellMin) sellMin = s.price;
    }

    let buyMax: number | null = null;
    for (const b of buys) {
      if (buyMax == null || b.price > buyMax) buyMax = b.price;
    }

    const sellDepth = computeBandDepth(sells, sellMin, 'sell', bandPct);
    const stockout = sells.length === 0 || totalSellVolume === 0;
    const sellTurnoverDays = hist.dailyVolume > 0 ? sellDepth.volume / hist.dailyVolume : null;
    const pricePremiumPct =
      sellMin != null && hist.medianPrice != null && hist.medianPrice > 0
        ? ((sellMin - hist.medianPrice) / hist.medianPrice) * 100
        : null;

    let shortageReason: ShortageScanResult['shortageReason'] | null = null;
    if (stockout && params.includeStockouts) {
      shortageReason = 'stockout';
    } else if (!stockout && sellTurnoverDays != null && sellTurnoverDays <= params.maxTurnoverDays) {
      shortageReason = 'low_supply';
    } else if (!stockout && pricePremiumPct != null && pricePremiumPct >= Math.max(15, minPricePremiumPct)) {
      shortageReason = 'price_spike';
    }

    if (!shortageReason) continue;
    if (minPricePremiumPct > 0 && !stockout && (pricePremiumPct == null || pricePremiumPct < minPricePremiumPct)) {
      continue;
    }

    const refSellMin = refSellMap.get(typeId) ?? null;
    const targetSellBasis = sellMin ?? hist.medianPrice ?? hist.avgPrice;
    let importNetProfitPerUnit: number | null = null;
    let importNetMarginPct: number | null = null;
    if (refSellMin != null && refSellMin > 0 && targetSellBasis > 0) {
      importNetProfitPerUnit = targetSellBasis * (1 - salesTax - brokerFee) - refSellMin;
      importNetMarginPct = (importNetProfitPerUnit / refSellMin) * 100;
    }

    rawResults.push({
      typeId,
      regionId: params.regionId,
      regionName,
      sellMin,
      buyMax,
      medianPrice: hist.medianPrice,
      pricePremiumPct,
      dailyVolume: hist.dailyVolume,
      dailyIskVolume: hist.dailyIskVolume,
      bandSellVolume: sellDepth.volume,
      totalSellVolume,
      sellOrderCount: sells.length,
      sellTurnoverDays,
      stockout,
      refRegionId: params.refRegionId ?? null,
      refRegionName,
      refSellMin,
      importNetMarginPct,
      importNetProfitPerUnit,
      shortageReason,
      source,
    });
  }

  rawResults.sort((a, b) => {
    if (a.stockout !== b.stockout) return a.stockout ? -1 : 1;
    return b.dailyIskVolume - a.dailyIskVolume;
  });

  const sliced = rawResults.slice(0, Math.min(params.limit ?? 150, 300));
  const itemMeta = getItemMetaMap(sliced.map((r) => r.typeId));

  return {
    results: sliced.map((r) => ({
      ...r,
      itemName: itemMeta.get(r.typeId)?.name ?? `Type #${r.typeId}`,
      groupName: itemMeta.get(r.typeId)?.groupName,
    })),
    meta: {
      source,
      scannedAt,
      itemsWithHistory: histMap.size,
      hasRefScan,
    },
  };
}

export function runArbitrageScanQuery(params: {
  mode: 'instant' | 'listing';
  scope: 'all_scanned' | 'region_pair' | 'intra_region';
  buyRegionId?: number | null;
  sellRegionId?: number | null;
  groupId?: number | null;
  fees: ScannerFeeConfig;
  excludeFlags: ExcludeFlags;
  routeFlag: RouteFlag;
  maxJumps?: number | null;
  minNetProfitIsk?: number;
  minNetMarginPct?: number;
  limit?: number;
}): {
  results: ArbitrageScanResult[];
  uncachedRoutePairs: Array<{ origin: number; dest: number }>;
  uncachedStationIds: number[];
  uncachedTypeIds: number[];
  scannedRegionIds: number[];
} {
  const db = getDb();
  const groupSet = getGroupTypeIdSet(params.groupId);
  const salesTax = clampFeeRate(params.fees.salesTaxPct);
  const brokerFee = clampFeeRate(params.fees.brokerFeePct);
  const minNetProfitIsk = params.minNetProfitIsk ?? 100_000;
  const minNetMarginPct = params.minNetMarginPct ?? 3;
  const revenueFactor = params.mode === 'instant' ? 1 - salesTax : 1 - salesTax - brokerFee;
  if (revenueFactor <= 0) {
    return {
      results: [],
      uncachedRoutePairs: [],
      uncachedStationIds: [],
      uncachedTypeIds: [],
      scannedRegionIds: [],
    };
  }

  const scannedRows = db
    .prepare(`SELECT region_id FROM scanner_region_scans ORDER BY scanned_at DESC`)
    .all() as Array<{ region_id: number }>;
  const bulkRegionIds = scannedRows.map((r) => r.region_id);

  let buyRegionIds: number[] = [];
  let sellRegionIds: number[] = [];

  if (params.scope === 'intra_region') {
    const rid = params.buyRegionId ?? bulkRegionIds[0] ?? 10000002;
    buyRegionIds = [rid];
    sellRegionIds = [rid];
  } else if (params.scope === 'region_pair') {
    const bid = params.buyRegionId ?? 10000002;
    const sid = params.sellRegionId ?? 10000043;
    buyRegionIds = [bid];
    sellRegionIds = [sid];
  } else if (bulkRegionIds.length > 0) {
    buyRegionIds = bulkRegionIds;
    sellRegionIds = bulkRegionIds;
  } else {
    const snapRegions = db
      .prepare(`SELECT DISTINCT region_id FROM order_snapshots`)
      .all() as Array<{ region_id: number }>;
    const ids = snapRegions.map((r) => r.region_id);
    buyRegionIds = ids;
    sellRegionIds = ids;
  }

  const allNeededRegions = Array.from(new Set([...buyRegionIds, ...sellRegionIds]));
  if (allNeededRegions.length === 0) {
    return {
      results: [],
      uncachedRoutePairs: [],
      uncachedStationIds: [],
      uncachedTypeIds: [],
      scannedRegionIds: [],
    };
  }

  // Listing mode only compares Sell -> Sell; filter buy orders directly in SQL to cut memory/CPU in half
  const onlySells = params.mode === 'listing';
  const regionOrdersMap = new Map<number, RawRegionOrderRow[]>();
  for (const rid of allNeededRegions) {
    const loaded = loadRegionOrdersForScanner(rid, params.excludeFlags, groupSet, onlySells);
    regionOrdersMap.set(rid, loaded.rows);
  }

  interface StationOrders {
    regionId: number;
    locationId: number;
    systemId: number;
    securityStatus: number | null;
    isPlayerStructure: boolean;
    sells: Array<{ price: number; vol: number }>;
    buys: Array<{ price: number; vol: number }>;
    bestSell: number | null;
    bestBuy: number | null;
  }

  const byType = new Map<number, Map<string, StationOrders>>();
  const buyRegionSet = new Set(buyRegionIds);
  const sellRegionSet = new Set(sellRegionIds);

  for (const [rid, orders] of regionOrdersMap.entries()) {
    const isBuySideRegion = buyRegionSet.has(rid);
    const isSellSideRegion = sellRegionSet.has(rid);
    for (const o of orders) {
      if (params.mode === 'instant') {
        if (o.is_buy === 0 && !isBuySideRegion) continue;
        if (o.is_buy === 1 && !isSellSideRegion) continue;
      }

      let stMap = byType.get(o.type_id);
      if (!stMap) {
        stMap = new Map();
        byType.set(o.type_id, stMap);
      }
      const key = `${rid}:${o.location_id}`;
      let st = stMap.get(key);
      if (!st) {
        st = {
          regionId: rid,
          locationId: o.location_id,
          systemId: o.system_id,
          securityStatus: o.security_status,
          isPlayerStructure: o.is_player_structure === 1,
          sells: [],
          buys: [],
          bestSell: null,
          bestBuy: null,
        };
        stMap.set(key, st);
      }
      if (o.is_buy === 0) {
        st.sells.push({ price: o.price, vol: o.volume_remain });
        if (st.bestSell == null || o.price < st.bestSell) st.bestSell = o.price;
      } else {
        st.buys.push({ price: o.price, vol: o.volume_remain });
        if (st.bestBuy == null || o.price > st.bestBuy) st.bestBuy = o.price;
      }
    }
  }

  const minRatio = 1 + minNetMarginPct / 100;
  interface RawArb {
    typeId: number;
    origin: StationOrders;
    dest: StationOrders;
    buyPrice: number;
    sellPrice: number;
    buyAvailableQty: number;
    sellDemandQty: number;
    tradableQty: number;
    grossMarginPct: number;
    netMarginPct: number;
    netProfitPerUnit: number;
    totalNetProfit: number;
    totalCapital: number;
  }

  const candidates: RawArb[] = [];

  for (const [typeId, stMap] of byType.entries()) {
    const stations = Array.from(stMap.values());
    if (stations.length < 2 && params.mode === 'listing') continue;

    const origins = stations.filter((s) => buyRegionSet.has(s.regionId) && s.bestSell != null);
    if (origins.length === 0) continue;

    const dests =
      params.mode === 'instant'
        ? stations.filter((s) => sellRegionSet.has(s.regionId) && s.bestBuy != null)
        : stations.filter((s) => sellRegionSet.has(s.regionId) && s.bestSell != null);
    if (dests.length === 0) continue;

    let minOriginSell = Infinity;
    for (const o of origins) {
      if (o.bestSell! < minOriginSell) minOriginSell = o.bestSell!;
    }
    let maxDestPrice = 0;
    for (const d of dests) {
      const p = params.mode === 'instant' ? d.bestBuy! : d.bestSell!;
      if (p > maxDestPrice) maxDestPrice = p;
    }
    if (maxDestPrice * revenueFactor < minOriginSell * minRatio) continue;

    const topOrigins = origins.sort((a, b) => a.bestSell! - b.bestSell!).slice(0, 4);
    const topDests = dests
      .sort((a, b) =>
        params.mode === 'instant' ? b.bestBuy! - a.bestBuy! : b.bestSell! - a.bestSell!,
      )
      .slice(0, 4);

    for (const origin of topOrigins) {
      for (const dest of topDests) {
        if (params.mode === 'listing' && origin.locationId === dest.locationId && origin.regionId === dest.regionId) {
          continue;
        }
        if (params.mode === 'listing' && params.scope === 'intra_region' && origin.locationId === dest.locationId) {
          continue;
        }

        const topBuyPrice = origin.bestSell!;
        const topSellPrice = params.mode === 'instant' ? dest.bestBuy! : dest.bestSell!;
        if (topSellPrice * revenueFactor < topBuyPrice * minRatio) continue;

        if (params.mode === 'instant') {
          const matched = matchInstantArbitrageBook(origin.sells, dest.buys, revenueFactor);
          if (!matched) continue;
          if (matched.totalNetProfit < minNetProfitIsk || matched.netMarginPct < minNetMarginPct) continue;

          const buyAvailableQty = origin.sells
            .filter((x) => x.price <= topBuyPrice * 1.05)
            .reduce((acc, x) => acc + x.vol, 0);
          const sellDemandQty = dest.buys
            .filter((x) => x.price >= topSellPrice * 0.95)
            .reduce((acc, x) => acc + x.vol, 0);

          candidates.push({
            typeId,
            origin,
            dest,
            buyPrice: matched.avgBuyPrice,
            sellPrice: matched.avgGrossSellPrice,
            buyAvailableQty,
            sellDemandQty,
            tradableQty: matched.matchedQty,
            grossMarginPct: matched.grossMarginPct,
            netMarginPct: matched.netMarginPct,
            netProfitPerUnit: matched.netProfitPerUnit,
            totalNetProfit: matched.totalNetProfit,
            totalCapital: matched.totalBuyCost,
          });
        } else {
          const targetSell = dest.bestSell!;
          const listed = evaluateListingArbitrage(origin.sells, targetSell, revenueFactor, minRatio);
          if (!listed) continue;
          if (listed.totalNetProfit < minNetProfitIsk || listed.netMarginPct < minNetMarginPct) continue;

          const destSellVol = dest.sells
            .filter((x) => x.price <= targetSell * 1.05)
            .reduce((acc, x) => acc + x.vol, 0);

          candidates.push({
            typeId,
            origin,
            dest,
            buyPrice: listed.avgBuyPrice,
            sellPrice: targetSell,
            buyAvailableQty: listed.availQty,
            sellDemandQty: destSellVol,
            tradableQty: listed.availQty,
            grossMarginPct: listed.grossMarginPct,
            netMarginPct: listed.netMarginPct,
            netProfitPerUnit: listed.netProfitPerUnit,
            totalNetProfit: listed.totalNetProfit,
            totalCapital: listed.totalBuyCost,
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.totalNetProfit - a.totalNetProfit);

  // Cap to top 2 routes per item to prevent spam while preserving distinct station choices
  const perItemCount = new Map<number, number>();
  const deduped: RawArb[] = [];
  for (const c of candidates) {
    const cnt = perItemCount.get(c.typeId) ?? 0;
    if (cnt >= 2) continue;
    perItemCount.set(c.typeId, cnt + 1);
    deduped.push(c);
    if (deduped.length >= 400) break;
  }

  const routePairs = deduped.map((c) => ({ origin: c.origin.systemId, dest: c.dest.systemId }));
  const jumpsMap = getCachedRouteJumpsMap(routePairs, params.routeFlag);

  const uncachedPairSet = new Set<string>();
  const uncachedRoutePairs: Array<{ origin: number; dest: number }> = [];
  for (const c of deduped) {
    if (c.origin.systemId === c.dest.systemId) continue;
    const key = `${c.origin.systemId}:${c.dest.systemId}`;
    if (!jumpsMap.has(key) && !uncachedPairSet.has(key)) {
      uncachedPairSet.add(key);
      uncachedRoutePairs.push({ origin: c.origin.systemId, dest: c.dest.systemId });
    }
  }

  const filtered = deduped.filter((c) => {
    if (params.maxJumps == null) return true;
    const j = c.origin.systemId === c.dest.systemId ? 0 : (jumpsMap.get(`${c.origin.systemId}:${c.dest.systemId}`) ?? null);
    if (j == null) return true;
    return j <= params.maxJumps;
  });

  const limit = Math.min(params.limit ?? 150, 300);
  const finalList = filtered.slice(0, limit);

  const stationIds: number[] = [];
  const typeIds: number[] = [];
  for (const c of finalList) {
    stationIds.push(c.origin.locationId, c.dest.locationId);
    typeIds.push(c.typeId);
  }
  const stationMap = getCachedStationNames(stationIds);
  const itemMeta = getItemMetaMap(typeIds);
  const regionMap = getRegionNameMap();

  const uncachedStationIds = Array.from(
    new Set(
      stationIds.filter((id) => id > 0 && id < 1_000_000_000_000 && !stationMap.has(id)),
    ),
  );
  const uncachedTypeIds = Array.from(new Set(typeIds.filter((id) => !itemMeta.has(id))));

  const destHistCache = new Map<number, Map<number, RollingHistoryStat>>();
  for (const rid of Array.from(new Set(finalList.map((c) => c.dest.regionId)))) {
    destHistCache.set(rid, loadRollingHistoryStats(rid, 7, new Set(typeIds)));
  }

  const results: ArbitrageScanResult[] = finalList.map((c) => {
    const jumps =
      c.origin.systemId === c.dest.systemId
        ? 0
        : (jumpsMap.get(`${c.origin.systemId}:${c.dest.systemId}`) ?? null);
    const originStationName =
      stationMap.get(c.origin.locationId) ??
      (c.origin.isPlayerStructure
        ? `Player Structure #${c.origin.locationId}`
        : `Station #${c.origin.locationId}`);
    const destStationName =
      stationMap.get(c.dest.locationId) ??
      (c.dest.isPlayerStructure
        ? `Player Structure #${c.dest.locationId}`
        : `Station #${c.dest.locationId}`);

    const destDaily = destHistCache.get(c.dest.regionId)?.get(c.typeId)?.dailyVolume ?? null;
    const meta = itemMeta.get(c.typeId);
    const unitVolumeM3 = meta?.unitVolumeM3 ?? null;
    const totalVolumeM3 =
      unitVolumeM3 != null && unitVolumeM3 > 0 ? unitVolumeM3 * c.tradableQty : null;
    const iskPerM3 =
      totalVolumeM3 != null && totalVolumeM3 > 0 ? c.totalNetProfit / totalVolumeM3 : null;

    return {
      id: `${c.typeId}:${c.origin.regionId}:${c.origin.locationId}->${c.dest.regionId}:${c.dest.locationId}`,
      typeId: c.typeId,
      itemName: meta?.name ?? `Type #${c.typeId}`,
      groupName: meta?.groupName,
      mode: params.mode,
      buyRegionId: c.origin.regionId,
      buyRegionName: regionMap.get(c.origin.regionId) ?? `Region #${c.origin.regionId}`,
      buyLocationId: c.origin.locationId,
      buyStationName: originStationName,
      buySystemId: c.origin.systemId,
      buySecurity: c.origin.securityStatus,
      buyPrice: c.buyPrice,
      buyAvailableQty: c.buyAvailableQty,
      sellRegionId: c.dest.regionId,
      sellRegionName: regionMap.get(c.dest.regionId) ?? `Region #${c.dest.regionId}`,
      sellLocationId: c.dest.locationId,
      sellStationName: destStationName,
      sellSystemId: c.dest.systemId,
      sellSecurity: c.dest.securityStatus,
      sellPrice: c.sellPrice,
      sellDemandQty: c.sellDemandQty,
      tradableQty: c.tradableQty,
      grossMarginPct: c.grossMarginPct,
      netMarginPct: c.netMarginPct,
      netProfitPerUnit: c.netProfitPerUnit,
      totalNetProfit: c.totalNetProfit,
      totalCapital: c.totalCapital,
      jumps,
      routeFlag: params.routeFlag,
      sameRegion: c.origin.regionId === c.dest.regionId,
      dailyVolumeDest: destDaily,
      unitVolumeM3,
      totalVolumeM3,
      iskPerM3,
    };
  });

  return {
    results,
    uncachedRoutePairs,
    uncachedStationIds,
    uncachedTypeIds,
    scannedRegionIds: allNeededRegions,
  };
}
