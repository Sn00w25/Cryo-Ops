import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  AppSettings,
  ArbitrageScanResult,
  ExcludeFlags,
  FleetSession,
  LiquidityScanResult,
  LootEntry,
  MarketGroup,
  MarketItem,
  PriceHistoryPoint,
  RegionInfo,
  RegionPriceQuote,
  RouteFlag,
  ScannerBandKey,
  ScannerDays,
  ScannerFeeConfig,
  ScannerRegionScanInfo,
  SessionItemPrice,
  ShortageScanResult,
  SourceFile,
} from '../shared/types.ts';
import { MARKET_ORDERS_TTL_MS } from '../shared/types.ts';

export const ROOT_DIR = process.env.CRYO_OPS_HOME
  ? path.resolve(process.env.CRYO_OPS_HOME)
  : process.cwd();
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const DB_PATH = path.join(DATA_DIR, 'eve-dashboard.sqlite');
export const IMPORTED_LOGS_DIR = path.join(ROOT_DIR, 'imported-logs');
export const DEFAULT_WATCH_DIR = path.join(ROOT_DIR, 'watch-inbox');
export const SAMPLE_LOGS_DIR = path.join(ROOT_DIR, 'sample-logs');

function detectDefaultWatchDir(): string {
  const userProfile = process.env.USERPROFILE;
  if (userProfile) {
    const eveFleetLogs = path.join(userProfile, 'Documents', 'EVE', 'logs', 'Fleetlogs');
    if (fs.existsSync(eveFleetLogs)) {
      return eveFleetLogs;
    }
  }
  return DEFAULT_WATCH_DIR;
}

export const KNOWN_REGIONS: RegionInfo[] = [
  { regionId: 10000002, name: 'The Forge', hubName: 'Jita', isHub: true },
  { regionId: 10000043, name: 'Domain', hubName: 'Amarr', isHub: true },
  { regionId: 10000032, name: 'Sinq Laison', hubName: 'Dodixie', isHub: true },
  { regionId: 10000030, name: 'Heimatar', hubName: 'Rens', isHub: true },
  { regionId: 10000042, name: 'Metropolis', hubName: 'Hek', isHub: true },
  { regionId: 10000001, name: 'Derelik' },
  { regionId: 10000016, name: 'Lonetrek' },
  { regionId: 10000033, name: 'The Citadel' },
  { regionId: 10000060, name: 'Delve' },
  { regionId: 10000064, name: 'Essence' },
  { regionId: 10000068, name: 'Verge Vendor' },
  { regionId: 10000065, name: 'Kor-Azor' },
  { regionId: 10000052, name: 'Kador' },
  { regionId: 10000020, name: 'Tash-Murkon' },
  { regionId: 10000037, name: 'Everyshore' },
  { regionId: 10000048, name: 'Placid' },
  { regionId: 10000044, name: 'Solitude' },
  { regionId: 10000069, name: 'Black Rise' },
  { regionId: 10000014, name: 'Catch' },
  { regionId: 10000003, name: 'Vale of the Silent' },
  { regionId: 10000023, name: 'Pure Blind' },
  { regionId: 10000058, name: 'Fountain' },
  { regionId: 10000007, name: 'Cache' },
  { regionId: 10000015, name: 'Venal' },
  { regionId: 10000031, name: 'Impass' },
  { regionId: 10000054, name: 'Aridia' },
  { regionId: 10000049, name: 'Khanid' },
  { regionId: 10000038, name: 'The Bleak Lands' },
  { regionId: 10000036, name: 'Devoid' },
  { regionId: 10000028, name: 'Molden Heath' },
];

export const DEFAULT_EXCLUDE_FLAGS: ExcludeFlags = {
  nullsec: false,
  lowsec: false,
  highsec: false,
  npcStations: false,
  playerStations: false,
};

let dbInstance: DatabaseSync | null = null;

export function ensureDirectories(): void {
  for (const dir of [DATA_DIR, IMPORTED_LOGS_DIR, DEFAULT_WATCH_DIR, SAMPLE_LOGS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function openDatabaseWithRecovery(): DatabaseSync {
  const tryOpen = () => {
    const db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec('PRAGMA foreign_keys = ON;');
    db.prepare('SELECT 1 FROM sqlite_master LIMIT 1').all();
    return db;
  };

  try {
    return tryOpen();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/malformed|not a database|corrupt/i.test(msg)) {
      throw err;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    for (const suffix of ['', '-wal', '-shm']) {
      const src = `${DB_PATH}${suffix}`;
      if (fs.existsSync(src)) {
        try {
          fs.renameSync(src, path.join(DATA_DIR, `eve-dashboard.corrupt-${stamp}.sqlite${suffix}`));
        } catch {
          try {
            fs.unlinkSync(src);
          } catch {
            // ignore
          }
        }
      }
    }
    return tryOpen();
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  ensureDirectories();
  const db = openDatabaseWithRecovery();

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fleet_sessions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      started_at TEXT NOT NULL,
      payout_rate REAL NOT NULL DEFAULT 90,
      price_region_id INTEGER NOT NULL DEFAULT 10000002,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT NOT NULL DEFAULT '',
      compressed_items TEXT NOT NULL DEFAULT '[]',
      auto_compress INTEGER NOT NULL DEFAULT 0,
      frozen_at TEXT,
      frozen_prices TEXT,
      frozen_compressed_prices TEXT
    );

    CREATE TABLE IF NOT EXISTS source_files (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      original_name TEXT NOT NULL,
      stored_path TEXT NOT NULL,
      imported_at TEXT NOT NULL,
      entry_count INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (session_id) REFERENCES fleet_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS loot_entries (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      character_name TEXT NOT NULL,
      character_id INTEGER,
      item_name TEXT NOT NULL,
      type_id INTEGER,
      item_group TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL,
      source_file TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES fleet_sessions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_loot_session ON loot_entries(session_id);

    CREATE TABLE IF NOT EXISTS characters (
      character_name TEXT PRIMARY KEY,
      character_id INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS market_groups (
      market_group_id INTEGER PRIMARY KEY,
      parent_group_id INTEGER,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      has_types INTEGER NOT NULL DEFAULT 0,
      loaded INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mg_parent ON market_groups(parent_group_id);

    CREATE TABLE IF NOT EXISTS item_types (
      type_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      market_group_id INTEGER,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_types_name ON item_types(name COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_types_group ON item_types(market_group_id);

    CREATE TABLE IF NOT EXISTS regions (
      region_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      hub_name TEXT,
      is_hub INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS solar_systems (
      system_id INTEGER PRIMARY KEY,
      security_status REAL NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stations (
      location_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS price_history (
      region_id INTEGER NOT NULL,
      type_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      average REAL NOT NULL,
      highest REAL NOT NULL,
      lowest REAL NOT NULL,
      volume REAL NOT NULL,
      order_count INTEGER NOT NULL,
      PRIMARY KEY (region_id, type_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_ph_lookup ON price_history(region_id, type_id, date DESC);

    CREATE TABLE IF NOT EXISTS order_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      region_id INTEGER NOT NULL,
      type_id INTEGER NOT NULL,
      fetched_at TEXT NOT NULL,
      is_buy INTEGER NOT NULL,
      price REAL NOT NULL,
      volume_remain INTEGER NOT NULL,
      location_id INTEGER NOT NULL,
      system_id INTEGER NOT NULL,
      security_status REAL,
      is_player_structure INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_os_lookup ON order_snapshots(region_id, type_id, fetched_at DESC);

    CREATE TABLE IF NOT EXISTS region_price_quotes (
      type_id INTEGER NOT NULL,
      region_id INTEGER NOT NULL,
      sell_min REAL,
      sell_volume REAL NOT NULL DEFAULT 0,
      sell_count INTEGER NOT NULL DEFAULT 0,
      buy_max REAL,
      buy_volume REAL NOT NULL DEFAULT 0,
      buy_count INTEGER NOT NULL DEFAULT 0,
      fetched_at TEXT NOT NULL,
      PRIMARY KEY (type_id, region_id)
    );
    CREATE INDEX IF NOT EXISTS idx_rpq_type ON region_price_quotes(type_id);

    CREATE TABLE IF NOT EXISTS sync_cache_meta (
      region_id INTEGER NOT NULL,
      type_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      PRIMARY KEY (region_id, type_id, kind)
    );

    CREATE TABLE IF NOT EXISTS scanner_region_orders (
      region_id INTEGER NOT NULL,
      type_id INTEGER NOT NULL,
      is_buy INTEGER NOT NULL,
      price REAL NOT NULL,
      volume_remain INTEGER NOT NULL,
      location_id INTEGER NOT NULL,
      system_id INTEGER NOT NULL,
      security_status REAL,
      is_player_structure INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sro_region_type ON scanner_region_orders(region_id, type_id, is_buy);
    CREATE INDEX IF NOT EXISTS idx_sro_type ON scanner_region_orders(type_id, region_id);

    CREATE TABLE IF NOT EXISTS scanner_region_scans (
      region_id INTEGER PRIMARY KEY,
      scanned_at TEXT NOT NULL,
      order_count INTEGER NOT NULL,
      item_count INTEGER NOT NULL,
      pages INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_routes (
      origin_system_id INTEGER NOT NULL,
      destination_system_id INTEGER NOT NULL,
      route_flag TEXT NOT NULL,
      jumps INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (origin_system_id, destination_system_id, route_flag)
    );
  `);

  // Safe migrations for existing DBs
  for (const sql of [
    `ALTER TABLE fleet_sessions ADD COLUMN compressed_items TEXT NOT NULL DEFAULT '[]';`,
    `ALTER TABLE fleet_sessions ADD COLUMN auto_compress INTEGER NOT NULL DEFAULT 0;`,
    `ALTER TABLE fleet_sessions ADD COLUMN frozen_at TEXT;`,
    `ALTER TABLE fleet_sessions ADD COLUMN frozen_prices TEXT;`,
    `ALTER TABLE fleet_sessions ADD COLUMN frozen_compressed_prices TEXT;`,
  ]) {
    try {
      db.exec(sql);
    } catch {
      // column already exists
    }
  }

  // Seed regions table
  const insertRegion = db.prepare(`
    INSERT OR IGNORE INTO regions (region_id, name, hub_name, is_hub)
    VALUES (?, ?, ?, ?)
  `);
  for (const r of KNOWN_REGIONS) {
    insertRegion.run(r.regionId, r.name, r.hubName ?? null, r.isHub ? 1 : 0);
  }

  // Seed major Trade Hub stations & known Trade Hub jump distances (zero ESI requests needed for hub-to-hub routes)
  const seedNow = new Date().toISOString();
  const insertStation = db.prepare(`
    INSERT OR IGNORE INTO stations (location_id, name, updated_at) VALUES (?, ?, ?)
  `);
  const majorStations: Array<[number, string]> = [
    [60003760, 'Jita IV - Moon 4 - Caldari Navy Assembly Plant'],
    [60008494, 'Amarr VIII (Oris) - Emperor Family Academy'],
    [60011866, 'Dodixie IX - Moon 20 - Federation Navy Assembly Plant'],
    [60004588, 'Rens VI - Moon 8 - Brutor Tribe Treasury'],
    [60005686, 'Hek VIII - Moon 12 - Boundless Creation Factory'],
  ];
  for (const [locId, name] of majorStations) {
    insertStation.run(locId, name, seedNow);
  }

  const insertRoute = db.prepare(`
    INSERT OR IGNORE INTO system_routes (origin_system_id, destination_system_id, route_flag, jumps, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  // [sysA, sysB, secureJumps, shortestJumps] — Jita 30000142, Perimeter 30000144, Amarr 30002187, Dodixie 30002659, Rens 30002510, Hek 30002053
  const hubRoutes: Array<[number, number, number, number]> = [
    [30000142, 30000144, 1, 1],
    [30000142, 30002659, 15, 12],
    [30000142, 30002510, 26, 13],
    [30000142, 30002053, 21, 10],
    [30000142, 30002187, 45, 11],
    [30002187, 30002659, 35, 16],
    [30002187, 30002510, 27, 13],
    [30002187, 30002053, 31, 15],
    [30002659, 30002510, 16, 12],
    [30002659, 30002053, 12, 10],
    [30002510, 30002053, 6, 6],
    [30000144, 30002187, 46, 12],
    [30000144, 30002659, 16, 13],
    [30000144, 30002510, 27, 14],
    [30000144, 30002053, 22, 11],
  ];
  for (const [a, b, sec, sho] of hubRoutes) {
    insertRoute.run(a, b, 'secure', sec, seedNow);
    insertRoute.run(b, a, 'secure', sec, seedNow);
    insertRoute.run(a, b, 'shortest', sho, seedNow);
    insertRoute.run(b, a, 'shortest', sho, seedNow);
  }

  // Ensure default settings exist
  const defaults: Omit<AppSettings, 'hasUpdateToken'> = {
    watchPath: detectDefaultWatchDir(),
    activeSessionId: null,
    defaultRegionId: 10000002,
    defaultPayoutRate: 90,
    excludeFlags: DEFAULT_EXCLUDE_FLAGS,
    watcherEnabled: true,
    updateRepo: '',
  };
  const existingWatch = db.prepare(`SELECT value FROM settings WHERE key = 'watchPath'`).get();
  if (!existingWatch) {
    saveSettingsToDb(db, defaults);
  }

  dbInstance = db;
  seedInitialDemoSessionIfEmpty(db);
  return db;
}

export function closeDb(): void {
  if (!dbInstance) return;
  try {
    dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // ignore checkpoint error on shutdown
  }
  try {
    dbInstance.close();
  } catch {
    // ignore close error
  }
  dbInstance = null;
}

function saveSettingsToDb(db: DatabaseSync, settings: Partial<AppSettings>): void {
  const upsert = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  for (const [k, v] of Object.entries(settings)) {
    if (k === 'hasUpdateToken') continue;
    if (v !== undefined) {
      upsert.run(k, JSON.stringify(v));
    }
  }
}

export function getUpdateToken(): string {
  const envToken = (process.env.CRYO_OPS_GITHUB_TOKEN ?? '').trim();
  if (envToken) return envToken;
  const db = getDb();
  const row = db
    .prepare(`SELECT value FROM settings WHERE key = 'updateTokenSecret'`)
    .get() as { value: string } | undefined;
  if (!row?.value) return '';
  try {
    const parsed = JSON.parse(row.value);
    return typeof parsed === 'string' ? parsed.trim() : '';
  } catch {
    return '';
  }
}

export function setUpdateToken(token: string | null): void {
  const db = getDb();
  const trimmed = typeof token === 'string' ? token.trim() : '';
  if (!trimmed) {
    db.prepare(`DELETE FROM settings WHERE key = 'updateTokenSecret'`).run();
    return;
  }
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('updateTokenSecret', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(JSON.stringify(trimmed));
}

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare(`SELECT key, value FROM settings`).all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const parse = <T>(key: string, fallback: T): T => {
    const raw = map.get(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  return {
    watchPath: parse('watchPath', DEFAULT_WATCH_DIR),
    activeSessionId: parse<string | null>('activeSessionId', null),
    defaultRegionId: parse('defaultRegionId', 10000002),
    defaultPayoutRate: parse('defaultPayoutRate', 90),
    excludeFlags: { ...DEFAULT_EXCLUDE_FLAGS, ...parse<Partial<ExcludeFlags>>('excludeFlags', {}) },
    watcherEnabled: parse('watcherEnabled', true),
    updateRepo: parse('updateRepo', ''),
    hasUpdateToken: Boolean(getUpdateToken()),
  };
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const db = getDb();
  saveSettingsToDb(db, patch);
  return getSettings();
}

export function getRegions(): RegionInfo[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT region_id, name, hub_name, is_hub
       FROM regions
       WHERE region_id >= 10000000 AND region_id < 11000000
       ORDER BY is_hub DESC, name ASC`,
    )
    .all() as Array<{ region_id: number; name: string; hub_name: string | null; is_hub: number }>;
  return rows.map((r) => ({
    regionId: r.region_id,
    name: r.name,
    hubName: r.hub_name ?? undefined,
    isHub: r.is_hub === 1,
  }));
}

export function getRegionPriceQuotes(typeId: number): RegionPriceQuote[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         q.region_id,
         r.name AS region_name,
         r.hub_name,
         r.is_hub,
         q.sell_min,
         q.sell_volume,
         q.sell_count,
         q.buy_max,
         q.buy_volume,
         q.buy_count,
         q.fetched_at
       FROM region_price_quotes q
       JOIN regions r ON r.region_id = q.region_id
       WHERE q.type_id = ?
         AND q.region_id >= 10000000
         AND q.region_id < 11000000
       ORDER BY r.is_hub DESC, r.name ASC`,
    )
    .all(typeId) as Array<{
    region_id: number;
    region_name: string;
    hub_name: string | null;
    is_hub: number;
    sell_min: number | null;
    sell_volume: number;
    sell_count: number;
    buy_max: number | null;
    buy_volume: number;
    buy_count: number;
    fetched_at: string;
  }>;

  return rows.map((r) => ({
    regionId: r.region_id,
    regionName: r.region_name,
    hubName: r.hub_name ?? undefined,
    isHub: r.is_hub === 1,
    sellMin: r.sell_min,
    sellVolume: r.sell_volume,
    sellCount: r.sell_count,
    buyMax: r.buy_max,
    buyVolume: r.buy_volume,
    buyCount: r.buy_count,
    fetchedAt: r.fetched_at,
  }));
}

export function upsertRegionPriceQuote(typeId: number, quote: RegionPriceQuote): string {
  const db = getDb();
  const fetchedAt = quote.fetchedAt ?? new Date().toISOString();
  db.prepare(
    `INSERT INTO region_price_quotes (
       type_id, region_id, sell_min, sell_volume, sell_count,
       buy_max, buy_volume, buy_count, fetched_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(type_id, region_id) DO UPDATE SET
       sell_min = excluded.sell_min,
       sell_volume = excluded.sell_volume,
       sell_count = excluded.sell_count,
       buy_max = excluded.buy_max,
       buy_volume = excluded.buy_volume,
       buy_count = excluded.buy_count,
       fetched_at = excluded.fetched_at`,
  ).run(
    typeId,
    quote.regionId,
    quote.sellMin,
    quote.sellVolume,
    quote.sellCount,
    quote.buyMax,
    quote.buyVolume,
    quote.buyCount,
    fetchedAt,
  );
  setSyncCacheTimestamp(quote.regionId, typeId, 'orders', fetchedAt);
  return fetchedAt;
}

export function getSyncCacheTimestamp(
  regionId: number,
  typeId: number,
  kind: 'history' | 'orders',
): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT fetched_at FROM sync_cache_meta WHERE region_id = ? AND type_id = ? AND kind = ?`,
    )
    .get(regionId, typeId, kind) as { fetched_at: string } | undefined;
  if (row?.fetched_at) return row.fetched_at;

  if (kind === 'orders') {
    const snap = db
      .prepare(
        `SELECT MAX(fetched_at) AS latest FROM order_snapshots WHERE region_id = ? AND type_id = ?`,
      )
      .get(regionId, typeId) as { latest: string | null } | undefined;
    return snap?.latest ?? null;
  }

  return null;
}

export function setSyncCacheTimestamp(
  regionId: number,
  typeId: number,
  kind: 'history' | 'orders',
  fetchedAt: string = new Date().toISOString(),
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO sync_cache_meta (region_id, type_id, kind, fetched_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(region_id, type_id, kind) DO UPDATE SET fetched_at = excluded.fetched_at`,
  ).run(regionId, typeId, kind, fetchedAt);
}

export function upsertRegions(regions: Array<{ regionId: number; name: string }>): void {
  const db = getDb();
  const knownMap = new Map(KNOWN_REGIONS.map((r) => [r.regionId, r]));
  const kSpaceRegions = regions.filter((r) => r.regionId >= 10000000 && r.regionId < 11000000);
  const stmt = db.prepare(`
    INSERT INTO regions (region_id, name, hub_name, is_hub)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(region_id) DO UPDATE SET name = excluded.name
  `);
  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM regions WHERE region_id < 10000000 OR region_id >= 11000000`).run();
    for (const r of kSpaceRegions) {
      const k = knownMap.get(r.regionId);
      stmt.run(r.regionId, r.name, k?.hubName ?? null, k?.isHub ? 1 : 0);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getCompressedItemName(itemName: string): string | null {
  const trimmed = itemName.trim();
  if (!trimmed) return null;
  // Explicitly ignore legacy "Batch Compressed ..." and already-compressed items
  if (/^batch compressed\b/i.test(trimmed)) return null;
  if (/^compressed\b/i.test(trimmed)) return null;
  return `Compressed ${trimmed}`;
}

export function listSessions(): FleetSession[] {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT
        s.id, s.name, s.created_at, s.started_at, s.payout_rate, s.price_region_id, s.status, s.frozen_at, s.notes, s.compressed_items, s.auto_compress,
        COUNT(DISTINCT e.id) AS entry_count,
        COUNT(DISTINCT e.character_name) AS pilot_count,
        COUNT(DISTINCT f.id) AS file_count
      FROM fleet_sessions s
      LEFT JOIN loot_entries e ON e.session_id = s.id
      LEFT JOIN source_files f ON f.session_id = s.id
      GROUP BY s.id
      ORDER BY s.created_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => {
    let compressedItems: string[] = [];
    try {
      const parsed = JSON.parse(String(r.compressed_items ?? '[]'));
      if (Array.isArray(parsed)) compressedItems = parsed.map(String);
    } catch {
      compressedItems = [];
    }
    return {
      id: String(r.id),
      name: String(r.name),
      createdAt: String(r.created_at),
      startedAt: String(r.started_at),
      payoutRate: Number(r.payout_rate),
      priceRegionId: Number(r.price_region_id),
      status: r.status === 'archived' ? 'archived' : 'active',
      frozenAt: r.frozen_at ? String(r.frozen_at) : null,
      notes: String(r.notes ?? ''),
      compressedItems,
      autoCompress: Boolean(r.auto_compress),
      entryCount: Number(r.entry_count ?? 0),
      pilotCount: Number(r.pilot_count ?? 0),
      fileCount: Number(r.file_count ?? 0),
    };
  });
}

function resolveSessionPricesLive(
  sessionId: string,
  regionId: number,
  excludeFlags: ExcludeFlags,
): {
  prices: Record<string, SessionItemPrice>;
  compressedPrices: Record<string, SessionItemPrice>;
} {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT e.item_name, COALESCE(e.type_id, t.type_id) AS type_id
      FROM loot_entries e
      LEFT JOIN item_types t ON LOWER(t.name) = LOWER(e.item_name)
      WHERE e.session_id = ?
    `)
    .all(sessionId) as Array<{ item_name: string; type_id: number | null }>;

  const uniqueItems = new Map<string, number | null>();
  for (const r of rows) {
    const name = String(r.item_name);
    if (!uniqueItems.has(name)) {
      uniqueItems.set(name, r.type_id != null ? Number(r.type_id) : null);
    }
  }

  const prices: Record<string, SessionItemPrice> = {};
  const compressedPrices: Record<string, SessionItemPrice> = {};
  for (const [itemName, typeId] of uniqueItems.entries()) {
    prices[itemName] = resolveBestItemPrice(regionId, itemName, typeId, excludeFlags);
    const compName = getCompressedItemName(itemName);
    if (compName) {
      compressedPrices[itemName] = resolveBestItemPrice(regionId, compName, null, excludeFlags);
    }
  }
  return { prices, compressedPrices };
}

function freezeSessionPrices(sessionId: string, frozenAt?: string): void {
  const db = getDb();
  const row = db
    .prepare(`SELECT price_region_id FROM fleet_sessions WHERE id = ?`)
    .get(sessionId) as { price_region_id: number } | undefined;
  if (!row) return;

  const flags = getSettings().excludeFlags;
  const { prices, compressedPrices } = resolveSessionPricesLive(sessionId, Number(row.price_region_id), flags);
  const ts = frozenAt ?? new Date().toISOString();

  db.prepare(`
    UPDATE fleet_sessions
    SET status = 'archived',
        frozen_at = ?,
        frozen_prices = ?,
        frozen_compressed_prices = ?
    WHERE id = ?
  `).run(ts, JSON.stringify(prices), JSON.stringify(compressedPrices), sessionId);
}

export function createSession(input: {
  name: string;
  payoutRate?: number;
  priceRegionId?: number;
  notes?: string;
}): FleetSession {
  const db = getDb();
  const settings = getSettings();
  const id = crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();
  const payoutRate = input.payoutRate ?? settings.defaultPayoutRate ?? 90;
  const priceRegionId = input.priceRegionId ?? settings.defaultRegionId ?? 10000002;
  const notes = input.notes ?? '';

  // Auto-freeze all previously active sessions so their payout prices stay locked in history
  const activeRows = db
    .prepare(`SELECT id FROM fleet_sessions WHERE status = 'active'`)
    .all() as Array<{ id: string }>;
  for (const r of activeRows) {
    freezeSessionPrices(String(r.id), now);
  }

  db.prepare(`
    INSERT INTO fleet_sessions (id, name, created_at, started_at, payout_rate, price_region_id, status, notes, compressed_items, auto_compress, frozen_at, frozen_prices, frozen_compressed_prices)
    VALUES (?, ?, ?, ?, ?, ?, 'active', ?, '[]', 0, NULL, NULL, NULL)
  `).run(id, input.name.trim(), now, now, payoutRate, priceRegionId, notes);

  updateSettings({ activeSessionId: id });
  return {
    id,
    name: input.name.trim(),
    createdAt: now,
    startedAt: now,
    payoutRate,
    priceRegionId,
    status: 'active',
    frozenAt: null,
    notes,
    compressedItems: [],
    autoCompress: false,
    entryCount: 0,
    pilotCount: 0,
    fileCount: 0,
  };
}

export function updateSession(
  id: string,
  patch: Partial<Pick<FleetSession, 'name' | 'payoutRate' | 'priceRegionId' | 'status' | 'notes' | 'compressedItems' | 'autoCompress'>>,
): FleetSession | null {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id, status, frozen_prices FROM fleet_sessions WHERE id = ?`)
    .get(id) as { id: string; status: string; frozen_prices: string | null } | undefined;
  if (!existing) return null;

  const isCurrentlyArchived = existing.status === 'archived';
  const nextStatus = patch.status !== undefined ? (patch.status === 'archived' ? 'archived' : 'active') : existing.status;

  if (patch.status === 'archived' && (!isCurrentlyArchived || existing.frozen_prices == null)) {
    freezeSessionPrices(id);
  }

  const fields: string[] = [];
  const values: Array<string | number | null> = [];
  if (patch.name !== undefined) {
    fields.push('name = ?');
    values.push(patch.name.trim());
  }
  if (patch.payoutRate !== undefined && nextStatus !== 'archived') {
    fields.push('payout_rate = ?');
    values.push(Math.max(0, Math.min(200, Number(patch.payoutRate))));
  }
  if (patch.priceRegionId !== undefined && nextStatus !== 'archived') {
    fields.push('price_region_id = ?');
    values.push(Number(patch.priceRegionId));
  }
  if (patch.status === 'active') {
    fields.push('status = ?', 'frozen_at = NULL', 'frozen_prices = NULL', 'frozen_compressed_prices = NULL');
    values.push('active');
  }
  if (patch.notes !== undefined) {
    fields.push('notes = ?');
    values.push(patch.notes);
  }
  if (Array.isArray(patch.compressedItems) && nextStatus !== 'archived') {
    const clean = Array.from(
      new Set(
        patch.compressedItems
          .map(String)
          .filter((n) => n.trim().length > 0 && !/^batch compressed\b/i.test(n.trim())),
      ),
    );
    fields.push('compressed_items = ?');
    values.push(JSON.stringify(clean));
  }
  if (typeof patch.autoCompress === 'boolean' && nextStatus !== 'archived') {
    fields.push('auto_compress = ?');
    values.push(patch.autoCompress ? 1 : 0);
  }
  if (fields.length > 0) {
    values.push(id);
    db.prepare(`UPDATE fleet_sessions SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  }
  return listSessions().find((s) => s.id === id) ?? null;
}

export function deleteSession(id: string, deleteFiles: boolean): { deleted: boolean; filesRemoved: number } {
  const db = getDb();
  const files = db
    .prepare(`SELECT stored_path FROM source_files WHERE session_id = ?`)
    .all(id) as Array<{ stored_path: string }>;

  const res = db.prepare(`DELETE FROM fleet_sessions WHERE id = ?`).run(id);
  if (res.changes === 0) {
    return { deleted: false, filesRemoved: 0 };
  }

  let filesRemoved = 0;
  if (deleteFiles) {
    const resolvedRoot = path.resolve(IMPORTED_LOGS_DIR) + path.sep;
    for (const f of files) {
      const target = path.resolve(f.stored_path);
      if (target.startsWith(resolvedRoot) && fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
          filesRemoved++;
        } catch {
          // ignore locked file
        }
      }
    }
    const sessionDir = path.resolve(IMPORTED_LOGS_DIR, id);
    if (sessionDir.startsWith(resolvedRoot) && fs.existsSync(sessionDir)) {
      try {
        const remaining = fs.readdirSync(sessionDir);
        if (remaining.length === 0) fs.rmdirSync(sessionDir);
      } catch {
        // ignore
      }
    }
  }

  const settings = getSettings();
  if (settings.activeSessionId === id) {
    const next = listSessions()[0] ?? null;
    updateSettings({ activeSessionId: next ? next.id : null });
  }
  return { deleted: true, filesRemoved };
}

export function getSessionDetail(id: string, excludeFlags?: ExcludeFlags): {
  session: FleetSession;
  entries: LootEntry[];
  sourceFiles: SourceFile[];
  prices: Record<string, SessionItemPrice>;
  compressedPrices: Record<string, SessionItemPrice>;
} | null {
  const session = listSessions().find((s) => s.id === id);
  if (!session) return null;
  const db = getDb();
  const entryRows = db
    .prepare(`
      SELECT
        e.id, e.session_id, e.timestamp, e.character_name,
        COALESCE(e.character_id, c.character_id) AS character_id,
        e.item_name,
        COALESCE(e.type_id, t.type_id) AS type_id,
        e.item_group, e.quantity, e.source_file
      FROM loot_entries e
      LEFT JOIN characters c ON LOWER(c.character_name) = LOWER(e.character_name)
      LEFT JOIN item_types t ON LOWER(t.name) = LOWER(e.item_name)
      WHERE e.session_id = ?
      ORDER BY e.timestamp DESC, e.character_name ASC
    `)
    .all(id) as Array<Record<string, unknown>>;

  const entries: LootEntry[] = entryRows.map((r) => ({
    id: String(r.id),
    sessionId: String(r.session_id),
    timestamp: String(r.timestamp),
    characterName: String(r.character_name),
    characterId: r.character_id != null ? Number(r.character_id) : null,
    itemName: String(r.item_name),
    typeId: r.type_id != null ? Number(r.type_id) : null,
    itemGroup: String(r.item_group ?? ''),
    quantity: Number(r.quantity),
    sourceFile: String(r.source_file),
  }));

  const fileRows = db
    .prepare(`
      SELECT id, session_id, original_name, stored_path, imported_at, entry_count
      FROM source_files
      WHERE session_id = ?
      ORDER BY imported_at DESC
    `)
    .all(id) as Array<Record<string, unknown>>;

  const sourceFiles: SourceFile[] = fileRows.map((r) => ({
    id: String(r.id),
    sessionId: String(r.session_id),
    originalName: String(r.original_name),
    storedPath: String(r.stored_path),
    importedAt: String(r.imported_at),
    entryCount: Number(r.entry_count),
  }));

  const frozenRow =
    session.status === 'archived'
      ? (db
          .prepare(`SELECT frozen_prices, frozen_compressed_prices FROM fleet_sessions WHERE id = ?`)
          .get(id) as { frozen_prices: string | null; frozen_compressed_prices: string | null } | undefined)
      : undefined;

  if (frozenRow?.frozen_prices) {
    try {
      const prices = JSON.parse(frozenRow.frozen_prices) as Record<string, SessionItemPrice>;
      const compressedPrices = frozenRow.frozen_compressed_prices
        ? (JSON.parse(frozenRow.frozen_compressed_prices) as Record<string, SessionItemPrice>)
        : {};
      if (prices && typeof prices === 'object') {
        return { session, entries, sourceFiles, prices, compressedPrices };
      }
    } catch {
      // fall through to live resolution if snapshot JSON is corrupted
    }
  }

  const flags = excludeFlags ?? getSettings().excludeFlags;
  const prices: Record<string, SessionItemPrice> = {};
  const compressedPrices: Record<string, SessionItemPrice> = {};
  const uniqueItems = new Map<string, number | null>();
  for (const e of entries) {
    if (!uniqueItems.has(e.itemName)) {
      uniqueItems.set(e.itemName, e.typeId);
    }
  }

  for (const [itemName, typeId] of uniqueItems.entries()) {
    prices[itemName] = resolveBestItemPrice(session.priceRegionId, itemName, typeId, flags);
    const compName = getCompressedItemName(itemName);
    if (compName) {
      compressedPrices[itemName] = resolveBestItemPrice(session.priceRegionId, compName, null, flags);
    }
  }

  return { session, entries, sourceFiles, prices, compressedPrices };
}

export function resolveBestItemPrice(
  regionId: number,
  itemName: string,
  typeId: number | null,
  excludeFlags: ExcludeFlags,
): SessionItemPrice {
  const db = getDb();
  if (!typeId) {
    const found = db
      .prepare(`SELECT type_id FROM item_types WHERE LOWER(name) = LOWER(?)`)
      .get(itemName) as { type_id: number } | undefined;
    if (found) typeId = found.type_id;
  }

  if (!typeId) {
    return { itemName, typeId: null, regionId, unitPrice: null, source: 'none', updatedAt: null };
  }

  // Strictly use highest filtered live buy order snapshot for mining payout
  const latest = db
    .prepare(`SELECT MAX(fetched_at) AS max_at FROM order_snapshots WHERE region_id = ? AND type_id = ?`)
    .get(regionId, typeId) as { max_at: string | null };

  if (latest?.max_at) {
    const orders = db
      .prepare(`
        SELECT is_buy, price, security_status, is_player_structure
        FROM order_snapshots
        WHERE region_id = ? AND type_id = ? AND fetched_at = ? AND is_buy = 1
      `)
      .all(regionId, typeId, latest.max_at) as Array<{
      is_buy: number;
      price: number;
      security_status: number | null;
      is_player_structure: number;
    }>;

    const buys = orders
      .filter((o) => !isOrderExcluded(o.security_status, o.is_player_structure === 1, excludeFlags))
      .map((o) => o.price);
    if (buys.length > 0) {
      return {
        itemName,
        typeId,
        regionId,
        unitPrice: Math.max(...buys),
        source: 'order_buy',
        updatedAt: latest.max_at,
      };
    }
  }

  return { itemName, typeId, regionId, unitPrice: null, source: 'none', updatedAt: null };
}

export function isOrderExcluded(
  securityStatus: number | null,
  isPlayerStructure: boolean,
  flags: ExcludeFlags,
): boolean {
  if (flags.playerStations && isPlayerStructure) return true;
  if (flags.npcStations && !isPlayerStructure) return true;
  if (securityStatus != null) {
    if (flags.highsec && securityStatus >= 0.45) return true;
    if (flags.lowsec && securityStatus > 0.0 && securityStatus < 0.45) return true;
    if (flags.nullsec && securityStatus <= 0.0) return true;
  }
  return false;
}

export function insertLootEntries(
  sessionId: string,
  originalName: string,
  storedPath: string,
  entries: Array<{
    id: string;
    timestamp: string;
    characterName: string;
    itemName: string;
    itemGroup: string;
    quantity: number;
  }>,
): { added: number; duplicates: number } {
  const db = getDb();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO loot_entries
      (id, session_id, timestamp, character_name, item_name, item_group, quantity, source_file)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let added = 0;
  let duplicates = 0;

  db.exec('BEGIN');
  try {
    for (const e of entries) {
      // Include sessionId in dedup key so same file can be imported into distinct sessions if explicitly desired
      const scopedId = crypto.createHash('sha256').update(`${sessionId}|${e.id}`).digest('hex').slice(0, 20);
      const res = insert.run(
        scopedId,
        sessionId,
        e.timestamp,
        e.characterName,
        e.itemName,
        e.itemGroup,
        e.quantity,
        originalName,
      );
      if (res.changes > 0) added++;
      else duplicates++;
    }

    db.prepare(`
      INSERT INTO source_files (id, session_id, original_name, stored_path, imported_at, entry_count)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID().slice(0, 10), sessionId, originalName, storedPath, new Date().toISOString(), added);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { added, duplicates };
}

export function upsertCharacterIds(items: Array<{ name: string; id: number }>): void {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO characters (character_name, character_id, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(character_name) DO UPDATE SET character_id = excluded.character_id, updated_at = excluded.updated_at
  `);
  const updateLoot = db.prepare(`
    UPDATE loot_entries SET character_id = ? WHERE LOWER(character_name) = LOWER(?)
  `);
  db.exec('BEGIN');
  try {
    for (const it of items) {
      stmt.run(it.name, it.id, now);
      updateLoot.run(it.id, it.name);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function upsertItemTypes(items: Array<{ typeId: number; name: string; marketGroupId?: number | null }>): void {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO item_types (type_id, name, market_group_id, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(type_id) DO UPDATE SET
      name = excluded.name,
      market_group_id = COALESCE(excluded.market_group_id, item_types.market_group_id),
      updated_at = excluded.updated_at
  `);
  const updateLoot = db.prepare(`UPDATE loot_entries SET type_id = ? WHERE LOWER(item_name) = LOWER(?)`);
  db.exec('BEGIN');
  try {
    for (const it of items) {
      stmt.run(it.typeId, it.name, it.marketGroupId ?? null, now);
      updateLoot.run(it.typeId, it.name);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function upsertMarketGroups(
  groups: Array<{
    marketGroupId: number;
    parentGroupId: number | null;
    name: string;
    description: string;
    hasTypes: boolean;
    loaded: boolean;
  }>,
): void {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO market_groups (market_group_id, parent_group_id, name, description, has_types, loaded, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(market_group_id) DO UPDATE SET
      parent_group_id = excluded.parent_group_id,
      name = excluded.name,
      description = excluded.description,
      has_types = excluded.has_types,
      loaded = excluded.loaded,
      updated_at = excluded.updated_at
  `);
  db.exec('BEGIN');
  try {
    for (const g of groups) {
      stmt.run(
        g.marketGroupId,
        g.parentGroupId,
        g.name,
        g.description,
        g.hasTypes ? 1 : 0,
        g.loaded ? 1 : 0,
        now,
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listMarketGroups(): MarketGroup[] {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT
        g.market_group_id, g.parent_group_id, g.name, g.description, g.has_types, g.loaded,
        (SELECT COUNT(*) FROM market_groups c WHERE c.parent_group_id = g.market_group_id) AS child_count,
        (SELECT COUNT(*) FROM item_types t WHERE t.market_group_id = g.market_group_id) AS type_count
      FROM market_groups g
      ORDER BY g.name ASC
    `)
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    marketGroupId: Number(r.market_group_id),
    parentGroupId: r.parent_group_id != null ? Number(r.parent_group_id) : null,
    name: String(r.name),
    description: String(r.description ?? ''),
    hasTypes: Number(r.has_types) === 1,
    loaded: Number(r.loaded) === 1,
    childCount: Number(r.child_count ?? 0),
    typeCount: Number(r.type_count ?? 0),
  }));
}

export function getDescendantGroupIds(rootGroupId: number): number[] {
  const all = listMarketGroups();
  const childrenMap = new Map<number, number[]>();
  for (const g of all) {
    if (g.parentGroupId != null) {
      const list = childrenMap.get(g.parentGroupId) ?? [];
      list.push(g.marketGroupId);
      childrenMap.set(g.parentGroupId, list);
    }
  }
  const result: number[] = [];
  const queue = [rootGroupId];
  const seen = new Set<number>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    for (const childId of childrenMap.get(id) ?? []) {
      queue.push(childId);
    }
  }
  return result;
}

export function searchMarketItems(params: {
  query?: string;
  groupId?: number | null;
  typeIds?: number[];
  regionId: number;
  excludeFlags: ExcludeFlags;
  limit?: number;
}): MarketItem[] {
  const db = getDb();
  const limit = Math.min(params.limit ?? 200, 500);
  const where: string[] = [];
  const args: Array<string | number> = [];

  if (params.typeIds !== undefined) {
    const cleanIds = Array.from(
      new Set(params.typeIds.filter((id) => Number.isInteger(id) && id > 0)),
    ).slice(0, 50);
    if (cleanIds.length === 0) return [];
    where.push(`t.type_id IN (${cleanIds.map(() => '?').join(',')})`);
    args.push(...cleanIds);
  }
  if (params.query && params.query.trim()) {
    where.push(`LOWER(t.name) LIKE LOWER(?)`);
    args.push(`%${params.query.trim()}%`);
  }
  if (params.groupId != null) {
    const ids = getDescendantGroupIds(params.groupId);
    if (ids.length === 0) return [];
    where.push(`t.market_group_id IN (${ids.map(() => '?').join(',')})`);
    args.push(...ids);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT t.type_id, t.name, t.market_group_id, g.name AS group_name
      FROM item_types t
      LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
      ${whereSql}
      ORDER BY t.name ASC
      LIMIT ?
    `)
    .all(...args, limit) as Array<{
    type_id: number;
    name: string;
    market_group_id: number | null;
    group_name: string | null;
  }>;

  const items = rows.map((r) =>
    enrichMarketItem(r.type_id, r.name, r.market_group_id, r.group_name ?? undefined, params.regionId, params.excludeFlags),
  );
  if (params.typeIds && params.typeIds.length > 0) {
    const order = new Map(params.typeIds.map((id, idx) => [id, idx]));
    items.sort((a, b) => (order.get(a.typeId) ?? 9999) - (order.get(b.typeId) ?? 9999));
  }
  return items;
}

export function getMarketItemById(
  typeId: number,
  regionId: number,
  excludeFlags: ExcludeFlags,
): MarketItem | null {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT t.type_id, t.name, t.market_group_id, g.name AS group_name
      FROM item_types t
      LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
      WHERE t.type_id = ?
    `)
    .get(typeId) as
    | { type_id: number; name: string; market_group_id: number | null; group_name: string | null }
    | undefined;
  if (!row) return null;
  return enrichMarketItem(
    row.type_id,
    row.name,
    row.market_group_id,
    row.group_name ?? undefined,
    regionId,
    excludeFlags,
  );
}

export function enrichMarketItem(
  typeId: number,
  name: string,
  marketGroupId: number | null,
  groupName: string | undefined,
  regionId: number,
  excludeFlags: ExcludeFlags,
): MarketItem {
  const db = getDb();
  const hist = getItemPriceHistory(regionId, typeId, 30).reverse();

  const avgOf = (slice: typeof hist) =>
    slice.length === 0 ? null : slice.reduce((acc, h) => acc + h.average, 0) / slice.length;

  const medianOf = (slice: typeof hist) => {
    const vals = slice
      .map((h) => h.average)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    if (vals.length === 0) return null;
    const mid = Math.floor(vals.length / 2);
    return vals.length % 2 === 0 ? (vals[mid - 1] + vals[mid]) / 2 : vals[mid];
  };

  const latest = db
    .prepare(`SELECT MAX(fetched_at) AS max_at FROM order_snapshots WHERE region_id = ? AND type_id = ?`)
    .get(regionId, typeId) as { max_at: string | null };

  let sellMin: number | null = null;
  let buyMax: number | null = null;
  let orderCount = 0;

  if (latest?.max_at) {
    const orders = db
      .prepare(`
        SELECT is_buy, price, security_status, is_player_structure
        FROM order_snapshots
        WHERE region_id = ? AND type_id = ? AND fetched_at = ?
      `)
      .all(regionId, typeId, latest.max_at) as Array<{
      is_buy: number;
      price: number;
      security_status: number | null;
      is_player_structure: number;
    }>;
    const filtered = orders.filter((o) => !isOrderExcluded(o.security_status, o.is_player_structure === 1, excludeFlags));
    orderCount = filtered.length;
    const sells = filtered.filter((o) => o.is_buy === 0).map((o) => o.price);
    const buys = filtered.filter((o) => o.is_buy === 1).map((o) => o.price);
    if (sells.length > 0) sellMin = Math.min(...sells);
    if (buys.length > 0) buyMax = Math.max(...buys);
  }

  return {
    typeId,
    name,
    marketGroupId,
    groupName,
    latestAvg: hist[0]?.average ?? null,
    avg5d: avgOf(hist.slice(0, 5)),
    avg15d: avgOf(hist.slice(0, 15)),
    avg30d: avgOf(hist),
    median5d: medianOf(hist.slice(0, 5)),
    median30d: medianOf(hist),
    latestVolume: hist[0]?.volume ?? null,
    historyDays: hist.length,
    lastHistoryDate: hist[0]?.date ?? null,
    lastSnapshotAt: latest?.max_at ?? null,
    sellMin,
    buyMax,
    orderCount,
  };
}

function getLiveDailyHistoryPoints(regionId: number, typeId: number): PriceHistoryPoint[] {
  const db = getDb();
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  const cutoffIso = cutoff.toISOString();

  const rows = db
    .prepare(`
      SELECT
        substr(fetched_at, 1, 10) AS day,
        fetched_at,
        MIN(CASE WHEN is_buy = 0 THEN price END) AS sell_min,
        MAX(CASE WHEN is_buy = 1 THEN price END) AS buy_max,
        SUM(volume_remain) AS total_vol,
        COUNT(*) AS order_cnt
      FROM order_snapshots
      WHERE region_id = ? AND type_id = ? AND fetched_at >= ?
      GROUP BY day, fetched_at
      ORDER BY day ASC, fetched_at ASC
    `)
    .all(regionId, typeId, cutoffIso) as Array<{
    day: string;
    fetched_at: string;
    sell_min: number | null;
    buy_max: number | null;
    total_vol: number | null;
    order_cnt: number;
  }>;

  if (rows.length === 0) return [];

  const byDay = new Map<
    string,
    {
      mids: number[];
      highs: number[];
      lows: number[];
      maxVol: number;
      maxCount: number;
    }
  >();

  for (const r of rows) {
    const sell = r.sell_min != null && r.sell_min > 0 ? Number(r.sell_min) : null;
    const buy = r.buy_max != null && r.buy_max > 0 ? Number(r.buy_max) : null;
    const mid =
      sell != null && buy != null ? (sell + buy) / 2 : (sell ?? buy);
    if (mid == null || !Number.isFinite(mid) || mid <= 0) continue;

    let bucket = byDay.get(r.day);
    if (!bucket) {
      bucket = { mids: [], highs: [], lows: [], maxVol: 0, maxCount: 0 };
      byDay.set(r.day, bucket);
    }
    bucket.mids.push(mid);
    bucket.highs.push(sell ?? buy ?? mid);
    bucket.lows.push(buy ?? sell ?? mid);
    const vol = Number(r.total_vol ?? 0);
    if (vol > bucket.maxVol) bucket.maxVol = vol;
    const cnt = Number(r.order_cnt ?? 0);
    if (cnt > bucket.maxCount) bucket.maxCount = cnt;
  }

  return Array.from(byDay.entries()).map(([date, b]) => ({
    date,
    average: b.mids.reduce((acc, v) => acc + v, 0) / b.mids.length,
    highest: Math.max(...b.highs),
    lowest: Math.min(...b.lows),
    volume: b.maxVol,
    orderCount: b.maxCount,
    source: 'live',
  }));
}

export function getItemPriceHistory(regionId: number, typeId: number, maxDays = 500): PriceHistoryPoint[] {
  const db = getDb();
  const cutoff500 = new Date();
  cutoff500.setUTCDate(cutoff500.getUTCDate() - 500);
  const cutoff500Str = cutoff500.toISOString().slice(0, 10);

  const rows = db
    .prepare(`
      SELECT date, average, highest, lowest, volume, order_count
      FROM price_history
      WHERE region_id = ? AND type_id = ? AND date >= ?
      ORDER BY date DESC
      LIMIT ?
    `)
    .all(regionId, typeId, cutoff500Str, maxDays) as Array<{
    date: string;
    average: number;
    highest: number;
    lowest: number;
    volume: number;
    order_count: number;
  }>;

  const byDate = new Map<string, PriceHistoryPoint>();
  for (const r of rows) {
    byDate.set(r.date, {
      date: r.date,
      average: r.average,
      highest: r.highest,
      lowest: r.lowest,
      volume: r.volume,
      orderCount: r.order_count,
      source: 'history',
    });
  }

  // Fill missing days within the last 30 days using live order_snapshots
  const liveDays = getLiveDailyHistoryPoints(regionId, typeId);
  for (const pt of liveDays) {
    if (!byDate.has(pt.date) && pt.date >= cutoff500Str) {
      byDate.set(pt.date, pt);
    }
  }

  const merged = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  return merged.length > maxDays ? merged.slice(merged.length - maxDays) : merged;
}

export function savePriceHistory(regionId: number, typeId: number, rows: PriceHistoryPoint[]): void {
  const db = getDb();
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 500);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  const stmt = db.prepare(`
    INSERT INTO price_history (region_id, type_id, date, average, highest, lowest, volume, order_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(region_id, type_id, date) DO UPDATE SET
      average = excluded.average,
      highest = excluded.highest,
      lowest = excluded.lowest,
      volume = excluded.volume,
      order_count = excluded.order_count
  `);

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      if (r.date >= cutoffStr) {
        stmt.run(regionId, typeId, r.date, r.average, r.highest, r.lowest, r.volume, r.orderCount);
      }
    }
    // Prune older than 500 days
    db.prepare(`DELETE FROM price_history WHERE region_id = ? AND type_id = ? AND date < ?`).run(
      regionId,
      typeId,
      cutoffStr,
    );
    db.exec('COMMIT');
    setSyncCacheTimestamp(regionId, typeId, 'history');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getHistoryCoverage(regionId: number, typeId: number): { count: number; latestDate: string | null } {
  const db = getDb();
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  const row = db
    .prepare(`
      SELECT COUNT(*) AS cnt, MAX(date) AS latest
      FROM price_history
      WHERE region_id = ? AND type_id = ? AND date >= ?
    `)
    .get(regionId, typeId, cutoffStr) as { cnt: number; latest: string | null };
  return { count: Number(row.cnt ?? 0), latestDate: row.latest ?? null };
}

export function saveOrderSnapshot(
  regionId: number,
  typeId: number,
  fetchedAt: string,
  orders: Array<{
    isBuy: boolean;
    price: number;
    volumeRemain: number;
    locationId: number;
    systemId: number;
    securityStatus: number | null;
    isPlayerStructure: boolean;
  }>,
): void {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO order_snapshots
      (region_id, type_id, fetched_at, is_buy, price, volume_remain, location_id, system_id, security_status, is_player_structure)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 30);
  const cutoffIso = cutoff.toISOString();

  db.exec('BEGIN');
  try {
    for (const o of orders) {
      stmt.run(
        regionId,
        typeId,
        fetchedAt,
        o.isBuy ? 1 : 0,
        o.price,
        o.volumeRemain,
        o.locationId,
        o.systemId,
        o.securityStatus,
        o.isPlayerStructure ? 1 : 0,
      );
    }
    db.prepare(`DELETE FROM order_snapshots WHERE fetched_at < ?`).run(cutoffIso);
    db.exec('COMMIT');
    setSyncCacheTimestamp(regionId, typeId, 'orders', fetchedAt);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getItemSnapshots(
  regionId: number,
  typeId: number,
  excludeFlags: ExcludeFlags,
): {
  snapshots: Array<{
    fetchedAt: string;
    sellMin: number | null;
    buyMax: number | null;
    sellAvg: number | null;
    buyAvg: number | null;
    orderCount: number;
    totalVolume: number;
  }>;
  topSellOrders: Array<{
    price: number;
    volumeRemain: number;
    locationId: number;
    stationName: string;
    systemId: number;
    securityStatus: number | null;
    isPlayerStructure: boolean;
    isBuy: boolean;
  }>;
  topBuyOrders: Array<{
    price: number;
    volumeRemain: number;
    locationId: number;
    stationName: string;
    systemId: number;
    securityStatus: number | null;
    isPlayerStructure: boolean;
    isBuy: boolean;
  }>;
  latestSummary: {
    sellMin: number | null;
    buyMax: number | null;
    orderCount: number;
    excludedCount: number;
    totalCount: number;
    lastFetchedAt: string | null;
  };
  marketDepth: {
    sellMin: number | null;
    buyMax: number | null;
    bands: {
      pct2: { sellVolume: number; sellOrderCount: number; buyVolume: number; buyOrderCount: number };
      pct5: { sellVolume: number; sellOrderCount: number; buyVolume: number; buyOrderCount: number };
      pct10: { sellVolume: number; sellOrderCount: number; buyVolume: number; buyOrderCount: number };
      all: { sellVolume: number; sellOrderCount: number; buyVolume: number; buyOrderCount: number };
    };
  };
} {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT
        o.fetched_at, o.is_buy, o.price, o.volume_remain,
        o.location_id, o.system_id, o.security_status, o.is_player_structure,
        st.name AS station_name
      FROM order_snapshots o
      LEFT JOIN stations st ON st.location_id = o.location_id
      WHERE o.region_id = ? AND o.type_id = ?
      ORDER BY o.fetched_at ASC
    `)
    .all(regionId, typeId) as Array<{
    fetched_at: string;
    is_buy: number;
    price: number;
    volume_remain: number;
    location_id: number;
    system_id: number;
    security_status: number | null;
    is_player_structure: number;
    station_name: string | null;
  }>;

  const grouped = new Map<string, typeof rows>();
  for (const r of rows) {
    const arr = grouped.get(r.fetched_at) ?? [];
    arr.push(r);
    grouped.set(r.fetched_at, arr);
  }

  const snapshots = Array.from(grouped.entries()).map(([fetchedAt, list]) => {
    const filtered = list.filter((o) => !isOrderExcluded(o.security_status, o.is_player_structure === 1, excludeFlags));
    const sells = filtered.filter((o) => o.is_buy === 0).map((o) => o.price);
    const buys = filtered.filter((o) => o.is_buy === 1).map((o) => o.price);
    const totalVolume = filtered.reduce((sum, o) => sum + o.volume_remain, 0);
    return {
      fetchedAt,
      sellMin: sells.length ? Math.min(...sells) : null,
      buyMax: buys.length ? Math.max(...buys) : null,
      sellAvg: sells.length ? sells.reduce((a, b) => a + b, 0) / sells.length : null,
      buyAvg: buys.length ? buys.reduce((a, b) => a + b, 0) / buys.length : null,
      orderCount: filtered.length,
      totalVolume,
    };
  });

  const emptyBand = () => ({ sellVolume: 0, sellOrderCount: 0, buyVolume: 0, buyOrderCount: 0 });
  const lastEntry = Array.from(grouped.entries()).pop();
  if (!lastEntry) {
    return {
      snapshots: [],
      topSellOrders: [],
      topBuyOrders: [],
      latestSummary: {
        sellMin: null,
        buyMax: null,
        orderCount: 0,
        excludedCount: 0,
        totalCount: 0,
        lastFetchedAt: null,
      },
      marketDepth: {
        sellMin: null,
        buyMax: null,
        bands: {
          pct2: emptyBand(),
          pct5: emptyBand(),
          pct10: emptyBand(),
          all: emptyBand(),
        },
      },
    };
  }
  const [lastFetchedAt, rawLast] = lastEntry;
  const filteredLast = rawLast.filter(
    (o) => !isOrderExcluded(o.security_status, o.is_player_structure === 1, excludeFlags),
  );
  const toBookEntry = (o: (typeof rawLast)[number]) => ({
    price: o.price,
    volumeRemain: o.volume_remain,
    locationId: o.location_id,
    stationName:
      o.station_name ??
      (o.is_player_structure === 1 ? `Player Structure #${o.location_id}` : `Station #${o.location_id}`),
    systemId: o.system_id,
    securityStatus: o.security_status,
    isPlayerStructure: o.is_player_structure === 1,
    isBuy: o.is_buy === 1,
  });

  const sellRows = filteredLast.filter((o) => o.is_buy === 0);
  const buyRows = filteredLast.filter((o) => o.is_buy === 1);
  const topSellOrders = [...sellRows].sort((a, b) => a.price - b.price).slice(0, 25).map(toBookEntry);
  const topBuyOrders = [...buyRows].sort((a, b) => b.price - a.price).slice(0, 25).map(toBookEntry);

  const sells = sellRows.map((o) => o.price);
  const buys = buyRows.map((o) => o.price);
  const sellMin = sells.length ? Math.min(...sells) : null;
  const buyMax = buys.length ? Math.max(...buys) : null;

  const computeBand = (pct: number | null) => {
    let sellVolume = 0;
    let sellOrderCount = 0;
    const sellCap = pct != null && sellMin != null ? sellMin * (1 + pct) : null;
    for (const o of sellRows) {
      if (sellCap == null || o.price <= sellCap) {
        sellVolume += o.volume_remain;
        sellOrderCount += 1;
      }
    }

    let buyVolume = 0;
    let buyOrderCount = 0;
    const buyFloor = pct != null && buyMax != null ? buyMax * (1 - pct) : null;
    for (const o of buyRows) {
      if (buyFloor == null || o.price >= buyFloor) {
        buyVolume += o.volume_remain;
        buyOrderCount += 1;
      }
    }

    return { sellVolume, sellOrderCount, buyVolume, buyOrderCount };
  };

  return {
    snapshots,
    topSellOrders,
    topBuyOrders,
    latestSummary: {
      sellMin,
      buyMax,
      orderCount: filteredLast.length,
      excludedCount: rawLast.length - filteredLast.length,
      totalCount: rawLast.length,
      lastFetchedAt,
    },
    marketDepth: {
      sellMin,
      buyMax,
      bands: {
        pct2: computeBand(0.02),
        pct5: computeBand(0.05),
        pct10: computeBand(0.10),
        all: computeBand(null),
      },
    },
  };
}

export function getCachedStationNames(locationIds: number[]): Map<number, string> {
  const unique = Array.from(new Set(locationIds));
  const map = new Map<number, string>();
  if (unique.length === 0) return map;
  const db = getDb();
  for (let i = 0; i < unique.length; i += 400) {
    const chunk = unique.slice(i, i + 400);
    const rows = db
      .prepare(`SELECT location_id, name FROM stations WHERE location_id IN (${chunk.map(() => '?').join(',')})`)
      .all(...chunk) as Array<{ location_id: number; name: string }>;
    for (const r of rows) map.set(r.location_id, r.name);
  }
  return map;
}

export function upsertStationNames(items: Array<{ locationId: number; name: string }>): void {
  if (items.length === 0) return;
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO stations (location_id, name, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(location_id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at
  `);
  db.exec('BEGIN');
  try {
    for (const it of items) {
      stmt.run(it.locationId, it.name, now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getCachedSystemSecurity(systemId: number): number | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT security_status FROM solar_systems WHERE system_id = ?`)
    .get(systemId) as { security_status: number } | undefined;
  return row ? row.security_status : null;
}

export function upsertSystemSecurity(items: Array<{ systemId: number; securityStatus: number }>): void {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO solar_systems (system_id, security_status, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(system_id) DO UPDATE SET security_status = excluded.security_status, updated_at = excluded.updated_at
  `);
  db.exec('BEGIN');
  try {
    for (const it of items) {
      stmt.run(it.systemId, it.securityStatus, now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getDbMarketStats(): {
  groupsLoaded: number;
  typesLoaded: number;
  historyRows: number;
  snapshotRows: number;
  lastGroupSync: string | null;
} {
  const db = getDb();
  const groups = (db.prepare(`SELECT COUNT(*) AS c, MAX(updated_at) AS u FROM market_groups`).get() as {
    c: number;
    u: string | null;
  });
  const types = (db.prepare(`SELECT COUNT(*) AS c FROM item_types`).get() as { c: number });
  const hist = (db.prepare(`SELECT COUNT(*) AS c FROM price_history`).get() as { c: number });
  const snaps = (db.prepare(`SELECT COUNT(*) AS c FROM order_snapshots`).get() as { c: number });
  return {
    groupsLoaded: Number(groups.c ?? 0),
    typesLoaded: Number(types.c ?? 0),
    historyRows: Number(hist.c ?? 0),
    snapshotRows: Number(snaps.c ?? 0),
    lastGroupSync: groups.u ?? null,
  };
}

// Writes a real EVE-format TSV sample file into sample-logs/ for quick local testing
// without polluting price history with fake ESI values.
function seedInitialDemoSessionIfEmpty(db: DatabaseSync): void {
  const sampleFile = path.join(SAMPLE_LOGS_DIR, 'example-fleet-loot.txt');
  if (!fs.existsSync(sampleFile)) {
    const content = [
      'Time\tCharacter\tItem Type\tQuantity\tItem Group',
      '2026.11.19 18:12:04\tAres Vaion\tVeldspar\t1024\tOre',
      '2026.11.19 18:18:31\tAres Vaion\tScordite\t5116\tOre',
      '2026.11.19 18:24:10\tAres Vaion\tPyroxeres\t38065\tOre',
      '2026.11.19 18:27:45\tAris Vaion\tVeldspar\t34701\tOre',
      '2026.11.19 18:31:02\tAris Vaion\tScordite\t429253\tOre',
      '2026.11.19 18:35:19\tAron Vaion\tVeldspar\t36797\tOre',
      '2026.11.19 18:39:42\tAron Vaion\tScordite\t400164\tOre',
      '2026.11.19 18:41:08\tHadako Sokar\tVeldspar\t108531\tOre',
      '2026.11.19 18:42:50\tHadako Sokar\tScordite\t34105\tOre',
      '2026.11.19 18:43:12\tHadako Sokar\tPyroxeres\t9719\tOre',
      '2026.11.19 18:45:01\tSnake91\tPyroxeres\t144\tOre',
      '2026.11.19 18:46:33\tTian Todako\tVeldspar\t73732\tOre',
      '2026.11.19 18:47:15\tTian Todako\tScordite\t62006\tOre',
      '2026.11.19 18:48:20\tTian Todako\tPyroxeres\t79951\tOre',
      '2026.11.19 18:49:04\tTroy Priester\tVeldspar\t26014\tOre',
      '2026.11.19 18:49:44\tTroy Priester\tScordite\t252088\tOre',
      '2026.11.19 18:50:11\tTroy Priester\tPlagioclase\t70874\tOre',
    ].join('\n');
    fs.writeFileSync(sampleFile, content, 'utf8');
  }

  const countRow = db.prepare(`SELECT COUNT(*) AS c FROM fleet_sessions`).get() as { c: number };
  if (Number(countRow.c) === 0) {
    const id = 'fleet-01';
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO fleet_sessions (id, name, created_at, started_at, payout_rate, price_region_id, status, notes)
      VALUES (?, ?, ?, ?, 90, 10000002, 'active', ?)
    `).run(id, 'Mining Fleet', now, now, 'Standard-Session für eingehende Loot-History-Exports.');
    db.prepare(`
      INSERT INTO settings (key, value) VALUES ('activeSessionId', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(id));
  }
}

// ============================================================================
// Market Scanner Storage, Route Cache & Query Engine
// ============================================================================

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
  return row ? Number(row.jumps) : null;
}

export function getCachedRouteJumpsMap(
  pairs: Array<{ origin: number; dest: number }>,
  flag: RouteFlag,
): Map<string, number> {
  const result = new Map<string, number>();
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
    // Prefer items that actually have active orders in the bulk scan for this region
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

  // Without a group filter, pick the most active items (most orders) in the region bulk scan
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

function buildExcludeSql(alias: string, flags: ExcludeFlags): string {
  const parts: string[] = [];
  if (flags.playerStations) parts.push(`${alias}.is_player_structure = 0`);
  if (flags.npcStations) parts.push(`${alias}.is_player_structure = 1`);
  if (flags.highsec) parts.push(`(${alias}.security_status IS NULL OR ${alias}.security_status < 0.45)`);
  if (flags.lowsec) parts.push(`(${alias}.security_status IS NULL OR ${alias}.security_status <= 0.0 OR ${alias}.security_status >= 0.45)`);
  if (flags.nullsec) parts.push(`(${alias}.security_status IS NULL OR ${alias}.security_status > 0.0)`);
  return parts.length > 0 ? ` AND ${parts.join(' AND ')}` : '';
}

function getBandPct(band: ScannerBandKey): number | null {
  if (band === 'pct2') return 0.02;
  if (band === 'pct5') return 0.05;
  if (band === 'pct10') return 0.1;
  return null;
}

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

function loadRegionOrdersForScanner(
  regionId: number,
  excludeFlags: ExcludeFlags,
  groupTypeIds: Set<number> | null,
): { rows: RawRegionOrderRow[]; source: 'bulk' | 'snapshot'; scannedAt: string | null } {
  const db = getDb();
  const scanMeta = db
    .prepare(`SELECT scanned_at FROM scanner_region_scans WHERE region_id = ?`)
    .get(regionId) as { scanned_at: string } | undefined;

  const exclSql = buildExcludeSql('o', excludeFlags);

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

function getItemMetaMap(typeIds: number[]): Map<number, { name: string; groupName?: string }> {
  const map = new Map<number, { name: string; groupName?: string }>();
  const unique = Array.from(new Set(typeIds));
  if (unique.length === 0) return map;
  const db = getDb();
  for (let i = 0; i < unique.length; i += 400) {
    const chunk = unique.slice(i, i + 400);
    const rows = db
      .prepare(`
        SELECT t.type_id, t.name, g.name AS group_name
        FROM item_types t
        LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
        WHERE t.type_id IN (${chunk.map(() => '?').join(',')})
      `)
      .all(...chunk) as Array<{ type_id: number; name: string; group_name: string | null }>;
    for (const r of rows) {
      map.set(r.type_id, { name: r.name, groupName: r.group_name ?? undefined });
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

function loadRollingHistoryStats(
  regionId: number,
  days: ScannerDays,
  typeIdsFilter?: Set<number> | null,
): Map<
  number,
  {
    dailyVolume: number;
    dailyIskVolume: number;
    avgPrice: number;
    medianPrice: number | null;
    activeDays: number;
  }
> {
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

  const out = new Map<
    number,
    {
      dailyVolume: number;
      dailyIskVolume: number;
      avgPrice: number;
      medianPrice: number | null;
      activeDays: number;
    }
  >();

  for (const [tid, g] of grouped.entries()) {
    const dailyVolume = g.volSum / days;
    const dailyIskVolume = g.iskSum / days;
    const avgPrice = g.volSum > 0 ? g.iskSum / g.volSum : 0;
    const sorted = g.medianPrices.sort((a, b) => a - b);
    const medianPrice =
      sorted.length === 0
        ? null
        : sorted.length % 2 === 0
          ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
          : sorted[Math.floor(sorted.length / 2)];
    out.set(tid, {
      dailyVolume,
      dailyIskVolume,
      avgPrice,
      medianPrice,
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

  const byType = new Map<number, { sells: RawRegionOrderRow[]; buys: RawRegionOrderRow[] }>();
  for (const r of rows) {
    let bucket = byType.get(r.type_id);
    if (!bucket) {
      bucket = { sells: [], buys: [] };
      byType.set(r.type_id, bucket);
    }
    if (r.is_buy === 0) bucket.sells.push(r);
    else bucket.buys.push(r);
  }

  const bandPct = getBandPct(params.band);
  const salesTax = Math.max(0, Math.min(50, params.fees.salesTaxPct)) / 100;
  const brokerFee = Math.max(0, Math.min(50, params.fees.brokerFeePct)) / 100;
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

    let bandSellVolume = 0;
    let bandSellOrders = 0;
    const sellCap = bandPct != null && sellMin != null ? sellMin * (1 + bandPct) : null;
    for (const s of book.sells) {
      if (sellCap == null || s.price <= sellCap) {
        bandSellVolume += s.volume_remain;
        bandSellOrders += 1;
      }
    }

    let bandBuyVolume = 0;
    let bandBuyOrders = 0;
    const buyFloor = bandPct != null && buyMax != null ? buyMax * (1 - bandPct) : null;
    for (const b of book.buys) {
      if (buyFloor == null || b.price >= buyFloor) {
        bandBuyVolume += b.volume_remain;
        bandBuyOrders += 1;
      }
    }

    const sellLiquidity = bandSellVolume > 0 ? hist.dailyVolume / bandSellVolume : null;
    const buyLiquidity = bandBuyVolume > 0 ? hist.dailyVolume / bandBuyVolume : null;
    const sellTurnoverDays = bandSellVolume > 0 ? bandSellVolume / hist.dailyVolume : 0;
    const buyTurnoverDays = bandBuyVolume > 0 ? bandBuyVolume / hist.dailyVolume : 0;

    if (maxTurnoverDays != null && sellTurnoverDays > maxTurnoverDays) continue;

    let grossSpreadPct: number | null = null;
    let netProfitPerUnit: number | null = null;
    let netMarginPct: number | null = null;
    if (sellMin != null && buyMax != null && buyMax > 0) {
      grossSpreadPct = ((sellMin - buyMax) / buyMax) * 100;
      const buyCost = buyMax * (1 + brokerFee);
      const sellRev = sellMin * (1 - salesTax - brokerFee);
      netProfitPerUnit = sellRev - buyCost;
      netMarginPct = buyCost > 0 ? (netProfitPerUnit / buyCost) * 100 : null;
    }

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
      bandSellVolume,
      bandBuyVolume,
      bandSellOrders,
      bandBuyOrders,
      sellLiquidity,
      buyLiquidity,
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

  const byType = new Map<number, { sells: RawRegionOrderRow[]; buys: RawRegionOrderRow[] }>();
  for (const r of rows) {
    let bucket = byType.get(r.type_id);
    if (!bucket) {
      bucket = { sells: [], buys: [] };
      byType.set(r.type_id, bucket);
    }
    if (r.is_buy === 0) bucket.sells.push(r);
    else bucket.buys.push(r);
  }

  // Optional reference hub (e.g. Jita) minimum sell prices for import margin calculation
  const refSellMap = new Map<number, number>();
  let hasRefScan = false;
  if (params.refRegionId && params.refRegionId !== params.regionId) {
    const refData = loadRegionOrdersForScanner(params.refRegionId, params.excludeFlags, groupSet);
    hasRefScan = refData.rows.length > 0;
    for (const r of refData.rows) {
      if (r.is_buy !== 0) continue;
      const cur = refSellMap.get(r.type_id);
      if (cur == null || r.price < cur) refSellMap.set(r.type_id, r.price);
    }
  }

  const bandPct = getBandPct(params.band);
  const salesTax = Math.max(0, Math.min(50, params.fees.salesTaxPct)) / 100;
  const brokerFee = Math.max(0, Math.min(50, params.fees.brokerFeePct)) / 100;
  const regionMap = getRegionNameMap();
  const regionName = regionMap.get(params.regionId) ?? `Region #${params.regionId}`;
  const refRegionName = params.refRegionId ? (regionMap.get(params.refRegionId) ?? `Region #${params.refRegionId}`) : null;
  const minDailyIsk = params.minDailyIsk ?? 0;
  const minPricePremiumPct = params.minPricePremiumPct ?? 0;

  const rawResults: Array<Omit<ShortageScanResult, 'itemName' | 'groupName'>> = [];

  // Iterate over all items with history in this region so we catch 0-sell-order stockouts too!
  for (const [typeId, hist] of histMap.entries()) {
    if (hist.dailyVolume < params.minDailyVolume) continue;
    if (hist.dailyIskVolume < minDailyIsk) continue;

    const book = byType.get(typeId);
    const sells = book?.sells ?? [];
    const buys = book?.buys ?? [];

    let sellMin: number | null = null;
    let totalSellVolume = 0;
    for (const s of sells) {
      totalSellVolume += s.volume_remain;
      if (sellMin == null || s.price < sellMin) sellMin = s.price;
    }

    let buyMax: number | null = null;
    for (const b of buys) {
      if (buyMax == null || b.price > buyMax) buyMax = b.price;
    }

    let bandSellVolume = 0;
    const sellCap = bandPct != null && sellMin != null ? sellMin * (1 + bandPct) : null;
    for (const s of sells) {
      if (sellCap == null || s.price <= sellCap) {
        bandSellVolume += s.volume_remain;
      }
    }

    const stockout = sells.length === 0 || totalSellVolume === 0;
    const sellTurnoverDays = hist.dailyVolume > 0 ? bandSellVolume / hist.dailyVolume : null;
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
      bandSellVolume,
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

  // Sort: stockouts & lowest turnover days with highest daily ISK volume first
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
  const salesTax = Math.max(0, Math.min(50, params.fees.salesTaxPct)) / 100;
  const brokerFee = Math.max(0, Math.min(50, params.fees.brokerFeePct)) / 100;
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

  // Determine which regions to include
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
  } else {
    // all_scanned: use all regions with bulk scans (or fallback to snapshot regions)
    if (bulkRegionIds.length > 0) {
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

  // Load orders per needed region
  const regionOrdersMap = new Map<number, RawRegionOrderRow[]>();
  for (const rid of allNeededRegions) {
    const loaded = loadRegionOrdersForScanner(rid, params.excludeFlags, groupSet);
    regionOrdersMap.set(rid, loaded.rows);
  }

  // Index orders by type_id -> station key (regionId:locationId)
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
      // Skip orders that cannot participate in either side
      if (params.mode === 'instant') {
        if (o.is_buy === 0 && !isBuySideRegion) continue;
        if (o.is_buy === 1 && !isSellSideRegion) continue;
      } else {
        if (o.is_buy === 1) continue; // listing mode only compares Sell A -> Sell B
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

    // Origin stations (where we buy from sell orders)
    const origins = stations.filter((s) => buyRegionSet.has(s.regionId) && s.bestSell != null);
    if (origins.length === 0) continue;

    // Destination stations
    const dests =
      params.mode === 'instant'
        ? stations.filter((s) => sellRegionSet.has(s.regionId) && s.bestBuy != null)
        : stations.filter((s) => sellRegionSet.has(s.regionId) && s.bestSell != null);
    if (dests.length === 0) continue;

    // Quick bound check: max possible dest price vs min origin price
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

    // Evaluate top cheapest origins (up to 4) x top highest destinations (up to 4) per item to stay fast & clean
    const topOrigins = origins.sort((a, b) => a.bestSell! - b.bestSell!).slice(0, 4);
    const topDests = dests
      .sort((a, b) =>
        params.mode === 'instant' ? b.bestBuy! - a.bestBuy! : b.bestSell! - a.bestSell!,
      )
      .slice(0, 4);

    for (const origin of topOrigins) {
      for (const dest of topDests) {
        if (origin.locationId === dest.locationId && origin.regionId === dest.regionId) {
          if (params.mode === 'listing') continue;
          // In instant mode, same station Sell < Buy is a valid 0-jump instant flip!
        }
        if (params.scope === 'intra_region' && origin.locationId === dest.locationId) {
          if (params.mode === 'listing') continue;
        }

        const topBuyPrice = origin.bestSell!;
        const topSellPrice = params.mode === 'instant' ? dest.bestBuy! : dest.bestSell!;
        if (topSellPrice * revenueFactor < topBuyPrice * minRatio) continue;

        if (params.mode === 'instant') {
          // Exact order-book matching between origin sells (asc) and dest buys (desc)
          const oSells = [...origin.sells].sort((a, b) => a.price - b.price);
          const dBuys = [...dest.buys].sort((a, b) => b.price - a.price);
          let si = 0;
          let bi = 0;
          let sRem = oSells[0]?.vol ?? 0;
          let bRem = dBuys[0]?.vol ?? 0;
          let matchedQty = 0;
          let totalBuyCost = 0;
          let totalNetRev = 0;

          while (si < oSells.length && bi < dBuys.length) {
            const sp = oSells[si].price;
            const bp = dBuys[bi].price;
            const unitNetRev = bp * revenueFactor;
            if (unitNetRev <= sp) break;
            const take = Math.min(sRem, bRem);
            if (take > 0) {
              matchedQty += take;
              totalBuyCost += take * sp;
              totalNetRev += take * unitNetRev;
              sRem -= take;
              bRem -= take;
            }
            if (sRem <= 0) {
              si++;
              sRem = oSells[si]?.vol ?? 0;
            }
            if (bRem <= 0) {
              bi++;
              bRem = dBuys[bi]?.vol ?? 0;
            }
          }

          if (matchedQty <= 0 || totalBuyCost <= 0) continue;
          const totalNetProfit = totalNetRev - totalBuyCost;
          const netMarginPct = (totalNetProfit / totalBuyCost) * 100;
          if (totalNetProfit < minNetProfitIsk || netMarginPct < minNetMarginPct) continue;

          const avgBuy = totalBuyCost / matchedQty;
          const avgGrossSell = totalNetRev / revenueFactor / matchedQty;
          const grossMarginPct = ((avgGrossSell - avgBuy) / avgBuy) * 100;
          const buyAvailableQty = oSells
            .filter((x) => x.price <= topBuyPrice * 1.05)
            .reduce((acc, x) => acc + x.vol, 0);
          const sellDemandQty = dBuys
            .filter((x) => x.price >= topSellPrice * 0.95)
            .reduce((acc, x) => acc + x.vol, 0);

          candidates.push({
            typeId,
            origin,
            dest,
            buyPrice: avgBuy,
            sellPrice: avgGrossSell,
            buyAvailableQty,
            sellDemandQty,
            tradableQty: matchedQty,
            grossMarginPct,
            netMarginPct,
            netProfitPerUnit: totalNetProfit / matchedQty,
            totalNetProfit,
            totalCapital: totalBuyCost,
          });
        } else {
          // Listing mode: Buy from origin sells (within 2% of origin min or below profitable threshold) -> list at destSellMin
          const targetSell = dest.bestSell!;
          const unitNetRev = targetSell * revenueFactor;
          const oSells = [...origin.sells].sort((a, b) => a.price - b.price);
          const buyCap = Math.min(topBuyPrice * 1.02, unitNetRev / minRatio);
          let availQty = 0;
          let totalBuyCost = 0;
          for (const s of oSells) {
            if (s.price > buyCap) break;
            availQty += s.vol;
            totalBuyCost += s.vol * s.price;
          }
          if (availQty <= 0 || totalBuyCost <= 0) continue;
          const avgBuy = totalBuyCost / availQty;
          const netProfitPerUnit = unitNetRev - avgBuy;
          const netMarginPct = (netProfitPerUnit / avgBuy) * 100;
          const totalNetProfit = netProfitPerUnit * availQty;
          if (totalNetProfit < minNetProfitIsk || netMarginPct < minNetMarginPct) continue;

          const destSellVol = dest.sells
            .filter((x) => x.price <= targetSell * 1.05)
            .reduce((acc, x) => acc + x.vol, 0);

          candidates.push({
            typeId,
            origin,
            dest,
            buyPrice: avgBuy,
            sellPrice: targetSell,
            buyAvailableQty: availQty,
            sellDemandQty: destSellVol,
            tradableQty: availQty,
            grossMarginPct: ((targetSell - avgBuy) / avgBuy) * 100,
            netMarginPct,
            netProfitPerUnit,
            totalNetProfit,
            totalCapital: totalBuyCost,
          });
        }
      }
    }
  }

  // Sort by highest totalNetProfit descending
  candidates.sort((a, b) => b.totalNetProfit - a.totalNetProfit);

  // Deduplicate so one item doesn't spam 16 nearly identical rows (keep top 2 routes per item)
  const perItemCount = new Map<number, number>();
  const deduped: RawArb[] = [];
  for (const c of candidates) {
    const cnt = perItemCount.get(c.typeId) ?? 0;
    if (cnt >= 2) continue;
    perItemCount.set(c.typeId, cnt + 1);
    deduped.push(c);
    if (deduped.length >= 400) break;
  }

  // Lookup cached jumps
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

  // Apply maxJumps filter for known jumps (keep unknown jumps temporarily if resolving, or filter after resolution)
  const filtered = deduped.filter((c) => {
    if (params.maxJumps == null) return true;
    const j = c.origin.systemId === c.dest.systemId ? 0 : (jumpsMap.get(`${c.origin.systemId}:${c.dest.systemId}`) ?? null);
    if (j == null) return true; // caller may resolve & re-filter
    return j <= params.maxJumps;
  });

  const limit = Math.min(params.limit ?? 150, 300);
  const finalList = filtered.slice(0, limit);

  // Lookup station names, item names, region names, and dest daily volume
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

  // Optional 7d daily volume at destination from cached price_history
  const destHistCache = new Map<number, Map<number, { dailyVolume: number }>>();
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

    return {
      id: `${c.typeId}:${c.origin.regionId}:${c.origin.locationId}->${c.dest.regionId}:${c.dest.locationId}`,
      typeId: c.typeId,
      itemName: itemMeta.get(c.typeId)?.name ?? `Type #${c.typeId}`,
      groupName: itemMeta.get(c.typeId)?.groupName,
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

