export interface ExcludeFlags {
  nullsec: boolean;
  lowsec: boolean;
  highsec: boolean;
  npcStations: boolean;
  playerStations: boolean;
}

export interface AppSettings {
  watchPath: string;
  activeSessionId: string | null;
  defaultRegionId: number;
  defaultPayoutRate: number;
  excludeFlags: ExcludeFlags;
  watcherEnabled: boolean;
  updateRepo: string;
  hasUpdateToken: boolean;
}

export interface UpdateReleaseInfo {
  version: string;
  tagName: string;
  name: string;
  body: string;
  publishedAt: string | null;
  htmlUrl: string;
  portableDownloadUrl: string | null;
  updateDownloadUrl: string | null;
  updateAssetSize: number | null;
}

export interface UpdateStatus {
  appName: string;
  currentVersion: string;
  portable: boolean;
  repo: string;
  hasToken: boolean;
  updateAvailable: boolean;
  latestRelease: UpdateReleaseInfo | null;
  checkedAt: string | null;
  error: string | null;
}

export interface FleetSession {
  id: string;
  name: string;
  createdAt: string;
  startedAt: string;
  payoutRate: number;
  priceRegionId: number;
  status: 'active' | 'archived';
  frozenAt: string | null;
  notes: string;
  compressedItems: string[];
  autoCompress: boolean;
  entryCount: number;
  pilotCount: number;
  fileCount: number;
}

export interface SourceFile {
  id: string;
  sessionId: string;
  originalName: string;
  storedPath: string;
  importedAt: string;
  entryCount: number;
}

export interface LootEntry {
  id: string;
  sessionId: string;
  timestamp: string;
  characterName: string;
  characterId: number | null;
  itemName: string;
  typeId: number | null;
  itemGroup: string;
  quantity: number;
  sourceFile: string;
}

export interface SessionDetail {
  session: FleetSession;
  entries: LootEntry[];
  sourceFiles: SourceFile[];
  prices: Record<string, SessionItemPrice>;
  compressedPrices: Record<string, SessionItemPrice>;
}

export interface SessionItemPrice {
  itemName: string;
  typeId: number | null;
  regionId: number;
  unitPrice: number | null;
  source: 'history_avg' | 'order_buy' | 'order_sell' | 'none';
  updatedAt: string | null;
}

export interface WatcherStatus {
  enabled: boolean;
  watchPath: string;
  importedDir: string;
  exists: boolean;
  lastScanAt: string | null;
  lastMovedFile: string | null;
  lastError: string | null;
  pendingCount: number;
}

export interface RegionInfo {
  regionId: number;
  name: string;
  hubName?: string;
  isHub?: boolean;
}

export interface RegionPriceQuote {
  regionId: number;
  regionName: string;
  hubName?: string;
  isHub?: boolean;
  sellMin: number | null;
  sellVolume: number;
  sellCount: number;
  buyMax: number | null;
  buyVolume: number;
  buyCount: number;
  fetchedAt?: string;
  error?: string;
}

export interface MarketGroup {
  marketGroupId: number;
  parentGroupId: number | null;
  name: string;
  description: string;
  hasTypes: boolean;
  childCount: number;
  typeCount: number;
  loaded: boolean;
}

export interface MarketItem {
  typeId: number;
  name: string;
  marketGroupId: number | null;
  groupName?: string;
  latestAvg?: number | null;
  avg5d?: number | null;
  avg15d?: number | null;
  avg30d?: number | null;
  median5d?: number | null;
  median30d?: number | null;
  latestVolume?: number | null;
  historyDays?: number;
  lastHistoryDate?: string | null;
  lastSnapshotAt?: string | null;
  sellMin?: number | null;
  buyMax?: number | null;
  orderCount?: number;
}

export interface PriceHistoryPoint {
  date: string;
  average: number;
  highest: number;
  lowest: number;
  volume: number;
  orderCount: number;
  source?: 'history' | 'live';
}

export interface OrderSnapshotPoint {
  fetchedAt: string;
  sellMin: number | null;
  buyMax: number | null;
  sellAvg: number | null;
  buyAvg: number | null;
  orderCount: number;
  totalVolume: number;
}

export interface OrderBookEntry {
  price: number;
  volumeRemain: number;
  locationId: number;
  stationName: string;
  systemId: number;
  securityStatus: number | null;
  isPlayerStructure: boolean;
  isBuy: boolean;
}

export interface MarketItemDetail {
  item: MarketItem;
  regionId: number;
  history: PriceHistoryPoint[];
  snapshots: OrderSnapshotPoint[];
  topSellOrders: OrderBookEntry[];
  topBuyOrders: OrderBookEntry[];
  filteredSummary: {
    sellMin: number | null;
    buyMax: number | null;
    orderCount: number;
    excludedCount: number;
    totalCount: number;
    lastFetchedAt: string | null;
  };
}

export interface SyncEstimate {
  totalItems: number;
  historyRequestsNeeded: number;
  orderRequestsNeeded: number;
  skippedCached: number;
  skippedHistory?: number;
  skippedOrders?: number;
  ordersWithinRule?: number;
  historyWithinRule?: number;
  ruleWarnings?: string[];
  totalRequests: number;
  warningLevel: 'none' | 'warn' | 'high';
  message: string;
}

export const MARKET_ORDERS_TTL_MS = 5 * 60 * 1000;
export const MARKET_HISTORY_TTL_MS = 24 * 60 * 60 * 1000;

export interface SyncJobStatus {
  running: boolean;
  total: number;
  completed: number;
  skipped: number;
  failed: number;
  currentItem: string;
  errorLimitRemain: number | null;
  errorLimitReset: number | null;
  lastError: string | null;
  finishedAt: string | null;
}

export interface EsiStats {
  errorLimitRemain: number | null;
  errorLimitReset: number | null;
  groupsLoaded: number;
  typesLoaded: number;
  historyRows: number;
  snapshotRows: number;
  lastGroupSync: string | null;
}

export type ServerEvent =
  | { type: 'watcher_update'; status: WatcherStatus }
  | { type: 'log_imported'; sessionId: string; fileName: string; storedPath: string; added: number; duplicates: number }
  | { type: 'sessions_changed' }
  | { type: 'sync_progress'; status: SyncJobStatus }
  | { type: 'toast'; level: 'info' | 'success' | 'warn' | 'error'; message: string };
