import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import type {
  AppSettings,
  ExcludeFlags,
  FleetSession,
  LootEntry,
  MarketGroup,
  MarketItem,
  PriceHistoryPoint,
  RegionInfo,
  RegionPriceQuote,
  SessionItemPrice,
  SourceFile,
} from '../shared/types.ts';
import {
  calcMedian,
  computeBandDepth,
  maxPositive,
  minPositive,
} from '../shared/tradingMath.ts';
import { resolveSdeDataFile } from './sdePaths.ts';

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
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA temp_store = MEMORY;');
    db.exec('PRAGMA cache_size = -16000;');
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
      orca_tax_rate REAL NOT NULL DEFAULT 10,
      orca_tax_excluded_pilots TEXT NOT NULL DEFAULT '[]',
      orca_tax_paid_pilots TEXT NOT NULL DEFAULT '[]',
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
    CREATE INDEX IF NOT EXISTS idx_sf_session ON source_files(session_id);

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
      volume REAL NOT NULL DEFAULT 0,
      packaged_volume REAL,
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
      reprocessing_efficiency REAL NOT NULL DEFAULT 0.5,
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
    CREATE INDEX IF NOT EXISTS idx_ph_region_date ON price_history(region_id, date);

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
    CREATE INDEX IF NOT EXISTS idx_os_fetched ON order_snapshots(fetched_at);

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
    `ALTER TABLE fleet_sessions ADD COLUMN orca_tax_rate REAL NOT NULL DEFAULT 10;`,
    `ALTER TABLE fleet_sessions ADD COLUMN orca_tax_excluded_pilots TEXT NOT NULL DEFAULT '[]';`,
    `ALTER TABLE fleet_sessions ADD COLUMN orca_tax_paid_pilots TEXT NOT NULL DEFAULT '[]';`,
    `ALTER TABLE item_types ADD COLUMN volume REAL NOT NULL DEFAULT 0;`,
    `ALTER TABLE item_types ADD COLUMN packaged_volume REAL;`,
    `ALTER TABLE stations ADD COLUMN reprocessing_efficiency REAL NOT NULL DEFAULT 0.5;`,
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

  // K-space jump routes are computed dynamically offline from CCP's SDE stargate graph (server/sdeRouting.ts).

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
  if (process.env.CRYO_OPS_SKIP_SDE_SEED !== '1') {
    try {
      seedMarketCatalogFromSde(db);
    } catch (err) {
      console.warn('[Cryo Ops] SDE Marketplace-Seed konnte nicht geladen werden:', err);
    }
  }
  seedInitialDemoSessionIfEmpty(db);
  return db;
}

interface MarketSdeSeedPayload {
  buildNumber: number;
  releaseDate: string;
  groups: Array<[number, number | null, string, string, number]>;
  types: Array<[number, string, number, number?, (number | null)?]>;
  regions: Array<[number, string]>;
  systems: Array<[number, number]>;
  stations?: Array<[number, string, (number | null)?]>;
}

const MARKET_SDE_SCHEMA_REV = 'v3';

export function seedMarketCatalogFromSde(
  dbArg?: DatabaseSync,
  force = false,
): {
  seeded: boolean;
  buildNumber: number | null;
  groups: number;
  types: number;
  regions: number;
  systems: number;
  stations: number;
} {
  const seedPath = resolveSdeDataFile('market-sde-seed.json.gz', ROOT_DIR);
  if (!seedPath) {
    return { seeded: false, buildNumber: null, groups: 0, types: 0, regions: 0, systems: 0, stations: 0 };
  }

  const db = dbArg ?? getDb();
  const rawGz = fs.readFileSync(seedPath);
  const payload = JSON.parse(zlib.gunzipSync(rawGz).toString('utf8')) as MarketSdeSeedPayload;
  const stationList = Array.isArray(payload.stations) ? payload.stations : [];
  const buildTag = `${payload.buildNumber ?? ''}:${MARKET_SDE_SCHEMA_REV}`;

  if (!force && payload.buildNumber) {
    const existingBuild = db
      .prepare(`SELECT value FROM settings WHERE key = 'sde_market_build'`)
      .get() as { value: string } | undefined;
    if (existingBuild?.value === buildTag) {
      const counts = db
        .prepare(
          `SELECT
            (SELECT COUNT(*) FROM market_groups) AS mg,
            (SELECT COUNT(*) FROM item_types) AS it,
            (SELECT COUNT(*) FROM stations) AS st`,
        )
        .get() as { mg: number; it: number; st: number };
      if (
        counts.mg >= payload.groups.length &&
        counts.it >= payload.types.length &&
        counts.st >= stationList.length
      ) {
        return {
          seeded: false,
          buildNumber: payload.buildNumber,
          groups: counts.mg,
          types: counts.it,
          regions: payload.regions.length,
          systems: payload.systems.length,
          stations: counts.st,
        };
      }
    }
  }

  const now = payload.releaseDate || new Date().toISOString();
  const upsertGroup = db.prepare(`
    INSERT INTO market_groups (market_group_id, parent_group_id, name, description, has_types, loaded, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(market_group_id) DO UPDATE SET
      parent_group_id = excluded.parent_group_id,
      name = excluded.name,
      description = excluded.description,
      has_types = excluded.has_types,
      loaded = 1,
      updated_at = excluded.updated_at
  `);
  const upsertType = db.prepare(`
    INSERT INTO item_types (type_id, name, market_group_id, volume, packaged_volume, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(type_id) DO UPDATE SET
      name = excluded.name,
      market_group_id = excluded.market_group_id,
      volume = excluded.volume,
      packaged_volume = excluded.packaged_volume,
      updated_at = excluded.updated_at
  `);
  const upsertSystem = db.prepare(`
    INSERT INTO solar_systems (system_id, security_status, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(system_id) DO UPDATE SET
      security_status = excluded.security_status,
      updated_at = excluded.updated_at
  `);
  const upsertStation = db.prepare(`
    INSERT INTO stations (location_id, name, reprocessing_efficiency, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(location_id) DO UPDATE SET
      name = excluded.name,
      reprocessing_efficiency = excluded.reprocessing_efficiency,
      updated_at = excluded.updated_at
  `);
  const insertRegion = db.prepare(`
    INSERT OR IGNORE INTO regions (region_id, name, hub_name, is_hub)
    VALUES (?, ?, NULL, 0)
  `);
  const upsertSetting = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  db.exec('BEGIN');
  try {
    for (const [id, parentId, name, desc, hasTypes] of payload.groups) {
      upsertGroup.run(id, parentId, name, desc, hasTypes, now);
    }
    for (const row of payload.types) {
      const [typeId, name, marketGroupId, vol = 0, pkgVol = null] = row;
      upsertType.run(typeId, name, marketGroupId, Number(vol) || 0, pkgVol != null ? Number(pkgVol) : null, now);
    }
    for (const [systemId, sec] of payload.systems) {
      upsertSystem.run(systemId, sec, now);
    }
    for (const [stationId, stationName, repro = 0.5] of stationList) {
      upsertStation.run(stationId, stationName, Number(repro) || 0.5, now);
    }
    for (const [regionId, name] of payload.regions) {
      insertRegion.run(regionId, name);
    }
    // Clear stale route cache rows on SDE build upgrade so fresh SDE stargate routing takes precedence
    db.prepare(`DELETE FROM system_routes`).run();
    if (payload.buildNumber) {
      upsertSetting.run('sde_market_build', buildTag);
    }
    if (payload.releaseDate) {
      upsertSetting.run('sde_market_release_date', payload.releaseDate);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  marketGroupChildrenCache = null;

  return {
    seeded: true,
    buildNumber: payload.buildNumber,
    groups: payload.groups.length,
    types: payload.types.length,
    regions: payload.regions.length,
    systems: payload.systems.length,
    stations: stationList.length,
  };
}

export function closeDb(): void {
  marketGroupChildrenCache = null;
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

function hasAnyExcludeFlag(flags?: ExcludeFlags): boolean {
  if (!flags) return false;
  return Boolean(
    flags.nullsec || flags.lowsec || flags.highsec || flags.npcStations || flags.playerStations,
  );
}

interface SnapshotOrderQuoteRow {
  region_id: number;
  is_buy: number;
  price: number;
  volume_remain: number;
  system_id: number;
  security_status: number | null;
  is_player_structure: number;
  fetched_at: string;
}

function aggregateFilteredOrderRows(
  rows: SnapshotOrderQuoteRow[],
  flags: ExcludeFlags,
): {
  sellMin: number | null;
  sellVolume: number;
  sellCount: number;
  sellMinSystemId: number | null;
  sellMinSecurity: number | null;
  buyMax: number | null;
  buyVolume: number;
  buyCount: number;
  buyMaxSystemId: number | null;
  buyMaxSecurity: number | null;
  fetchedAt: string | undefined;
} {
  let sellMin: number | null = null;
  let sellVolume = 0;
  let sellCount = 0;
  let sellMinSystemId: number | null = null;
  let sellMinSecurity: number | null = null;
  let buyMax: number | null = null;
  let buyVolume = 0;
  let buyCount = 0;
  let buyMaxSystemId: number | null = null;
  let buyMaxSecurity: number | null = null;
  let fetchedAt: string | undefined;

  for (const r of rows) {
    if (!fetchedAt || r.fetched_at > fetchedAt) fetchedAt = r.fetched_at;
    const sec = r.security_status != null ? Number(r.security_status) : null;
    if (isOrderExcluded(sec, r.is_player_structure === 1, flags)) continue;
    const price = Number(r.price);
    const vol = Number(r.volume_remain ?? 0);
    if (!Number.isFinite(price) || price <= 0) continue;

    if (r.is_buy === 1) {
      buyCount++;
      buyVolume += vol;
      if (buyMax == null || price > buyMax) {
        buyMax = price;
        buyMaxSystemId = r.system_id > 0 ? Number(r.system_id) : null;
        buyMaxSecurity = sec;
      }
    } else {
      sellCount++;
      sellVolume += vol;
      if (sellMin == null || price < sellMin) {
        sellMin = price;
        sellMinSystemId = r.system_id > 0 ? Number(r.system_id) : null;
        sellMinSecurity = sec;
      }
    }
  }

  return {
    sellMin,
    sellVolume,
    sellCount,
    sellMinSystemId,
    sellMinSecurity,
    buyMax,
    buyVolume,
    buyCount,
    buyMaxSystemId,
    buyMaxSecurity,
    fetchedAt,
  };
}

export function getRegionPriceQuoteForRegion(
  typeId: number,
  region: RegionInfo,
  excludeFlags: ExcludeFlags = DEFAULT_EXCLUDE_FLAGS,
): RegionPriceQuote {
  const db = getDb();
  const latest = db
    .prepare(
      `SELECT MAX(fetched_at) AS max_fetched
       FROM order_snapshots
       WHERE region_id = ? AND type_id = ?`,
    )
    .get(region.regionId, typeId) as { max_fetched: string | null } | undefined;

  if (!latest?.max_fetched) {
    return {
      regionId: region.regionId,
      regionName: region.name,
      hubName: region.hubName,
      isHub: region.isHub,
      sellMin: null,
      sellVolume: 0,
      sellCount: 0,
      sellMinSystemId: null,
      sellMinSecurity: null,
      buyMax: null,
      buyVolume: 0,
      buyCount: 0,
      buyMaxSystemId: null,
      buyMaxSecurity: null,
    };
  }

  const rows = db
    .prepare(
      `SELECT
         o.region_id,
         o.is_buy,
         o.price,
         o.volume_remain,
         o.system_id,
         COALESCE(o.security_status, ss.security_status) AS security_status,
         o.is_player_structure,
         o.fetched_at
       FROM order_snapshots o
       LEFT JOIN solar_systems ss ON ss.system_id = o.system_id
       WHERE o.region_id = ? AND o.type_id = ? AND o.fetched_at = ?`,
    )
    .all(region.regionId, typeId, latest.max_fetched) as unknown as SnapshotOrderQuoteRow[];

  const agg = aggregateFilteredOrderRows(rows, excludeFlags);
  return {
    regionId: region.regionId,
    regionName: region.name,
    hubName: region.hubName,
    isHub: region.isHub,
    ...agg,
    fetchedAt: agg.fetchedAt ?? latest.max_fetched,
  };
}

export function getRegionPriceQuotes(
  typeId: number,
  excludeFlags: ExcludeFlags = DEFAULT_EXCLUDE_FLAGS,
): RegionPriceQuote[] {
  const db = getDb();
  const baseRows = db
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

  // Load latest order_snapshots per region for this item so ExcludeFlags and best-order system IDs are always accurate
  const snapRows = db
    .prepare(
      `SELECT
         o.region_id,
         o.is_buy,
         o.price,
         o.volume_remain,
         o.system_id,
         COALESCE(o.security_status, ss.security_status) AS security_status,
         o.is_player_structure,
         o.fetched_at
       FROM order_snapshots o
       JOIN (
         SELECT region_id, MAX(fetched_at) AS max_fetched
         FROM order_snapshots
         WHERE type_id = ? AND region_id >= 10000000 AND region_id < 11000000
         GROUP BY region_id
       ) latest ON latest.region_id = o.region_id AND latest.max_fetched = o.fetched_at
       LEFT JOIN solar_systems ss ON ss.system_id = o.system_id
       WHERE o.type_id = ?`,
    )
    .all(typeId, typeId) as unknown as SnapshotOrderQuoteRow[];

  const snapsByRegion = new Map<number, SnapshotOrderQuoteRow[]>();
  for (const row of snapRows) {
    let list = snapsByRegion.get(row.region_id);
    if (!list) {
      list = [];
      snapsByRegion.set(row.region_id, list);
    }
    list.push(row);
  }

  const anyExclude = hasAnyExcludeFlag(excludeFlags);
  const resultByRegion = new Map<number, RegionPriceQuote>();

  for (const r of baseRows) {
    const regionSnaps = snapsByRegion.get(r.region_id);
    if (regionSnaps && regionSnaps.length > 0) {
      const agg = aggregateFilteredOrderRows(regionSnaps, excludeFlags);
      resultByRegion.set(r.region_id, {
        regionId: r.region_id,
        regionName: r.region_name,
        hubName: r.hub_name ?? undefined,
        isHub: r.is_hub === 1,
        ...agg,
        fetchedAt: r.fetched_at || agg.fetchedAt,
      });
    } else if (!anyExclude || (r.sell_count === 0 && r.buy_count === 0)) {
      resultByRegion.set(r.region_id, {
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
      });
    }
  }

  // Also include any regions that have order_snapshots (e.g. from individual market sync) even if not yet in region_price_quotes
  const missingRegionIds = Array.from(snapsByRegion.keys()).filter((rid) => !resultByRegion.has(rid));
  if (missingRegionIds.length > 0) {
    const regionMeta = new Map(getRegions().map((reg) => [reg.regionId, reg]));
    for (const rid of missingRegionIds) {
      const reg = regionMeta.get(rid);
      if (!reg) continue;
      const agg = aggregateFilteredOrderRows(snapsByRegion.get(rid)!, excludeFlags);
      resultByRegion.set(rid, {
        regionId: reg.regionId,
        regionName: reg.name,
        hubName: reg.hubName,
        isHub: reg.isHub,
        ...agg,
      });
    }
  }

  return Array.from(resultByRegion.values()).sort((a, b) => {
    if (Boolean(a.isHub) !== Boolean(b.isHub)) return a.isHub ? -1 : 1;
    return a.regionName.localeCompare(b.regionName);
  });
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
        s.id, s.name, s.created_at, s.started_at, s.payout_rate,
        s.orca_tax_rate, s.orca_tax_excluded_pilots, s.orca_tax_paid_pilots,
        s.price_region_id, s.status, s.frozen_at,
        CASE WHEN s.frozen_prices IS NOT NULL THEN 1 ELSE 0 END AS has_frozen_prices,
        s.notes, s.compressed_items, s.auto_compress,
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
    let orcaTaxExcludedPilots: string[] = [];
    try {
      const parsed = JSON.parse(String(r.orca_tax_excluded_pilots ?? '[]'));
      if (Array.isArray(parsed)) orcaTaxExcludedPilots = parsed.map(String);
    } catch {
      orcaTaxExcludedPilots = [];
    }
    let orcaTaxPaidPilots: string[] = [];
    try {
      const parsed = JSON.parse(String(r.orca_tax_paid_pilots ?? '[]'));
      if (Array.isArray(parsed)) orcaTaxPaidPilots = parsed.map(String);
    } catch {
      orcaTaxPaidPilots = [];
    }
    const rawOrcaRate = Number(r.orca_tax_rate ?? 10);
    return {
      id: String(r.id),
      name: String(r.name),
      createdAt: String(r.created_at),
      startedAt: String(r.started_at),
      payoutRate: Number(r.payout_rate),
      orcaTaxRate: Number.isFinite(rawOrcaRate) ? Math.max(0, Math.min(10, rawOrcaRate)) : 10,
      orcaTaxExcludedPilots,
      orcaTaxPaidPilots,
      priceRegionId: Number(r.price_region_id),
      status: r.status === 'archived' ? 'archived' : 'active',
      frozenAt: r.frozen_at ? String(r.frozen_at) : null,
      hasFrozenPrices: Boolean(r.has_frozen_prices),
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
      LEFT JOIN item_types t ON t.name COLLATE NOCASE = e.item_name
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

export function clearSessionFrozenPrices(sessionId: string): void {
  const db = getDb();
  db.prepare(`
    UPDATE fleet_sessions
    SET frozen_at = NULL,
        frozen_prices = NULL,
        frozen_compressed_prices = NULL
    WHERE id = ?
  `).run(sessionId);
}

export function createSession(input: {
  name: string;
  payoutRate?: number;
  orcaTaxRate?: number;
  priceRegionId?: number;
  notes?: string;
}): FleetSession {
  const db = getDb();
  const settings = getSettings();
  const id = crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();
  const payoutRate = input.payoutRate ?? settings.defaultPayoutRate ?? 90;
  const orcaTaxRate =
    typeof input.orcaTaxRate === 'number' && Number.isFinite(input.orcaTaxRate)
      ? Math.max(0, Math.min(10, input.orcaTaxRate))
      : 10;
  const priceRegionId = input.priceRegionId ?? settings.defaultRegionId ?? 10000002;
  const notes = input.notes ?? '';

  // Auto-freeze all previously active sessions so their payout prices stay locked in history
  const activeRows = db
    .prepare(`SELECT id, frozen_prices FROM fleet_sessions WHERE status = 'active'`)
    .all() as Array<{ id: string; frozen_prices: string | null }>;
  for (const r of activeRows) {
    if (r.frozen_prices == null) {
      freezeSessionPrices(String(r.id), now);
    } else {
      db.prepare(`UPDATE fleet_sessions SET status = 'archived' WHERE id = ?`).run(String(r.id));
    }
  }

  db.prepare(`
    INSERT INTO fleet_sessions (id, name, created_at, started_at, payout_rate, orca_tax_rate, orca_tax_excluded_pilots, orca_tax_paid_pilots, price_region_id, status, notes, compressed_items, auto_compress, frozen_at, frozen_prices, frozen_compressed_prices)
    VALUES (?, ?, ?, ?, ?, ?, '[]', '[]', ?, 'active', ?, '[]', 0, NULL, NULL, NULL)
  `).run(id, input.name.trim(), now, now, payoutRate, orcaTaxRate, priceRegionId, notes);

  updateSettings({ activeSessionId: id });
  return {
    id,
    name: input.name.trim(),
    createdAt: now,
    startedAt: now,
    payoutRate,
    orcaTaxRate,
    orcaTaxExcludedPilots: [],
    orcaTaxPaidPilots: [],
    priceRegionId,
    status: 'active',
    frozenAt: null,
    hasFrozenPrices: false,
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
  patch: Partial<
    Pick<
      FleetSession,
      | 'name'
      | 'payoutRate'
      | 'orcaTaxRate'
      | 'orcaTaxExcludedPilots'
      | 'orcaTaxPaidPilots'
      | 'priceRegionId'
      | 'status'
      | 'notes'
      | 'compressedItems'
      | 'autoCompress'
    >
  > & { useLivePrices?: boolean },
): FleetSession | null {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id, status, frozen_prices FROM fleet_sessions WHERE id = ?`)
    .get(id) as { id: string; status: string; frozen_prices: string | null } | undefined;
  if (!existing) return null;

  const nextStatus = patch.status !== undefined ? (patch.status === 'archived' ? 'archived' : 'active') : existing.status;

  // Only capture live prices when archiving a session that doesn't already hold frozen prices
  if (patch.status === 'archived') {
    if (existing.frozen_prices == null) {
      freezeSessionPrices(id);
    } else {
      db.prepare(`UPDATE fleet_sessions SET status = 'archived' WHERE id = ?`).run(id);
    }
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
  if (patch.orcaTaxRate !== undefined && nextStatus !== 'archived') {
    fields.push('orca_tax_rate = ?');
    values.push(Math.max(0, Math.min(10, Number(patch.orcaTaxRate))));
  }
  if (Array.isArray(patch.orcaTaxExcludedPilots) && nextStatus !== 'archived') {
    const cleanPilots = Array.from(
      new Set(patch.orcaTaxExcludedPilots.map((p) => String(p).trim()).filter(Boolean)),
    );
    fields.push('orca_tax_excluded_pilots = ?');
    values.push(JSON.stringify(cleanPilots));
  }
  if (Array.isArray(patch.orcaTaxPaidPilots)) {
    const cleanPaidPilots = Array.from(
      new Set(patch.orcaTaxPaidPilots.map((p) => String(p).trim()).filter(Boolean)),
    );
    fields.push('orca_tax_paid_pilots = ?');
    values.push(JSON.stringify(cleanPaidPilots));
  }
  if (patch.priceRegionId !== undefined && nextStatus !== 'archived') {
    fields.push('price_region_id = ?');
    values.push(Number(patch.priceRegionId));
  }
  // Unlocking keeps frozen prices intact until the user explicitly requests live prices via button
  if (patch.status === 'active') {
    fields.push('status = ?');
    values.push('active');
  }
  if (patch.useLivePrices === true && nextStatus !== 'archived') {
    fields.push('frozen_at = NULL', 'frozen_prices = NULL', 'frozen_compressed_prices = NULL');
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
      LEFT JOIN item_types t ON t.name COLLATE NOCASE = e.item_name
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

  // Always honor frozen prices whenever present — even after unlocking — until explicitly cleared via button
  const frozenRow = db
    .prepare(`SELECT frozen_prices, frozen_compressed_prices FROM fleet_sessions WHERE id = ?`)
    .get(id) as { frozen_prices: string | null; frozen_compressed_prices: string | null } | undefined;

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

    const bestBuy = maxPositive(
      orders
        .filter((o) => !isOrderExcluded(o.security_status, o.is_player_structure === 1, excludeFlags))
        .map((o) => o.price),
    );
    if (bestBuy !== null) {
      return {
        itemName,
        typeId,
        regionId,
        unitPrice: bestBuy,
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
    marketGroupChildrenCache = null;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

let marketGroupChildrenCache: Map<number, number[]> | null = null;

function getMarketGroupChildrenMap(): Map<number, number[]> {
  if (marketGroupChildrenCache) return marketGroupChildrenCache;
  const db = getDb();
  const rows = db
    .prepare(`SELECT market_group_id, parent_group_id FROM market_groups`)
    .all() as Array<{ market_group_id: number; parent_group_id: number | null }>;
  const map = new Map<number, number[]>();
  for (const g of rows) {
    if (g.parent_group_id != null) {
      let list = map.get(g.parent_group_id);
      if (!list) {
        list = [];
        map.set(g.parent_group_id, list);
      }
      list.push(g.market_group_id);
    }
  }
  marketGroupChildrenCache = map;
  return map;
}

export function listMarketGroups(): MarketGroup[] {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT
        g.market_group_id, g.parent_group_id, g.name, g.description, g.has_types, g.loaded,
        COALESCE(cc.child_count, 0) AS child_count,
        COALESCE(tc.type_count, 0) AS type_count
      FROM market_groups g
      LEFT JOIN (
        SELECT parent_group_id, COUNT(*) AS child_count
        FROM market_groups
        WHERE parent_group_id IS NOT NULL
        GROUP BY parent_group_id
      ) cc ON cc.parent_group_id = g.market_group_id
      LEFT JOIN (
        SELECT market_group_id, COUNT(*) AS type_count
        FROM item_types
        WHERE market_group_id IS NOT NULL
        GROUP BY market_group_id
      ) tc ON tc.market_group_id = g.market_group_id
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
  const childrenMap = getMarketGroupChildrenMap();
  const result: number[] = [];
  const queue = [rootGroupId];
  const seen = new Set<number>();
  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    for (const childId of childrenMap.get(id) ?? []) {
      queue.push(childId);
    }
  }
  return result;
}

/**
 * Batch-enriches up to 500 market items in O(1) SQL queries instead of O(N) per-item queries.
 */
function enrichMarketItemsBatch(
  rows: Array<{
    type_id: number;
    name: string;
    market_group_id: number | null;
    group_name: string | null;
    volume?: number | null;
    packaged_volume?: number | null;
  }>,
  regionId: number,
  excludeFlags: ExcludeFlags,
): MarketItem[] {
  if (rows.length === 0) return [];
  const db = getDb();
  const typeIds = rows.map((r) => r.type_id);

  const cutoff30 = new Date();
  cutoff30.setUTCDate(cutoff30.getUTCDate() - 30);
  const cutoff30Date = cutoff30.toISOString().slice(0, 10);
  const cutoff30Iso = cutoff30.toISOString();

  // 1. Batch-load recent price_history rows (last 30 days)
  const histByType = new Map<number, Map<string, { date: string; average: number; volume: number }>>();
  for (let i = 0; i < typeIds.length; i += 400) {
    const chunk = typeIds.slice(i, i + 400);
    const hRows = db
      .prepare(`
        SELECT type_id, date, average, volume
        FROM price_history
        WHERE region_id = ? AND type_id IN (${chunk.map(() => '?').join(',')}) AND date >= ?
      `)
      .all(regionId, ...chunk, cutoff30Date) as Array<{
      type_id: number;
      date: string;
      average: number;
      volume: number;
    }>;
    for (const h of hRows) {
      let byDate = histByType.get(h.type_id);
      if (!byDate) {
        byDate = new Map();
        histByType.set(h.type_id, byDate);
      }
      byDate.set(h.date, { date: h.date, average: h.average, volume: h.volume });
    }
  }

  // 2. Batch-load live daily fallback points from order_snapshots (last 30 days)
  for (let i = 0; i < typeIds.length; i += 400) {
    const chunk = typeIds.slice(i, i + 400);
    const liveRows = db
      .prepare(`
        SELECT
          type_id,
          substr(fetched_at, 1, 10) AS day,
          fetched_at,
          MIN(CASE WHEN is_buy = 0 THEN price END) AS sell_min,
          MAX(CASE WHEN is_buy = 1 THEN price END) AS buy_max,
          SUM(volume_remain) AS total_vol
        FROM order_snapshots
        WHERE region_id = ? AND type_id IN (${chunk.map(() => '?').join(',')}) AND fetched_at >= ?
        GROUP BY type_id, day, fetched_at
      `)
      .all(regionId, ...chunk, cutoff30Iso) as Array<{
      type_id: number;
      day: string;
      fetched_at: string;
      sell_min: number | null;
      buy_max: number | null;
      total_vol: number | null;
    }>;

    const liveAcc = new Map<string, { typeId: number; day: string; sum: number; cnt: number; maxVol: number }>();
    for (const r of liveRows) {
      const sell = r.sell_min != null && r.sell_min > 0 ? Number(r.sell_min) : null;
      const buy = r.buy_max != null && r.buy_max > 0 ? Number(r.buy_max) : null;
      const mid = sell != null && buy != null ? (sell + buy) / 2 : (sell ?? buy);
      if (mid == null || !Number.isFinite(mid) || mid <= 0) continue;
      const key = `${r.type_id}:${r.day}`;
      let b = liveAcc.get(key);
      if (!b) {
        b = { typeId: r.type_id, day: r.day, sum: 0, cnt: 0, maxVol: 0 };
        liveAcc.set(key, b);
      }
      b.sum += mid;
      b.cnt += 1;
      const vol = Number(r.total_vol ?? 0);
      if (vol > b.maxVol) b.maxVol = vol;
    }

    for (const b of liveAcc.values()) {
      let byDate = histByType.get(b.typeId);
      if (!byDate) {
        byDate = new Map();
        histByType.set(b.typeId, byDate);
      }
      if (!byDate.has(b.day)) {
        byDate.set(b.day, { date: b.day, average: b.sum / b.cnt, volume: b.maxVol });
      }
    }
  }

  // 3. Batch-load latest order_snapshots per type_id using a single CTE
  const latestMap = new Map<
    number,
    { lastSnapshotAt: string; sellMin: number | null; buyMax: number | null; orderCount: number }
  >();
  for (let i = 0; i < typeIds.length; i += 400) {
    const chunk = typeIds.slice(i, i + 400);
    const snapRows = db
      .prepare(`
        WITH latest AS (
          SELECT type_id, MAX(fetched_at) AS max_at
          FROM order_snapshots
          WHERE region_id = ? AND type_id IN (${chunk.map(() => '?').join(',')})
          GROUP BY type_id
        )
        SELECT o.type_id, o.fetched_at, o.is_buy, o.price, o.security_status, o.is_player_structure
        FROM order_snapshots o
        JOIN latest l ON l.type_id = o.type_id AND l.max_at = o.fetched_at
        WHERE o.region_id = ?
      `)
      .all(regionId, ...chunk, regionId) as Array<{
      type_id: number;
      fetched_at: string;
      is_buy: number;
      price: number;
      security_status: number | null;
      is_player_structure: number;
    }>;

    for (const o of snapRows) {
      let agg = latestMap.get(o.type_id);
      if (!agg) {
        agg = { lastSnapshotAt: o.fetched_at, sellMin: null, buyMax: null, orderCount: 0 };
        latestMap.set(o.type_id, agg);
      }
      if (isOrderExcluded(o.security_status, o.is_player_structure === 1, excludeFlags)) continue;
      agg.orderCount += 1;
      if (o.is_buy === 0) {
        if (agg.sellMin === null || o.price < agg.sellMin) agg.sellMin = o.price;
      } else {
        if (agg.buyMax === null || o.price > agg.buyMax) agg.buyMax = o.price;
      }
    }
  }

  const avgOf = (slice: Array<{ average: number }>) =>
    slice.length === 0 ? null : slice.reduce((acc, h) => acc + h.average, 0) / slice.length;

  return rows.map((r) => {
    const byDate = histByType.get(r.type_id);
    const hist = byDate
      ? Array.from(byDate.values())
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 30)
      : [];
    const snap = latestMap.get(r.type_id);
    return {
      typeId: r.type_id,
      name: r.name,
      marketGroupId: r.market_group_id,
      groupName: r.group_name ?? undefined,
      volume: r.volume != null && Number(r.volume) > 0 ? Number(r.volume) : null,
      packagedVolume:
        r.packaged_volume != null && Number(r.packaged_volume) > 0 ? Number(r.packaged_volume) : null,
      latestAvg: hist[0]?.average ?? null,
      avg5d: avgOf(hist.slice(0, 5)),
      avg15d: avgOf(hist.slice(0, 15)),
      avg30d: avgOf(hist),
      median5d: calcMedian(hist.slice(0, 5).map((h) => h.average)),
      median30d: calcMedian(hist.map((h) => h.average)),
      latestVolume: hist[0]?.volume ?? null,
      historyDays: hist.length,
      lastHistoryDate: hist[0]?.date ?? null,
      lastSnapshotAt: snap?.lastSnapshotAt ?? null,
      sellMin: snap?.sellMin ?? null,
      buyMax: snap?.buyMax ?? null,
      orderCount: snap?.orderCount ?? 0,
    };
  });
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
  const limit = Math.min(Math.max(params.limit ?? 200, 1), 500);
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
      SELECT t.type_id, t.name, t.market_group_id, t.volume, t.packaged_volume, g.name AS group_name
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
    volume: number | null;
    packaged_volume: number | null;
    group_name: string | null;
  }>;

  const items = enrichMarketItemsBatch(rows, params.regionId, params.excludeFlags);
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
      SELECT t.type_id, t.name, t.market_group_id, t.volume, t.packaged_volume, g.name AS group_name
      FROM item_types t
      LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
      WHERE t.type_id = ?
    `)
    .get(typeId) as
    | {
        type_id: number;
        name: string;
        market_group_id: number | null;
        volume: number | null;
        packaged_volume: number | null;
        group_name: string | null;
      }
    | undefined;
  if (!row) return null;
  return enrichMarketItemsBatch([row], regionId, excludeFlags)[0] ?? null;
}

export function enrichMarketItem(
  typeId: number,
  name: string,
  marketGroupId: number | null,
  groupName: string | undefined,
  regionId: number,
  excludeFlags: ExcludeFlags,
): MarketItem {
  return enrichMarketItemsBatch(
    [{ type_id: typeId, name, market_group_id: marketGroupId, group_name: groupName ?? null }],
    regionId,
    excludeFlags,
  )[0];
}

export interface RefineryDbPriceQuote {
  name: string;
  typeId: number | null;
  buyMax: number | null;
  sellMin: number | null;
  avg5d: number | null;
  avg30d: number | null;
  latestAvg: number | null;
  lastSnapshotAt: string | null;
  lastHistoryDate: string | null;
}

export function getRefineryMarketPrices(params: {
  items: Array<{ name: string; typeId?: number | null }>;
  regionId: number;
  excludeFlags: ExcludeFlags;
}): Record<string, RefineryDbPriceQuote> {
  const db = getDb();
  const dedup = new Map<string, { name: string; typeId: number | null }>();
  for (const it of params.items) {
    const clean = it.name.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    const tid = typeof it.typeId === 'number' && Number.isInteger(it.typeId) && it.typeId > 0 ? it.typeId : null;
    if (!dedup.has(lower)) {
      dedup.set(lower, { name: clean, typeId: tid });
    } else if (tid != null && dedup.get(lower)!.typeId == null) {
      dedup.get(lower)!.typeId = tid;
    }
  }
  if (dedup.size === 0) return {};

  const lowerNames = Array.from(dedup.keys());
  const placeholders = lowerNames.map(() => '?').join(',');
  const dbRows = db
    .prepare(`
      SELECT t.type_id, t.name, t.market_group_id, g.name AS group_name
      FROM item_types t
      LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
      WHERE t.name COLLATE NOCASE IN (${placeholders})
    `)
    .all(...lowerNames) as Array<{
    type_id: number;
    name: string;
    market_group_id: number | null;
    group_name: string | null;
  }>;

  const matchedByLower = new Map<
    string,
    { type_id: number; name: string; market_group_id: number | null; group_name: string | null }
  >();
  for (const r of dbRows) {
    matchedByLower.set(r.name.toLowerCase(), r);
  }

  // Also include entries that have a known static typeId even if not yet present in item_types
  const batchInput: Array<{
    type_id: number;
    name: string;
    market_group_id: number | null;
    group_name: string | null;
  }> = [];
  const seenTypeIds = new Set<number>();

  for (const [lower, req] of dedup.entries()) {
    const existing = matchedByLower.get(lower);
    if (existing) {
      if (!seenTypeIds.has(existing.type_id)) {
        seenTypeIds.add(existing.type_id);
        batchInput.push(existing);
      }
    } else if (req.typeId != null && !seenTypeIds.has(req.typeId)) {
      seenTypeIds.add(req.typeId);
      batchInput.push({
        type_id: req.typeId,
        name: req.name,
        market_group_id: null,
        group_name: null,
      });
    }
  }

  const enriched =
    batchInput.length > 0
      ? enrichMarketItemsBatch(batchInput, params.regionId, params.excludeFlags)
      : [];
  const enrichedByTypeId = new Map<number, MarketItem>();
  for (const item of enriched) {
    enrichedByTypeId.set(item.typeId, item);
  }

  const result: Record<string, RefineryDbPriceQuote> = {};
  for (const [lower, req] of dedup.entries()) {
    const dbMatch = matchedByLower.get(lower);
    const resolvedTypeId = dbMatch?.type_id ?? req.typeId ?? null;
    const item = resolvedTypeId != null ? enrichedByTypeId.get(resolvedTypeId) : undefined;
    result[lower] = {
      name: req.name,
      typeId: resolvedTypeId,
      buyMax: item?.buyMax ?? null,
      sellMin: item?.sellMin ?? null,
      avg5d: item?.avg5d ?? null,
      avg30d: item?.avg30d ?? null,
      latestAvg: item?.latestAvg ?? null,
      lastSnapshotAt: item?.lastSnapshotAt ?? null,
      lastHistoryDate: item?.lastHistoryDate ?? null,
    };
  }
  return result;
}

export function getMarketPricesByTypeIds(params: {
  typeIds: number[];
  regionId: number;
  excludeFlags: ExcludeFlags;
}): Map<number, MarketItem> {
  const uniqueIds = Array.from(
    new Set(params.typeIds.filter((id) => Number.isInteger(id) && id > 0)),
  );
  if (uniqueIds.length === 0) return new Map();

  const db = getDb();
  const batchInput: Array<{
    type_id: number;
    name: string;
    market_group_id: number | null;
    group_name: string | null;
    volume?: number | null;
    packaged_volume?: number | null;
  }> = [];

  const found = new Set<number>();
  const chunkSize = 400;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = db
      .prepare(`
        SELECT t.type_id, t.name, t.market_group_id, g.name AS group_name, t.volume, t.packaged_volume
        FROM item_types t
        LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
        WHERE t.type_id IN (${placeholders})
      `)
      .all(...chunk) as Array<{
      type_id: number;
      name: string;
      market_group_id: number | null;
      group_name: string | null;
      volume: number | null;
      packaged_volume: number | null;
    }>;
    for (const r of rows) {
      found.add(r.type_id);
      batchInput.push(r);
    }
  }

  for (const tid of uniqueIds) {
    if (!found.has(tid)) {
      batchInput.push({
        type_id: tid,
        name: `Type #${tid}`,
        market_group_id: null,
        group_name: null,
        volume: null,
        packaged_volume: null,
      });
    }
  }

  const enriched = enrichMarketItemsBatch(batchInput, params.regionId, params.excludeFlags);
  const map = new Map<number, MarketItem>();
  for (const item of enriched) {
    map.set(item.typeId, item);
  }
  return map;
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

  return Array.from(byDay.entries()).map(([date, b]) => {
    const avg = b.mids.reduce((acc, v) => acc + v, 0) / b.mids.length;
    return {
      date,
      average: avg,
      highest: maxPositive(b.highs) ?? avg,
      lowest: minPositive(b.lows) ?? avg,
      volume: b.maxVol,
      orderCount: b.maxCount,
      source: 'live',
    };
  });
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
      sellMin: minPositive(sells),
      buyMax: maxPositive(buys),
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
  const sellMin = minPositive(sells);
  const buyMax = maxPositive(buys);

  const sellOrderVolumes = sellRows.map((o) => ({ price: o.price, volumeRemain: o.volume_remain }));
  const buyOrderVolumes = buyRows.map((o) => ({ price: o.price, volumeRemain: o.volume_remain }));

  const computeBand = (pct: number | null) => {
    const s = computeBandDepth(sellOrderVolumes, sellMin, 'sell', pct);
    const b = computeBandDepth(buyOrderVolumes, buyMax, 'buy', pct);
    return {
      sellVolume: s.volume,
      sellOrderCount: s.orderCount,
      buyVolume: b.volume,
      buyOrderCount: b.orderCount,
    };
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

// Re-export extracted Market Scanner database & query engine for clean module facade
export {
  getCachedRouteJumps,
  getCachedRouteJumpsMap,
  getScannerCandidateTypeIds,
  getScannerRegionScans,
  runArbitrageScanQuery,
  runLiquidityScanQuery,
  runShortageScanQuery,
  saveRegionBulkOrders,
  upsertRouteJumps,
} from './scannerDb.ts';


