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
  orcaTaxRate: number;
  orcaTaxExcludedPilots: string[];
  orcaTaxPaidPilots: string[];
  priceRegionId: number;
  status: 'active' | 'archived';
  frozenAt: string | null;
  hasFrozenPrices: boolean;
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
  sellMinSystemId?: number | null;
  sellMinSecurity?: number | null;
  buyMax: number | null;
  buyVolume: number;
  buyCount: number;
  buyMaxSystemId?: number | null;
  buyMaxSecurity?: number | null;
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
  volume?: number | null;
  packagedVolume?: number | null;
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

export interface MarketDepthBand {
  sellVolume: number;
  sellOrderCount: number;
  buyVolume: number;
  buyOrderCount: number;
}

export interface MarketDepthSummary {
  sellMin: number | null;
  buyMax: number | null;
  bands: {
    pct2: MarketDepthBand;
    pct5: MarketDepthBand;
    pct10: MarketDepthBand;
    all: MarketDepthBand;
  };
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
  marketDepth?: MarketDepthSummary;
  syncMeta?: {
    ordersFetchedAt: string | null;
    historyFetchedAt: string | null;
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

export type RouteFlag = 'secure' | 'shortest';
export type ScannerBandKey = 'pct2' | 'pct5' | 'pct10' | 'all';
export type ScannerDays = 7 | 14;

export interface ScannerFeeConfig {
  salesTaxPct: number;
  brokerFeePct: number;
}

export interface EsiBudgetStatus {
  windowSeconds: number;
  totalLimitPerMin: number;
  manualReservedPerMin: number;
  manualMinSingleItemOps: number;
  scannerCapPerMin: number;
  manualUsedLastMin: number;
  scannerUsedLastMin: number;
  manualAvailableNow: number;
  scannerAvailableNow: number;
  historyLimitPerMin: number;
  historyUsedLastMin: number;
  errorLimitRemain: number | null;
  errorLimitReset: number | null;
  scannerPausedByErrorLimit: boolean;
}

export interface ScannerRegionScanInfo {
  regionId: number;
  regionName: string;
  hubName?: string;
  isHub?: boolean;
  scannedAt: string | null;
  orderCount: number;
  itemCount: number;
  pages: number;
  fresh: boolean;
}

export interface ScannerJobStatus {
  running: boolean;
  kind: 'idle' | 'bulk_orders' | 'history_sync' | 'routes';
  label: string;
  total: number;
  completed: number;
  failed: number;
  currentDetail: string;
  lastError: string | null;
  finishedAt: string | null;
  budget: EsiBudgetStatus;
}

export interface LiquidityScanResult {
  typeId: number;
  itemName: string;
  groupName?: string;
  regionId: number;
  regionName: string;
  sellMin: number | null;
  buyMax: number | null;
  grossSpreadPct: number | null;
  netMarginPct: number | null;
  netProfitPerUnit: number | null;
  dailyVolume: number;
  dailyIskVolume: number;
  avgPrice: number;
  activeDays: number;
  bandSellVolume: number;
  bandBuyVolume: number;
  bandSellOrders: number;
  bandBuyOrders: number;
  sellLiquidity: number | null;
  buyLiquidity: number | null;
  sellTurnoverDays: number | null;
  buyTurnoverDays: number | null;
  source: 'bulk' | 'snapshot';
  scannedAt: string | null;
}

export interface ShortageScanResult {
  typeId: number;
  itemName: string;
  groupName?: string;
  regionId: number;
  regionName: string;
  sellMin: number | null;
  buyMax: number | null;
  medianPrice: number | null;
  pricePremiumPct: number | null;
  dailyVolume: number;
  dailyIskVolume: number;
  bandSellVolume: number;
  totalSellVolume: number;
  sellOrderCount: number;
  sellTurnoverDays: number | null;
  stockout: boolean;
  refRegionId: number | null;
  refRegionName: string | null;
  refSellMin: number | null;
  importNetMarginPct: number | null;
  importNetProfitPerUnit: number | null;
  shortageReason: 'stockout' | 'low_supply' | 'price_spike';
  source: 'bulk' | 'snapshot';
}

export interface ArbitrageScanResult {
  id: string;
  typeId: number;
  itemName: string;
  groupName?: string;
  mode: 'instant' | 'listing';
  buyRegionId: number;
  buyRegionName: string;
  buyLocationId: number;
  buyStationName: string;
  buySystemId: number;
  buySecurity: number | null;
  buyPrice: number;
  buyAvailableQty: number;
  sellRegionId: number;
  sellRegionName: string;
  sellLocationId: number;
  sellStationName: string;
  sellSystemId: number;
  sellSecurity: number | null;
  sellPrice: number;
  sellDemandQty: number;
  tradableQty: number;
  grossMarginPct: number;
  netMarginPct: number;
  netProfitPerUnit: number;
  totalNetProfit: number;
  totalCapital: number;
  jumps: number | null;
  routeFlag: RouteFlag;
  sameRegion: boolean;
  dailyVolumeDest: number | null;
  unitVolumeM3?: number | null;
  totalVolumeM3?: number | null;
  iskPerM3?: number | null;
}

export type IndustryActivity = 'manufacturing' | 'reaction';

export interface IndustryBlueprintSummary {
  blueprintTypeId: number;
  blueprintName: string;
  activity: IndustryActivity;
  productTypeId: number;
  productName: string;
  productQty: number;
  baseTimeSec: number;
  groupName: string;
  materialCount: number;
}

export interface IndustryMaterialLine {
  typeId: number;
  name: string;
  baseQtyPerRun: number;
  adjustedQty: number;
  unitVolumeM3: number;
  totalVolumeM3: number;
  unitPrice: number | null;
  totalCost: number | null;
  buyMax: number | null;
  sellMin: number | null;
  avg30d: number | null;
}

export interface IndustryBlueprintEvaluation {
  blueprint: IndustryBlueprintSummary;
  runs: number;
  meLevel: number;
  teLevel: number;
  facilityMaterialBonusPct: number;
  facilityTimeBonusPct: number;
  systemCostIndexPct: number;
  facilityTaxPct: number;
  salesTaxPct: number;
  totalOutputQty: number;
  totalTimeSec: number;
  productUnitVolumeM3: number;
  productTotalVolumeM3: number;
  productUnitPrice: number | null;
  productBuyMax: number | null;
  productSellMin: number | null;
  productAvg30d: number | null;
  grossRevenue: number | null;
  salesTaxCost: number;
  netRevenue: number | null;
  totalMaterialCost: number | null;
  jobInstallCost: number;
  totalCost: number | null;
  netProfit: number | null;
  marginPct: number | null;
  iskPerHour: number | null;
  materials: IndustryMaterialLine[];
  missingPriceTypeIds: number[];
}

export interface PiSchematicMaterialLine {
  typeId: number;
  name: string;
  tier: number;
  qtyPerCycle: number;
  unitVolumeM3: number;
  unitPrice: number | null;
  cycleCost: number | null;
  importTaxPerCycle: number;
}

export interface PiSchematicEvaluation {
  schematicId: number;
  name: string;
  tier: number;
  cycleTimeSec: number;
  cyclesPerHour: number;
  outputTypeId: number;
  outputName: string;
  outputQtyPerCycle: number;
  outputUnitVolumeM3: number;
  outputUnitPrice: number | null;
  outputCycleRevenue: number | null;
  exportTaxPerCycle: number;
  importTaxPerCycle: number;
  totalPocoTaxPerCycle: number;
  inputCycleCost: number | null;
  netProfitPerCycle: number | null;
  netProfitPerHour: number | null;
  marginPct: number | null;
  inputVolumePerHour: number;
  outputVolumePerHour: number;
  inputs: PiSchematicMaterialLine[];
  missingPriceTypeIds: number[];
}

export type ServerEvent =
  | { type: 'watcher_update'; status: WatcherStatus }
  | { type: 'log_imported'; sessionId: string; fileName: string; storedPath: string; added: number; duplicates: number }
  | { type: 'sessions_changed' }
  | { type: 'sync_progress'; status: SyncJobStatus }
  | { type: 'scanner_progress'; status: ScannerJobStatus }
  | { type: 'toast'; level: 'info' | 'success' | 'warn' | 'error'; message: string };
