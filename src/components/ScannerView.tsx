import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  Clock,
  Database,
  ExternalLink,
  Navigation,
  Radar,
  RefreshCw,
  ShieldCheck,
  Square,
  Zap,
} from 'lucide-react';
import type {
  ArbitrageScanResult,
  EsiBudgetStatus,
  ExcludeFlags,
  LiquidityScanResult,
  MarketGroup,
  RegionInfo,
  RouteFlag,
  ScannerBandKey,
  ScannerDays,
  ScannerJobStatus,
  ScannerRegionScanInfo,
  ShortageScanResult,
} from '../../shared/types.ts';
import {
  formatDateTime,
  formatIsk,
  formatIskCompact,
  formatNumber,
  formatPct,
  formatRatio,
  formatVolumeM3,
  getEveSecColorClass,
  shortenStationName,
} from '../lib/format.ts';
import { CryoCheckbox } from './ModernControls.tsx';

type ScannerTab = 'liquidity' | 'shortage' | 'arbitrage';
type ArbitrageScope = 'all_scanned' | 'region_pair' | 'intra_region';
type ArbitrageMode = 'instant' | 'listing';

interface ScannerViewProps {
  isActive?: boolean;
  regions: RegionInfo[];
  defaultRegionId: number;
  excludeFlags: ExcludeFlags;
  scannerJob: ScannerJobStatus;
  onUpdateExcludeFlags: (flags: ExcludeFlags) => void;
  onOpenItemInMarket: (typeId: number, regionId: number) => void;
  onNotify: (level: 'info' | 'success' | 'warn' | 'error', message: string) => void;
}

const FEE_STORAGE_KEY = 'cryo_ops_scanner_fees';
const SCANNER_STATE_STORAGE_KEY = 'cryo_ops_scanner_state_v1';

interface StoredScannerState {
  subTab: ScannerTab;
  selectedHubIds: number[];
  extraScanRegionId: number;
  liqRegionId: number;
  liqGroupId: number | null;
  liqDays: ScannerDays;
  liqBand: ScannerBandKey;
  liqMinIskM: string;
  liqMinMargin: string;
  liqMaxTurnover: string;
  liqSort: 'isk' | 'margin' | 'turnover' | 'liquidity';
  shortRegionId: number;
  shortRefRegionId: number | null;
  shortGroupId: number | null;
  shortDays: ScannerDays;
  shortBand: ScannerBandKey;
  shortMaxTurnover: string;
  shortMinDailyVol: string;
  shortIncludeStockouts: boolean;
  shortSort: 'isk' | 'turnover' | 'import' | 'premium';
  arbMode: ArbitrageMode;
  arbScope: ArbitrageScope;
  arbBuyRegionId: number;
  arbSellRegionId: number;
  arbGroupId: number | null;
  arbMaxJumps: string;
  arbRouteFlag: RouteFlag;
  arbMinProfitM: string;
  arbMinMargin: string;
  arbSort: 'profit' | 'margin' | 'jumps' | 'capital' | 'isk_m3';
}

function readStoredScannerState(defaultRegionId: number): StoredScannerState {
  const defaults: StoredScannerState = {
    subTab: 'liquidity',
    selectedHubIds: [10000002, 10000043],
    extraScanRegionId: defaultRegionId,
    liqRegionId: defaultRegionId,
    liqGroupId: null,
    liqDays: 14,
    liqBand: 'pct5',
    liqMinIskM: '5',
    liqMinMargin: '2',
    liqMaxTurnover: '7',
    liqSort: 'isk',
    shortRegionId: 10000043,
    shortRefRegionId: 10000002,
    shortGroupId: null,
    shortDays: 14,
    shortBand: 'pct5',
    shortMaxTurnover: '1.5',
    shortMinDailyVol: '5',
    shortIncludeStockouts: true,
    shortSort: 'isk',
    arbMode: 'instant',
    arbScope: 'all_scanned',
    arbBuyRegionId: 10000002,
    arbSellRegionId: 10000043,
    arbGroupId: null,
    arbMaxJumps: '25',
    arbRouteFlag: 'secure',
    arbMinProfitM: '1',
    arbMinMargin: '5',
    arbSort: 'profit',
  };
  try {
    const raw = localStorage.getItem(SCANNER_STATE_STORAGE_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw) as Partial<StoredScannerState>;
    const validSubTab = p.subTab === 'liquidity' || p.subTab === 'shortage' || p.subTab === 'arbitrage' ? p.subTab : defaults.subTab;
    const validBand = (b: unknown, fb: ScannerBandKey): ScannerBandKey =>
      b === 'pct2' || b === 'pct5' || b === 'pct10' || b === 'all' ? b : fb;
    const validDays = (d: unknown, fb: ScannerDays): ScannerDays => (d === 7 || d === 14 ? d : fb);
    const validPosInt = (v: unknown, fb: number): number =>
      typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : fb;
    const validOptPosInt = (v: unknown, fb: number | null): number | null =>
      v === null ? null : typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : fb;
    return {
      subTab: validSubTab,
      selectedHubIds: Array.isArray(p.selectedHubIds)
        ? p.selectedHubIds.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0)
        : defaults.selectedHubIds,
      extraScanRegionId: validPosInt(p.extraScanRegionId, defaults.extraScanRegionId),
      liqRegionId: validPosInt(p.liqRegionId, defaults.liqRegionId),
      liqGroupId: validOptPosInt(p.liqGroupId, defaults.liqGroupId),
      liqDays: validDays(p.liqDays, defaults.liqDays),
      liqBand: validBand(p.liqBand, defaults.liqBand),
      liqMinIskM: typeof p.liqMinIskM === 'string' ? p.liqMinIskM : defaults.liqMinIskM,
      liqMinMargin: typeof p.liqMinMargin === 'string' ? p.liqMinMargin : defaults.liqMinMargin,
      liqMaxTurnover: typeof p.liqMaxTurnover === 'string' ? p.liqMaxTurnover : defaults.liqMaxTurnover,
      liqSort:
        p.liqSort === 'isk' || p.liqSort === 'margin' || p.liqSort === 'turnover' || p.liqSort === 'liquidity'
          ? p.liqSort
          : defaults.liqSort,
      shortRegionId: validPosInt(p.shortRegionId, defaults.shortRegionId),
      shortRefRegionId: validOptPosInt(p.shortRefRegionId, defaults.shortRefRegionId),
      shortGroupId: validOptPosInt(p.shortGroupId, defaults.shortGroupId),
      shortDays: validDays(p.shortDays, defaults.shortDays),
      shortBand: validBand(p.shortBand, defaults.shortBand),
      shortMaxTurnover: typeof p.shortMaxTurnover === 'string' ? p.shortMaxTurnover : defaults.shortMaxTurnover,
      shortMinDailyVol: typeof p.shortMinDailyVol === 'string' ? p.shortMinDailyVol : defaults.shortMinDailyVol,
      shortIncludeStockouts:
        typeof p.shortIncludeStockouts === 'boolean' ? p.shortIncludeStockouts : defaults.shortIncludeStockouts,
      shortSort:
        p.shortSort === 'isk' || p.shortSort === 'turnover' || p.shortSort === 'import' || p.shortSort === 'premium'
          ? p.shortSort
          : defaults.shortSort,
      arbMode: p.arbMode === 'instant' || p.arbMode === 'listing' ? p.arbMode : defaults.arbMode,
      arbScope:
        p.arbScope === 'all_scanned' || p.arbScope === 'region_pair' || p.arbScope === 'intra_region'
          ? p.arbScope
          : defaults.arbScope,
      arbBuyRegionId: validPosInt(p.arbBuyRegionId, defaults.arbBuyRegionId),
      arbSellRegionId: validPosInt(p.arbSellRegionId, defaults.arbSellRegionId),
      arbGroupId: validOptPosInt(p.arbGroupId, defaults.arbGroupId),
      arbMaxJumps: typeof p.arbMaxJumps === 'string' ? p.arbMaxJumps : defaults.arbMaxJumps,
      arbRouteFlag: p.arbRouteFlag === 'secure' || p.arbRouteFlag === 'shortest' ? p.arbRouteFlag : defaults.arbRouteFlag,
      arbMinProfitM: typeof p.arbMinProfitM === 'string' ? p.arbMinProfitM : defaults.arbMinProfitM,
      arbMinMargin: typeof p.arbMinMargin === 'string' ? p.arbMinMargin : defaults.arbMinMargin,
      arbSort:
        p.arbSort === 'profit' ||
        p.arbSort === 'margin' ||
        p.arbSort === 'jumps' ||
        p.arbSort === 'capital' ||
        p.arbSort === 'isk_m3'
          ? p.arbSort
          : defaults.arbSort,
    };
  } catch {
    return defaults;
  }
}

const EXCLUDE_LABELS: Array<{ key: keyof ExcludeFlags; label: string }> = [
  { key: 'nullsec', label: 'Nullsec' },
  { key: 'lowsec', label: 'Lowsec' },
  { key: 'highsec', label: 'Highsec' },
  { key: 'npcStations', label: 'NPC' },
  { key: 'playerStations', label: 'Player' },
];

const BAND_OPTIONS: Array<{ key: ScannerBandKey; label: string }> = [
  { key: 'pct2', label: '±2 %' },
  { key: 'pct5', label: '±5 %' },
  { key: 'pct10', label: '±10 %' },
  { key: 'all', label: 'Gesamt' },
];

function readStoredFees(): { salesTaxPct: number; brokerFeePct: number } {
  try {
    const raw = localStorage.getItem(FEE_STORAGE_KEY);
    if (!raw) return { salesTaxPct: 4.5, brokerFeePct: 3.0 };
    const parsed = JSON.parse(raw) as { salesTaxPct?: number; brokerFeePct?: number };
    return {
      salesTaxPct:
        typeof parsed.salesTaxPct === 'number' && Number.isFinite(parsed.salesTaxPct)
          ? parsed.salesTaxPct
          : 4.5,
      brokerFeePct:
        typeof parsed.brokerFeePct === 'number' && Number.isFinite(parsed.brokerFeePct)
          ? parsed.brokerFeePct
          : 3.0,
    };
  } catch {
    return { salesTaxPct: 4.5, brokerFeePct: 3.0 };
  }
}

function formatDays(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—';
  if (val >= 100) return '>99 T';
  return `${val.toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} T`;
}

function formatSec(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return '?.?';
  return (Math.round(sec * 10) / 10).toFixed(1);
}

function getRelativeAge(iso: string | null): string {
  if (!iso) return 'Nicht gescannt';
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'Gerade eben';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Gerade eben';
  if (mins < 60) return `vor ${mins} Min.`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return `vor ${days} T.`;
}

const AMBER_PRIMARY_BTN =
  'border-[#fbbf24]/50 bg-[#451a03]/90 text-[#fef3c7] hover:bg-[#78350f]/90 shadow-[0_0_16px_-4px_rgba(251,191,36,0.45),inset_0_1px_0_rgba(253,230,138,0.18)]';

const AMBER_ACTIVE_PILL =
  'border-[#fbbf24]/50 bg-[#451a03]/85 text-[#fef3c7] shadow-[0_0_14px_-4px_rgba(251,191,36,0.4),inset_0_1px_0_rgba(253,230,138,0.15)]';

export function ScannerView({
  isActive = true,
  regions,
  defaultRegionId,
  excludeFlags,
  scannerJob,
  onUpdateExcludeFlags,
  onOpenItemInMarket,
  onNotify,
}: ScannerViewProps) {
  const initialMask = useMemo(() => readStoredScannerState(defaultRegionId), [defaultRegionId]);
  const [subTab, setSubTab] = useState<ScannerTab>(initialMask.subTab);
  const [budget, setBudget] = useState<EsiBudgetStatus>(scannerJob.budget);
  const [regionScans, setRegionScans] = useState<ScannerRegionScanInfo[]>([]);
  const [groups, setGroups] = useState<MarketGroup[]>([]);

  // Hub selection for bulk order scans
  const [selectedHubIds, setSelectedHubIds] = useState<number[]>(initialMask.selectedHubIds);
  const [extraScanRegionId, setExtraScanRegionId] = useState<number>(initialMask.extraScanRegionId);

  // Configurable fees (Sales Tax & Broker Fee)
  const storedFees = useMemo(() => readStoredFees(), []);
  const [salesTaxPct, setSalesTaxPct] = useState<string>(String(storedFees.salesTaxPct));
  const [brokerFeePct, setBrokerFeePct] = useState<string>(String(storedFees.brokerFeePct));

  const parsedFees = useMemo(() => {
    const tax = Number(salesTaxPct.replace(',', '.'));
    const broker = Number(brokerFeePct.replace(',', '.'));
    return {
      salesTaxPct: Number.isFinite(tax) ? Math.max(0, Math.min(25, tax)) : 4.5,
      brokerFeePct: Number.isFinite(broker) ? Math.max(0, Math.min(25, broker)) : 3.0,
    };
  }, [salesTaxPct, brokerFeePct]);

  useEffect(() => {
    try {
      localStorage.setItem(FEE_STORAGE_KEY, JSON.stringify(parsedFees));
    } catch {
      // ignore
    }
  }, [parsedFees]);

  // Liquidity scanner state
  const [liqRegionId, setLiqRegionId] = useState<number>(initialMask.liqRegionId);
  const [liqGroupId, setLiqGroupId] = useState<number | null>(initialMask.liqGroupId);
  const [liqDays, setLiqDays] = useState<ScannerDays>(initialMask.liqDays);
  const [liqBand, setLiqBand] = useState<ScannerBandKey>(initialMask.liqBand);
  const [liqMinIskM, setLiqMinIskM] = useState<string>(initialMask.liqMinIskM);
  const [liqMinMargin, setLiqMinMargin] = useState<string>(initialMask.liqMinMargin);
  const [liqMaxTurnover, setLiqMaxTurnover] = useState<string>(initialMask.liqMaxTurnover);
  const [liqSort, setLiqSort] = useState<'isk' | 'margin' | 'turnover' | 'liquidity'>(initialMask.liqSort);
  const [liqLoading, setLiqLoading] = useState(false);
  const [liqResults, setLiqResults] = useState<LiquidityScanResult[]>([]);
  const [liqMeta, setLiqMeta] = useState<{
    source: 'bulk' | 'snapshot';
    scannedAt: string | null;
    itemsWithOrders: number;
    itemsWithHistory: number;
  } | null>(null);

  // Shortage scanner state
  const [shortRegionId, setShortRegionId] = useState<number>(initialMask.shortRegionId);
  const [shortRefRegionId, setShortRefRegionId] = useState<number | null>(initialMask.shortRefRegionId);
  const [shortGroupId, setShortGroupId] = useState<number | null>(initialMask.shortGroupId);
  const [shortDays, setShortDays] = useState<ScannerDays>(initialMask.shortDays);
  const [shortBand, setShortBand] = useState<ScannerBandKey>(initialMask.shortBand);
  const [shortMaxTurnover, setShortMaxTurnover] = useState<string>(initialMask.shortMaxTurnover);
  const [shortMinDailyVol, setShortMinDailyVol] = useState<string>(initialMask.shortMinDailyVol);
  const [shortIncludeStockouts, setShortIncludeStockouts] = useState<boolean>(initialMask.shortIncludeStockouts);
  const [shortSort, setShortSort] = useState<'isk' | 'turnover' | 'import' | 'premium'>(initialMask.shortSort);
  const [shortLoading, setShortLoading] = useState(false);
  const [shortResults, setShortResults] = useState<ShortageScanResult[]>([]);
  const [shortMeta, setShortMeta] = useState<{
    source: 'bulk' | 'snapshot';
    scannedAt: string | null;
    itemsWithHistory: number;
    hasRefScan: boolean;
  } | null>(null);

  // Arbitrage scanner state
  const [arbMode, setArbMode] = useState<ArbitrageMode>(initialMask.arbMode);
  const [arbScope, setArbScope] = useState<ArbitrageScope>(initialMask.arbScope);
  const [arbBuyRegionId, setArbBuyRegionId] = useState<number>(initialMask.arbBuyRegionId);
  const [arbSellRegionId, setArbSellRegionId] = useState<number>(initialMask.arbSellRegionId);
  const [arbGroupId, setArbGroupId] = useState<number | null>(initialMask.arbGroupId);
  const [arbMaxJumps, setArbMaxJumps] = useState<string>(initialMask.arbMaxJumps);
  const [arbRouteFlag, setArbRouteFlag] = useState<RouteFlag>(initialMask.arbRouteFlag);
  const [arbMinProfitM, setArbMinProfitM] = useState<string>(initialMask.arbMinProfitM);
  const [arbMinMargin, setArbMinMargin] = useState<string>(initialMask.arbMinMargin);
  const [arbSort, setArbSort] = useState<'profit' | 'margin' | 'jumps' | 'capital' | 'isk_m3'>(initialMask.arbSort);
  const [arbLoading, setArbLoading] = useState(false);
  const [arbResults, setArbResults] = useState<ArbitrageScanResult[]>([]);
  const [arbMeta, setArbMeta] = useState<{
    scannedRegionIds: number[];
    remainingUncachedRoutes: number;
    routesResolved: number;
  } | null>(null);

  // Persist active scanner mask & filters so reopening always restores the last view
  useEffect(() => {
    const payload: StoredScannerState = {
      subTab,
      selectedHubIds,
      extraScanRegionId,
      liqRegionId,
      liqGroupId,
      liqDays,
      liqBand,
      liqMinIskM,
      liqMinMargin,
      liqMaxTurnover,
      liqSort,
      shortRegionId,
      shortRefRegionId,
      shortGroupId,
      shortDays,
      shortBand,
      shortMaxTurnover,
      shortMinDailyVol,
      shortIncludeStockouts,
      shortSort,
      arbMode,
      arbScope,
      arbBuyRegionId,
      arbSellRegionId,
      arbGroupId,
      arbMaxJumps,
      arbRouteFlag,
      arbMinProfitM,
      arbMinMargin,
      arbSort,
    };
    try {
      localStorage.setItem(SCANNER_STATE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    subTab,
    selectedHubIds,
    extraScanRegionId,
    liqRegionId,
    liqGroupId,
    liqDays,
    liqBand,
    liqMinIskM,
    liqMinMargin,
    liqMaxTurnover,
    liqSort,
    shortRegionId,
    shortRefRegionId,
    shortGroupId,
    shortDays,
    shortBand,
    shortMaxTurnover,
    shortMinDailyVol,
    shortIncludeStockouts,
    shortSort,
    arbMode,
    arbScope,
    arbBuyRegionId,
    arbSellRegionId,
    arbGroupId,
    arbMaxJumps,
    arbRouteFlag,
    arbMinProfitM,
    arbMinMargin,
    arbSort,
  ]);

  const hubScans = useMemo(() => regionScans.filter((s) => s.isHub), [regionScans]);
  const topGroups = useMemo(() => {
    const roots = groups.filter((g) => g.parentGroupId == null).sort((a, b) => a.name.localeCompare(b.name));
    const list: Array<{ id: number; label: string }> = [];
    for (const r of roots) {
      list.push({ id: r.marketGroupId, label: r.name });
      const children = groups
        .filter((g) => g.parentGroupId === r.marketGroupId)
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const c of children) {
        list.push({ id: c.marketGroupId, label: `  ↳ ${c.name}` });
      }
    }
    return list;
  }, [groups]);

  const loadScannerStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/scanner/status');
      if (!res.ok) return;
      const data = await res.json();
      if (data.budget) setBudget(data.budget);
      if (Array.isArray(data.regionScans)) setRegionScans(data.regionScans);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    setBudget(scannerJob.budget);
  }, [scannerJob.budget]);

  useEffect(() => {
    void loadScannerStatus();
    void fetch('/api/market/groups')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.groups)) setGroups(d.groups);
      })
      .catch(() => {});
  }, [loadScannerStatus]);

  // Refresh ticket budget cleanly every 10s while scanner tab and browser tab are visible
  useEffect(() => {
    if (!isActive) return;
    void loadScannerStatus();
    const iv = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadScannerStatus();
    }, 10_000);
    return () => clearInterval(iv);
  }, [isActive, loadScannerStatus]);

  const liqAbortRef = useRef<AbortController | null>(null);
  const shortAbortRef = useRef<AbortController | null>(null);
  const arbAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      liqAbortRef.current?.abort();
      shortAbortRef.current?.abort();
      arbAbortRef.current?.abort();
    };
  }, []);

  const runLiquidityScan = useCallback(async () => {
    liqAbortRef.current?.abort();
    const controller = new AbortController();
    liqAbortRef.current = controller;
    setLiqLoading(true);
    try {
      const minIsk = Number(liqMinIskM.replace(',', '.'));
      const minMargin = Number(liqMinMargin.replace(',', '.'));
      const maxTurn = liqMaxTurnover.trim() ? Number(liqMaxTurnover.replace(',', '.')) : null;
      const res = await fetch('/api/scanner/liquidity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          regionId: liqRegionId,
          groupId: liqGroupId,
          days: liqDays,
          band: liqBand,
          salesTaxPct: parsedFees.salesTaxPct,
          brokerFeePct: parsedFees.brokerFeePct,
          excludeFlags,
          minDailyIsk: Number.isFinite(minIsk) ? Math.max(0, minIsk) * 1_000_000 : 0,
          minNetMarginPct: Number.isFinite(minMargin) ? minMargin : -100,
          maxTurnoverDays: maxTurn != null && Number.isFinite(maxTurn) ? maxTurn : null,
        }),
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(data.error ?? 'Liquidity-Scan fehlgeschlagen');
      setLiqResults(data.results ?? []);
      setLiqMeta(data.meta ?? null);
      if (data.budget) setBudget(data.budget);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      onNotify('error', err instanceof Error ? err.message : 'Liquidity-Scan fehlgeschlagen');
    } finally {
      if (!controller.signal.aborted) setLiqLoading(false);
    }
  }, [
    excludeFlags,
    liqBand,
    liqDays,
    liqGroupId,
    liqMaxTurnover,
    liqMinIskM,
    liqMinMargin,
    liqRegionId,
    onNotify,
    parsedFees,
  ]);

  const runShortageScan = useCallback(async () => {
    shortAbortRef.current?.abort();
    const controller = new AbortController();
    shortAbortRef.current = controller;
    setShortLoading(true);
    try {
      const maxTurn = Number(shortMaxTurnover.replace(',', '.'));
      const minVol = Number(shortMinDailyVol.replace(',', '.'));
      const res = await fetch('/api/scanner/shortage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          regionId: shortRegionId,
          refRegionId: shortRefRegionId,
          groupId: shortGroupId,
          days: shortDays,
          band: shortBand,
          salesTaxPct: parsedFees.salesTaxPct,
          brokerFeePct: parsedFees.brokerFeePct,
          excludeFlags,
          maxTurnoverDays: Number.isFinite(maxTurn) ? maxTurn : 1.5,
          minDailyVolume: Number.isFinite(minVol) ? minVol : 5,
          includeStockouts: shortIncludeStockouts,
        }),
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(data.error ?? 'Shortage-Scan fehlgeschlagen');
      setShortResults(data.results ?? []);
      setShortMeta(data.meta ?? null);
      if (data.budget) setBudget(data.budget);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      onNotify('error', err instanceof Error ? err.message : 'Shortage-Scan fehlgeschlagen');
    } finally {
      if (!controller.signal.aborted) setShortLoading(false);
    }
  }, [
    excludeFlags,
    onNotify,
    parsedFees,
    shortBand,
    shortDays,
    shortGroupId,
    shortIncludeStockouts,
    shortMaxTurnover,
    shortMinDailyVol,
    shortRefRegionId,
    shortRegionId,
  ]);

  const runArbitrageScan = useCallback(
    async (resolveRoutes = true) => {
      arbAbortRef.current?.abort();
      const controller = new AbortController();
      arbAbortRef.current = controller;
      setArbLoading(true);
      try {
        const maxJ = arbMaxJumps.trim() !== '' ? Number(arbMaxJumps) : null;
        const minProfM = Number(arbMinProfitM.replace(',', '.'));
        const minMarg = Number(arbMinMargin.replace(',', '.'));
        const res = await fetch('/api/scanner/arbitrage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            mode: arbMode,
            scope: arbScope,
            buyRegionId: arbBuyRegionId,
            sellRegionId: arbSellRegionId,
            groupId: arbGroupId,
            salesTaxPct: parsedFees.salesTaxPct,
            brokerFeePct: parsedFees.brokerFeePct,
            excludeFlags,
            routeFlag: arbRouteFlag,
            maxJumps: maxJ != null && Number.isFinite(maxJ) ? Math.max(0, Math.floor(maxJ)) : null,
            minNetProfitIsk: Number.isFinite(minProfM) ? Math.max(0, minProfM) * 1_000_000 : 100_000,
            minNetMarginPct: Number.isFinite(minMarg) ? minMarg : 3,
            resolveRoutes,
          }),
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(data.error ?? 'Arbitrage-Scan fehlgeschlagen');
        setArbResults(data.results ?? []);
        setArbMeta({
          scannedRegionIds: data.scannedRegionIds ?? [],
          remainingUncachedRoutes: data.remainingUncachedRoutes ?? 0,
          routesResolved: data.routesResolved ?? 0,
        });
        if (data.budget) setBudget(data.budget);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        onNotify('error', err instanceof Error ? err.message : 'Arbitrage-Scan fehlgeschlagen');
      } finally {
        if (!controller.signal.aborted) setArbLoading(false);
      }
    },
    [
      arbBuyRegionId,
      arbGroupId,
      arbMaxJumps,
      arbMinMargin,
      arbMinProfitM,
      arbMode,
      arbRouteFlag,
      arbScope,
      arbSellRegionId,
      excludeFlags,
      onNotify,
      parsedFees,
    ],
  );

  // Auto-run active local scan when a background bulk scan / history sync finishes
  const prevRunningRef = useRef(scannerJob.running);
  useEffect(() => {
    if (prevRunningRef.current && !scannerJob.running) {
      void loadScannerStatus();
      if (subTab === 'liquidity') void runLiquidityScan();
      else if (subTab === 'shortage') void runShortageScan();
      else void runArbitrageScan(false);
    }
    prevRunningRef.current = scannerJob.running;
  }, [scannerJob.running, subTab, loadScannerStatus, runLiquidityScan, runShortageScan, runArbitrageScan]);

  // Run initial local scan once on first mount for the restored sub-tab
  const didInitRef = useRef(false);
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;
    if (subTab === 'shortage') void runShortageScan();
    else if (subTab === 'arbitrage') void runArbitrageScan(false);
    else void runLiquidityScan();
  }, [subTab, runLiquidityScan, runShortageScan, runArbitrageScan]);

  const handleBulkScanRegions = async (regionIds: number[], force = false) => {
    if (regionIds.length === 0) {
      onNotify('warn', 'Bitte mindestens einen Hub oder eine Region auswählen.');
      return;
    }
    try {
      const res = await fetch('/api/scanner/bulk-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionIds, force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Bulk-Scan konnte nicht gestartet werden');
      if (data.budget) setBudget(data.budget);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bulk-Scan fehlgeschlagen');
    }
  };

  const handleHistorySync = async (regionId: number, groupId: number | null) => {
    try {
      const res = await fetch('/api/scanner/history-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionId, groupId, limit: 60 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Historien-Sync konnte nicht gestartet werden');
      onNotify(
        'info',
        `Lade fehlende 24h-Preishistorie für bis zu ${data.count} Top-Items (gedrosselt mit Ticket-Reserve)…`,
      );
      if (data.budget) setBudget(data.budget);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Historien-Sync fehlgeschlagen');
    }
  };

  const handleAbortScanner = async () => {
    await fetch('/api/scanner/abort', { method: 'POST' });
  };

  const toggleHubSelection = (rid: number) => {
    setSelectedHubIds((prev) =>
      prev.includes(rid) ? prev.filter((id) => id !== rid) : [...prev, rid],
    );
  };

  const toggleExcludeFlag = (key: keyof ExcludeFlags) => {
    onUpdateExcludeFlags({ ...excludeFlags, [key]: !excludeFlags[key] });
  };

  const sortedLiquidity = useMemo(() => {
    const arr = [...liqResults];
    if (liqSort === 'margin') {
      arr.sort((a, b) => (b.netMarginPct ?? -999) - (a.netMarginPct ?? -999));
    } else if (liqSort === 'turnover') {
      arr.sort((a, b) => (a.sellTurnoverDays ?? 9999) - (b.sellTurnoverDays ?? 9999));
    } else if (liqSort === 'liquidity') {
      arr.sort((a, b) => (b.sellLiquidity ?? -1) - (a.sellLiquidity ?? -1));
    } else {
      arr.sort((a, b) => b.dailyIskVolume - a.dailyIskVolume);
    }
    return arr;
  }, [liqResults, liqSort]);

  const sortedShortage = useMemo(() => {
    const arr = [...shortResults];
    if (shortSort === 'turnover') {
      arr.sort((a, b) => (a.sellTurnoverDays ?? 9999) - (b.sellTurnoverDays ?? 9999));
    } else if (shortSort === 'import') {
      arr.sort((a, b) => (b.importNetMarginPct ?? -999) - (a.importNetMarginPct ?? -999));
    } else if (shortSort === 'premium') {
      arr.sort((a, b) => (b.pricePremiumPct ?? -999) - (a.pricePremiumPct ?? -999));
    } else {
      arr.sort((a, b) => {
        if (a.stockout !== b.stockout) return a.stockout ? -1 : 1;
        return b.dailyIskVolume - a.dailyIskVolume;
      });
    }
    return arr;
  }, [shortResults, shortSort]);

  const sortedArbitrage = useMemo(() => {
    const arr = [...arbResults];
    if (arbSort === 'margin') {
      arr.sort((a, b) => b.netMarginPct - a.netMarginPct);
    } else if (arbSort === 'jumps') {
      arr.sort((a, b) => (a.jumps ?? 9999) - (b.jumps ?? 9999));
    } else if (arbSort === 'capital') {
      arr.sort((a, b) => a.totalCapital - b.totalCapital);
    } else if (arbSort === 'isk_m3') {
      arr.sort((a, b) => (b.iskPerM3 ?? -1) - (a.iskPerM3 ?? -1));
    } else {
      arr.sort((a, b) => b.totalNetProfit - a.totalNetProfit);
    }
    return arr;
  }, [arbResults, arbSort]);

  const jobPct =
    scannerJob.running && scannerJob.total > 0
      ? Math.min(100, Math.round((scannerJob.completed / scannerJob.total) * 100))
      : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4">
        {/* Top Scanner Control Header */}
        <section className="panel-modern p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#fbbf24]/40 bg-[#451a03]/85 text-[#fbbf24] shadow-[0_0_14px_-3px_rgba(251,191,36,0.45)]">
                  <Radar className="h-4 w-4" />
                </div>
                <div>
                  <h1 className="text-base font-bold tracking-tight text-[#f3f5f8]">
                    Market Scanner
                  </h1>
                  <p className="text-xs text-[#98a2b3]">
                    Liquidity, Shortage & Arbitrage auf Basis lokaler Regional-Bulk-Orders — mit striktem ESI-Ticket-Schutz
                  </p>
                </div>
              </div>
            </div>

            {/* Live ESI Request Ticket Budget Meter */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                title={`Pro Minute sind mindestens ${budget.manualReservedPerMin} ESI-Tickets (≥ ${budget.manualMinSingleItemOps} manuelle 1-Item-Abrufe inkl. Orders & Historie) exklusiv reserviert. Hintergrund-Scanner sind auf maximal ${budget.scannerCapPerMin} Req/Min begrenzt.`}
                className="flex items-center gap-2 rounded-lg border border-[#fbbf24]/30 bg-[#18120c] px-3 py-1.5 font-mono text-[11px] tabular-nums"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#fbbf24]" />
                <span className="text-[#fde68a]">
                  Manuell reserviert: ≥ {budget.manualMinSingleItemOps}/Min
                </span>
                <span className="text-white/20">|</span>
                <span className="text-[#98a2b3]">
                  Scanner:{' '}
                  <strong className="text-[#f3f5f8]">
                    {budget.scannerAvailableNow}/{budget.scannerCapPerMin}
                  </strong>
                </span>
                {budget.errorLimitRemain != null && (
                  <>
                    <span className="text-white/20">|</span>
                    <span
                      className={
                        budget.scannerPausedByErrorLimit
                          ? 'text-[#fda4af]'
                          : budget.errorLimitRemain < 50
                            ? 'text-[#fde68a]'
                            : 'text-[#86efac]'
                      }
                    >
                      ESI-Err: {budget.errorLimitRemain}
                    </span>
                  </>
                )}
              </div>

              {scannerJob.running && (
                <button
                  type="button"
                  onClick={() => void handleAbortScanner()}
                  className="flex items-center gap-1.5 rounded-lg border border-[#fda4af]/45 bg-[#fda4af]/15 px-3 py-1.5 text-xs font-medium text-[#fecdd3] transition-colors hover:bg-[#fda4af]/25"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Abbrechen</span>
                </button>
              )}
            </div>
          </div>

          {/* Running Scanner Progress Bar */}
          {scannerJob.running && (
            <div className="mt-3 rounded-xl border border-[#fbbf24]/30 bg-[#1a130b] p-3">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-[#fef3c7]">
                  {scannerJob.label}:{' '}
                  <span className="font-normal text-[#fde68a]/85">{scannerJob.currentDetail}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#fbbf24]">
                  {scannerJob.completed}/{scannerJob.total} ({jobPct} %)
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#d97706] to-[#fbbf24] transition-all duration-300"
                  style={{ width: `${Math.max(4, jobPct)}%` }}
                />
              </div>
            </div>
          )}

          {/* Trade-Hub Bulk Order Freshness + One-Click Scan Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-[#98a2b3] uppercase">
                <Database className="h-3.5 w-3.5 text-[#fbbf24]" />
                <span>Trade-Hub Order-Snapshots:</span>
              </span>
              {hubScans.map((hub) => {
                const selected = selectedHubIds.includes(hub.regionId);
                return (
                  <button
                    key={hub.regionId}
                    type="button"
                    onClick={() => toggleHubSelection(hub.regionId)}
                    title={
                      hub.scannedAt
                        ? `${hub.regionName} (${hub.hubName}): ${formatNumber(hub.orderCount)} Orders · ${formatNumber(hub.itemCount)} Items · Stand: ${formatDateTime(hub.scannedAt)}`
                        : `${hub.regionName} (${hub.hubName}): Noch nicht per Bulk-Scan geladen`
                    }
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs transition-all ${
                      selected
                        ? 'border-[#fbbf24]/50 bg-[#451a03]/70 text-[#fef3c7]'
                        : 'border-white/[0.08] bg-[#0e1117] text-[#98a2b3] hover:border-white/[0.18] hover:text-[#f3f5f8]'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        hub.fresh
                          ? 'bg-[#4ade80] shadow-[0_0_6px_rgba(74,222,128,0.8)]'
                          : hub.scannedAt
                            ? 'bg-[#fbbf24]'
                            : 'bg-[#475467]'
                      }`}
                    />
                    <span className="font-medium">{hub.hubName ?? hub.regionName}</span>
                    <span className="font-mono text-[10px] text-[#98a2b3]">
                      {hub.scannedAt ? getRelativeAge(hub.scannedAt) : '—'}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                disabled={scannerJob.running || selectedHubIds.length === 0}
                onClick={() => void handleBulkScanRegions(selectedHubIds, false)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-45 ${AMBER_PRIMARY_BTN}`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${scannerJob.running ? 'animate-spin' : ''}`} />
                <span>Gewählte Hubs scannen ({selectedHubIds.length})</span>
              </button>
            </div>

            {/* Extra single-region bulk scan */}
            <div className="flex items-center gap-2">
              <select
                value={extraScanRegionId}
                onChange={(e) => setExtraScanRegionId(Number(e.target.value))}
                className="rounded-lg border border-white/[0.09] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#e2e8f0] focus:border-[#fbbf24]/50 focus:outline-none"
              >
                {regions.map((r) => (
                  <option key={r.regionId} value={r.regionId}>
                    {r.hubName ? `${r.name} (${r.hubName})` : r.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={scannerJob.running}
                onClick={() => void handleBulkScanRegions([extraScanRegionId], true)}
                title="Lädt alle aktiven Orders dieser Region (ignoriert 5-Min.-Cache)"
                className="btn-modern px-2.5 py-1.5 text-xs font-medium text-[#d5d9e0] disabled:opacity-45"
              >
                Region scannen
              </button>
            </div>
          </div>

          {/* Global Fees (Sales Tax + Broker Fee) & Exclude Filters */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-medium tracking-wide text-[#98a2b3] uppercase">
                Gebühren (Netto):
              </span>
              <label className="flex items-center gap-1.5 text-xs text-[#cbd5e1]">
                <span className="text-[#98a2b3]">Sales Tax</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="25"
                  value={salesTaxPct}
                  onChange={(e) => setSalesTaxPct(e.target.value)}
                  className="w-16 rounded-md border border-white/[0.1] bg-[#0b0e13] px-2 py-1 text-right font-mono text-xs tabular-nums text-[#fef3c7] focus:border-[#fbbf24]/60 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-[#98a2b3]">%</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-[#cbd5e1]">
                <span className="text-[#98a2b3]">Broker Fee</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="25"
                  value={brokerFeePct}
                  onChange={(e) => setBrokerFeePct(e.target.value)}
                  className="w-16 rounded-md border border-white/[0.1] bg-[#0b0e13] px-2 py-1 text-right font-mono text-xs tabular-nums text-[#fef3c7] focus:border-[#fbbf24]/60 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-[#98a2b3]">%</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-medium tracking-wide text-[#98a2b3] uppercase">
                Ausschließen:
              </span>
              {EXCLUDE_LABELS.map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center gap-1.5 text-xs text-[#cbd5e1] select-none"
                >
                  <CryoCheckbox
                    checked={excludeFlags[item.key]}
                    tone="amber"
                    onChange={() => toggleExcludeFlag(item.key)}
                    ariaLabel={`${item.label} ausschließen`}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        </section>

        {/* 3 Scanner Category Sub-Tabs */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setSubTab('liquidity');
              if (liqResults.length === 0) void runLiquidityScan();
            }}
            className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
              subTab === 'liquidity'
                ? 'border-[#fbbf24]/50 bg-[#451a03]/55 shadow-[0_0_22px_-8px_rgba(251,191,36,0.45),inset_0_1px_0_rgba(253,230,138,0.16)]'
                : 'border-white/[0.07] bg-[#12151b] hover:border-white/[0.15] hover:bg-[#171b22]'
            }`}
          >
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                subTab === 'liquidity'
                  ? 'border-[#fbbf24]/45 bg-[#451a03] text-[#fbbf24]'
                  : 'border-white/[0.08] bg-[#0b0e13] text-[#98a2b3]'
              }`}
            >
              <Activity className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-semibold ${subTab === 'liquidity' ? 'text-[#fef3c7]' : 'text-[#f3f5f8]'}`}>
                  Liquidity Scanner
                </span>
                {liqResults.length > 0 && (
                  <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-[#fde68a]">
                    {liqResults.length}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#98a2b3]">
                Hoher Tagesumsatz, schnelle Umschlagdauer & gesunde Netto-Marge
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab('shortage');
              if (shortResults.length === 0) void runShortageScan();
            }}
            className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
              subTab === 'shortage'
                ? 'border-[#fbbf24]/50 bg-[#451a03]/55 shadow-[0_0_22px_-8px_rgba(251,191,36,0.45),inset_0_1px_0_rgba(253,230,138,0.16)]'
                : 'border-white/[0.07] bg-[#12151b] hover:border-white/[0.15] hover:bg-[#171b22]'
            }`}
          >
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                subTab === 'shortage'
                  ? 'border-[#fbbf24]/45 bg-[#451a03] text-[#fbbf24]'
                  : 'border-white/[0.08] bg-[#0b0e13] text-[#98a2b3]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-semibold ${subTab === 'shortage' ? 'text-[#fef3c7]' : 'text-[#f3f5f8]'}`}>
                  Shortage Scanner
                </span>
                {shortResults.length > 0 && (
                  <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-[#fde68a]">
                    {shortResults.length}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#98a2b3]">
                Knappe Märkte, ausverkaufte Items & Import-Marge gegenüber Jita
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab('arbitrage');
              if (arbResults.length === 0) void runArbitrageScan(true);
            }}
            className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
              subTab === 'arbitrage'
                ? 'border-[#fbbf24]/50 bg-[#451a03]/55 shadow-[0_0_22px_-8px_rgba(251,191,36,0.45),inset_0_1px_0_rgba(253,230,138,0.16)]'
                : 'border-white/[0.07] bg-[#12151b] hover:border-white/[0.15] hover:bg-[#171b22]'
            }`}
          >
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                subTab === 'arbitrage'
                  ? 'border-[#fbbf24]/45 bg-[#451a03] text-[#fbbf24]'
                  : 'border-white/[0.08] bg-[#0b0e13] text-[#98a2b3]'
              }`}
            >
              <ArrowLeftRight className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-semibold ${subTab === 'arbitrage' ? 'text-[#fef3c7]' : 'text-[#f3f5f8]'}`}>
                  Arbitrage Scanner
                </span>
                {arbResults.length > 0 && (
                  <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-[#fde68a]">
                    {arbResults.length}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#98a2b3]">
                Regionen- & Stations-Preisdifferenzen inkl. Jump-Anzahl & Max-Jump-Filter
              </p>
            </div>
          </button>
        </div>

        {/* ================================================================ */}
        {/* 1. LIQUIDITY SCANNER                                             */}
        {/* ================================================================ */}
        {subTab === 'liquidity' && (
          <section className="panel-modern flex flex-col gap-4 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Region</span>
                <select
                  value={liqRegionId}
                  onChange={(e) => setLiqRegionId(Number(e.target.value))}
                  className="rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                >
                  {regions.map((r) => (
                    <option key={r.regionId} value={r.regionId}>
                      {r.hubName ? `${r.name} (${r.hubName})` : r.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Marktgruppe (optional)</span>
                <select
                  value={liqGroupId ?? ''}
                  onChange={(e) => setLiqGroupId(e.target.value ? Number(e.target.value) : null)}
                  className="max-w-[220px] rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                >
                  <option value="">Alle Gruppen</option>
                  {topGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Rollierend</span>
                <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e13] p-0.5">
                  {([7, 14] as ScannerDays[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setLiqDays(d)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-all ${
                        liqDays === d
                          ? AMBER_ACTIVE_PILL
                          : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {d}T
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Preisband</span>
                <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e13] p-0.5">
                  {BAND_OPTIONS.map((b) => (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => setLiqBand(b.key)}
                      className={`rounded-md border px-2 py-1 font-mono text-xs transition-all ${
                        liqBand === b.key
                          ? AMBER_ACTIVE_PILL
                          : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Min. Umsatz (Mio ISK/T)</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={liqMinIskM}
                  onChange={(e) => setLiqMinIskM(e.target.value)}
                  className="w-24 rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Min. Netto-Marge %</span>
                <input
                  type="number"
                  step="0.5"
                  value={liqMinMargin}
                  onChange={(e) => setLiqMinMargin(e.target.value)}
                  className="w-20 rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Max. T_sell (Tage)</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="alle"
                  value={liqMaxTurnover}
                  onChange={(e) => setLiqMaxTurnover(e.target.value)}
                  className="w-20 rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                />
              </label>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  disabled={scannerJob.running}
                  onClick={() => void handleHistorySync(liqRegionId, liqGroupId)}
                  title="Lädt fehlende 24h-Preishistorie für die 60 aktivsten Items dieser Region/Gruppe (gedrosselt mit Ticket-Reserve)"
                  className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#fde68a] disabled:opacity-45"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Historie nachladen (Top 60)</span>
                </button>
                <button
                  type="button"
                  disabled={liqLoading}
                  onClick={() => void runLiquidityScan()}
                  className={`flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-all disabled:opacity-45 ${AMBER_PRIMARY_BTN}`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>{liqLoading ? 'Scanne…' : 'Lokal scannen (0 Req)'}</span>
                </button>
              </div>
            </div>

            {liqMeta && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0d1016] px-3 py-2 text-[11px] text-[#98a2b3]">
                <span>
                  Datenbasis:{' '}
                  <strong className="text-[#e2e8f0]">
                    {liqMeta.source === 'bulk' ? 'Regionaler Bulk-Scan' : 'Lokale Einzel-Snapshots'}
                  </strong>
                  {liqMeta.scannedAt ? ` (${getRelativeAge(liqMeta.scannedAt)})` : ''} ·{' '}
                  {formatNumber(liqMeta.itemsWithOrders)} Items mit Orders ·{' '}
                  {formatNumber(liqMeta.itemsWithHistory)} Items mit Historie
                </span>
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3 w-3 text-[#667085]" />
                  <span>Sortierung:</span>
                  {(
                    [
                      ['isk', 'Tagesumsatz'],
                      ['margin', 'Netto-Marge'],
                      ['turnover', 'T_sell (schnell)'],
                      ['liquidity', 'L_sell'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLiqSort(key)}
                      className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                        liqSort === key
                          ? 'bg-[#451a03] text-[#fef3c7]'
                          : 'text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#0b0e13]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#10141c] font-mono text-[10px] tracking-wider text-[#98a2b3] uppercase">
                    <th className="px-3 py-2.5">Item</th>
                    <th className="px-3 py-2.5 text-right">Sell Min / Buy Max</th>
                    <th className="px-3 py-2.5 text-right">Netto-Marge</th>
                    <th className="px-3 py-2.5 text-right">Ø Umsatz / Tag</th>
                    <th className="px-3 py-2.5 text-right">Tiefe ({BAND_OPTIONS.find((b) => b.key === liqBand)?.label})</th>
                    <th className="px-3 py-2.5 text-right">L_sell / L_buy</th>
                    <th className="px-3 py-2.5 text-right">Umschlag T_sell</th>
                    <th className="px-3 py-2.5 text-right">Aktion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {sortedLiquidity.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-xs text-[#98a2b3]">
                        Keine Treffer mit den aktuellen Filtern. Tipp: Zuerst oben einen Hub per{' '}
                        <strong className="text-[#fde68a]">„Gewählte Hubs scannen“</strong> laden und ggf.{' '}
                        <strong className="text-[#fde68a]">„Historie nachladen (Top 60)“</strong> starten.
                      </td>
                    </tr>
                  ) : (
                    sortedLiquidity.map((row) => {
                      const tColor =
                        row.sellTurnoverDays == null
                          ? 'text-[#98a2b3]'
                          : row.sellTurnoverDays <= 2
                            ? 'text-[#86efac]'
                            : row.sellTurnoverDays <= 6
                              ? 'text-[#fde68a]'
                              : 'text-[#fda4af]';
                      const mColor =
                        row.netMarginPct == null
                          ? 'text-[#98a2b3]'
                          : row.netMarginPct >= 5
                            ? 'text-[#86efac]'
                            : row.netMarginPct > 0
                              ? 'text-[#fde68a]'
                              : 'text-[#fda4af]';
                      return (
                        <tr
                          key={row.typeId}
                          onClick={() => onOpenItemInMarket(row.typeId, row.regionId)}
                          className="cursor-pointer transition-colors hover:bg-[#451a03]/20"
                        >
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-[#f3f5f8]">{row.itemName}</div>
                            {row.groupName && (
                              <div className="text-[11px] text-[#667085]">{row.groupName}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-[#e2e8f0]">{formatIsk(row.sellMin, true)}</div>
                            <div className="text-[11px] text-[#667085]">
                              Buy: {formatIsk(row.buyMax, true)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className={`font-semibold ${mColor}`}>
                              {formatPct(row.netMarginPct, true)}
                            </div>
                            <div className="text-[11px] text-[#667085]">
                              {row.netProfitPerUnit != null
                                ? `${formatIskCompact(row.netProfitPerUnit)} / Stk`
                                : '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="font-semibold text-[#fef3c7]">
                              {formatIskCompact(row.dailyIskVolume)} ISK
                            </div>
                            <div className="text-[11px] text-[#98a2b3]">
                              {formatNumber(row.dailyVolume)} Stk/T · {row.activeDays}/{liqDays}T
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-[#e2e8f0]">
                              S: {formatNumber(row.bandSellVolume)}{' '}
                              <span className="text-[#667085]">({row.bandSellOrders})</span>
                            </div>
                            <div className="text-[11px] text-[#98a2b3]">
                              B: {formatNumber(row.bandBuyVolume)}{' '}
                              <span className="text-[#667085]">({row.bandBuyOrders})</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-[#e2e8f0]">{formatRatio(row.sellLiquidity)}</div>
                            <div className="text-[11px] text-[#667085]">
                              B: {formatRatio(row.buyLiquidity)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <span className={`font-semibold ${tColor}`}>
                              {formatDays(row.sellTurnoverDays)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#fbbf24]/30 bg-[#451a03]/50 px-2 py-1 text-[11px] text-[#fde68a]">
                              <span>Markt</span>
                              <ExternalLink className="h-3 w-3" />
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ================================================================ */}
        {/* 2. SHORTAGE SCANNER                                              */}
        {/* ================================================================ */}
        {subTab === 'shortage' && (
          <section className="panel-modern flex flex-col gap-4 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Zielregion (Engpass)</span>
                <select
                  value={shortRegionId}
                  onChange={(e) => setShortRegionId(Number(e.target.value))}
                  className="rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                >
                  {regions.map((r) => (
                    <option key={r.regionId} value={r.regionId}>
                      {r.hubName ? `${r.name} (${r.hubName})` : r.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Vergleichs-Hub (Import)</span>
                <select
                  value={shortRefRegionId ?? ''}
                  onChange={(e) => setShortRefRegionId(e.target.value ? Number(e.target.value) : null)}
                  className="rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                >
                  <option value="">Kein Vergleich</option>
                  {regions.map((r) => (
                    <option key={r.regionId} value={r.regionId}>
                      {r.hubName ? `${r.name} (${r.hubName})` : r.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Marktgruppe</span>
                <select
                  value={shortGroupId ?? ''}
                  onChange={(e) => setShortGroupId(e.target.value ? Number(e.target.value) : null)}
                  className="max-w-[200px] rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                >
                  <option value="">Alle Gruppen</option>
                  {topGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Rollierend</span>
                <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e13] p-0.5">
                  {([7, 14] as ScannerDays[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setShortDays(d)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-all ${
                        shortDays === d
                          ? AMBER_ACTIVE_PILL
                          : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {d}T
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Preisband</span>
                <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e13] p-0.5">
                  {BAND_OPTIONS.map((b) => (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => setShortBand(b.key)}
                      className={`rounded-md border px-2 py-1 font-mono text-xs transition-all ${
                        shortBand === b.key
                          ? AMBER_ACTIVE_PILL
                          : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Max. T_sell (Tage)</span>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  value={shortMaxTurnover}
                  onChange={(e) => setShortMaxTurnover(e.target.value)}
                  className="w-20 rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Min. Ø Stk / Tag</span>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={shortMinDailyVol}
                  onChange={(e) => setShortMinDailyVol(e.target.value)}
                  className="w-20 rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2 pb-1.5 text-xs text-[#cbd5e1] select-none">
                <CryoCheckbox
                  checked={shortIncludeStockouts}
                  tone="amber"
                  onChange={() => setShortIncludeStockouts((v) => !v)}
                  ariaLabel="Auch ausverkaufte Items (0 Sell Orders) anzeigen"
                />
                <span>Auch 0 Sell-Orders</span>
              </label>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  disabled={scannerJob.running}
                  onClick={() => void handleHistorySync(shortRegionId, shortGroupId)}
                  className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#fde68a] disabled:opacity-45"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Historie nachladen (Top 60)</span>
                </button>
                <button
                  type="button"
                  disabled={shortLoading}
                  onClick={() => void runShortageScan()}
                  className={`flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-all disabled:opacity-45 ${AMBER_PRIMARY_BTN}`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>{shortLoading ? 'Scanne…' : 'Lokal scannen (0 Req)'}</span>
                </button>
              </div>
            </div>

            {shortMeta && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0d1016] px-3 py-2 text-[11px] text-[#98a2b3]">
                <span>
                  Datenbasis:{' '}
                  <strong className="text-[#e2e8f0]">
                    {shortMeta.source === 'bulk' ? 'Regionaler Bulk-Scan' : 'Lokale Einzel-Snapshots'}
                  </strong>
                  {shortMeta.scannedAt ? ` (${getRelativeAge(shortMeta.scannedAt)})` : ''} ·{' '}
                  {formatNumber(shortMeta.itemsWithHistory)} Items mit Historie
                  {shortRefRegionId && !shortMeta.hasRefScan ? (
                    <span className="ml-2 text-[#fde68a]">
                      (Vergleichs-Hub noch nicht gescannt — für Import-Marge zuerst Hub scannen)
                    </span>
                  ) : null}
                </span>
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3 w-3 text-[#667085]" />
                  <span>Sortierung:</span>
                  {(
                    [
                      ['isk', 'Nachfrage (ISK)'],
                      ['turnover', 'Knappheit (T_sell)'],
                      ['import', 'Import-Marge'],
                      ['premium', 'Preisaufschlag'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setShortSort(key)}
                      className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                        shortSort === key
                          ? 'bg-[#451a03] text-[#fef3c7]'
                          : 'text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#0b0e13]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#10141c] font-mono text-[10px] tracking-wider text-[#98a2b3] uppercase">
                    <th className="px-3 py-2.5">Item & Signal</th>
                    <th className="px-3 py-2.5 text-right">Ziel Sell Min / Median</th>
                    <th className="px-3 py-2.5 text-right">Bestand ({BAND_OPTIONS.find((b) => b.key === shortBand)?.label})</th>
                    <th className="px-3 py-2.5 text-right">T_sell</th>
                    <th className="px-3 py-2.5 text-right">Ø Nachfrage / Tag</th>
                    <th className="px-3 py-2.5 text-right">Vergleichs-Hub Sell</th>
                    <th className="px-3 py-2.5 text-right">Import Netto-Marge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {sortedShortage.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#98a2b3]">
                        Keine Versorgungsengpässe gefunden. Stelle sicher, dass für die Zielregion ein Bulk-Scan und Preishistorie vorhanden sind.
                      </td>
                    </tr>
                  ) : (
                    sortedShortage.map((row) => {
                      const badge =
                        row.shortageReason === 'stockout'
                          ? { label: 'AUSVERKAUFT', cls: 'border-[#fda4af]/45 bg-[#fda4af]/15 text-[#fecdd3]' }
                          : row.shortageReason === 'low_supply'
                            ? { label: 'KNAPP', cls: 'border-[#fbbf24]/45 bg-[#451a03]/80 text-[#fef3c7]' }
                            : { label: 'PREIS-SPIKE', cls: 'border-[#fcd34d]/40 bg-[#fcd34d]/15 text-[#fef08a]' };
                      return (
                        <tr
                          key={row.typeId}
                          onClick={() => onOpenItemInMarket(row.typeId, row.regionId)}
                          className="cursor-pointer transition-colors hover:bg-[#451a03]/20"
                        >
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[#f3f5f8]">{row.itemName}</span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            {row.groupName && (
                              <div className="text-[11px] text-[#667085]">{row.groupName}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-[#e2e8f0]">
                              {row.stockout ? '0 Orders' : formatIsk(row.sellMin, true)}
                            </div>
                            <div className="text-[11px] text-[#98a2b3]">
                              Med: {formatIsk(row.medianPrice, true)}
                              {row.pricePremiumPct != null && (
                                <span
                                  className={`ml-1.5 ${
                                    row.pricePremiumPct > 10 ? 'text-[#fde68a]' : 'text-[#667085]'
                                  }`}
                                >
                                  ({formatPct(row.pricePremiumPct, true)})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-[#e2e8f0]">{formatNumber(row.bandSellVolume)} Stk</div>
                            <div className="text-[11px] text-[#667085]">
                              Gesamt: {formatNumber(row.totalSellVolume)} ({row.sellOrderCount})
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <span
                              className={`font-semibold ${
                                row.stockout
                                  ? 'text-[#fda4af]'
                                  : (row.sellTurnoverDays ?? 99) <= 1
                                    ? 'text-[#fde68a]'
                                    : 'text-[#e2e8f0]'
                              }`}
                            >
                              {row.stockout ? '0,0 T' : formatDays(row.sellTurnoverDays)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="font-semibold text-[#fef3c7]">
                              {formatIskCompact(row.dailyIskVolume)} ISK
                            </div>
                            <div className="text-[11px] text-[#98a2b3]">
                              {formatNumber(row.dailyVolume)} Stk/Tag
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-[#cbd5e1]">{formatIsk(row.refSellMin, true)}</div>
                            {row.refRegionName && (
                              <div className="text-[10px] text-[#667085]">{row.refRegionName}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div
                              className={`font-semibold ${
                                row.importNetMarginPct == null
                                  ? 'text-[#667085]'
                                  : row.importNetMarginPct >= 10
                                    ? 'text-[#86efac]'
                                    : row.importNetMarginPct > 0
                                      ? 'text-[#fde68a]'
                                      : 'text-[#fda4af]'
                              }`}
                            >
                              {formatPct(row.importNetMarginPct, true)}
                            </div>
                            <div className="text-[11px] text-[#667085]">
                              {row.importNetProfitPerUnit != null
                                ? `${formatIskCompact(row.importNetProfitPerUnit)} / Stk`
                                : '—'}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ================================================================ */}
        {/* 3. ARBITRAGE SCANNER (Regions + Stations + Jumps + Max Jumps)    */}
        {/* ================================================================ */}
        {subTab === 'arbitrage' && (
          <section className="panel-modern flex flex-col gap-4 p-4">
            <div className="flex flex-wrap items-end gap-3">
              {/* Arbitrage Mode */}
              <div className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Arbitrage-Modus</span>
                <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e13] p-0.5">
                  <button
                    type="button"
                    onClick={() => setArbMode('instant')}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-all ${
                      arbMode === 'instant'
                        ? AMBER_ACTIVE_PILL
                        : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                    }`}
                  >
                    Instant (Sell → Buy)
                  </button>
                  <button
                    type="button"
                    onClick={() => setArbMode('listing')}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-all ${
                      arbMode === 'listing'
                        ? AMBER_ACTIVE_PILL
                        : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                    }`}
                  >
                    Listing (Sell → Sell)
                  </button>
                </div>
              </div>

              {/* Scope */}
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Suchbereich</span>
                <select
                  value={arbScope}
                  onChange={(e) => setArbScope(e.target.value as ArbitrageScope)}
                  className="rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                >
                  <option value="all_scanned">Alle gescannten Regionen & Stationen</option>
                  <option value="region_pair">Quellregion → Zielregion</option>
                  <option value="intra_region">Innerhalb einer Region (Station ↔ Station)</option>
                </select>
              </label>

              {(arbScope === 'region_pair' || arbScope === 'intra_region') && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[11px] text-[#98a2b3]">
                    {arbScope === 'intra_region' ? 'Region' : 'Kauf-Region (Quelle)'}
                  </span>
                  <select
                    value={arbBuyRegionId}
                    onChange={(e) => setArbBuyRegionId(Number(e.target.value))}
                    className="rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                  >
                    {regions.map((r) => (
                      <option key={r.regionId} value={r.regionId}>
                        {r.hubName ? `${r.name} (${r.hubName})` : r.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {arbScope === 'region_pair' && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[11px] text-[#98a2b3]">Verkaufs-Region (Ziel)</span>
                  <select
                    value={arbSellRegionId}
                    onChange={(e) => setArbSellRegionId(Number(e.target.value))}
                    className="rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                  >
                    {regions.map((r) => (
                      <option key={r.regionId} value={r.regionId}>
                        {r.hubName ? `${r.name} (${r.hubName})` : r.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Max Jumps Input (explicitly requested!) */}
              <label className="flex flex-col gap-1 text-xs">
                <span className="flex items-center gap-1 text-[11px] font-medium text-[#fde68a]">
                  <Navigation className="h-3 w-3" />
                  <span>Max. Jumps</span>
                </span>
                <input
                  type="number"
                  min="0"
                  max="120"
                  step="1"
                  placeholder="alle"
                  value={arbMaxJumps}
                  onChange={(e) => setArbMaxJumps(e.target.value)}
                  className="w-20 rounded-lg border border-[#fbbf24]/40 bg-[#140e07] px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-[#fef3c7] focus:border-[#fbbf24] focus:outline-none"
                />
              </label>

              {/* Route Flag */}
              <div className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Route</span>
                <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e13] p-0.5">
                  <button
                    type="button"
                    onClick={() => setArbRouteFlag('secure')}
                    className={`rounded-md border px-2 py-1 text-xs transition-all ${
                      arbRouteFlag === 'secure'
                        ? AMBER_ACTIVE_PILL
                        : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                    }`}
                  >
                    Sicher
                  </button>
                  <button
                    type="button"
                    onClick={() => setArbRouteFlag('shortest')}
                    className={`rounded-md border px-2 py-1 text-xs transition-all ${
                      arbRouteFlag === 'shortest'
                        ? AMBER_ACTIVE_PILL
                        : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                    }`}
                  >
                    Kürzeste
                  </button>
                </div>
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Min. Gewinn (Mio ISK)</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={arbMinProfitM}
                  onChange={(e) => setArbMinProfitM(e.target.value)}
                  className="w-24 rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Min. Netto-Marge %</span>
                <input
                  type="number"
                  step="1"
                  value={arbMinMargin}
                  onChange={(e) => setArbMinMargin(e.target.value)}
                  className="w-20 rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[11px] text-[#98a2b3]">Marktgruppe</span>
                <select
                  value={arbGroupId ?? ''}
                  onChange={(e) => setArbGroupId(e.target.value ? Number(e.target.value) : null)}
                  className="max-w-[190px] rounded-lg border border-white/[0.1] bg-[#0c0f14] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/50 focus:outline-none"
                >
                  <option value="">Alle Gruppen</option>
                  {topGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  disabled={arbLoading}
                  onClick={() => void runArbitrageScan(true)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-all disabled:opacity-45 ${AMBER_PRIMARY_BTN}`}
                >
                  <Radar className={`h-3.5 w-3.5 ${arbLoading ? 'animate-spin' : ''}`} />
                  <span>{arbLoading ? 'Berechne & Routen…' : 'Arbitrage scannen'}</span>
                </button>
              </div>
            </div>

            {arbMeta && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0d1016] px-3 py-2 text-[11px] text-[#98a2b3]">
                <span>
                  Verglichene Regionen:{' '}
                  <strong className="text-[#e2e8f0]">{arbMeta.scannedRegionIds.length}</strong> ·{' '}
                  {arbMode === 'instant'
                    ? `Netto nach ${parsedFees.salesTaxPct}% Sales Tax (Orderbuch-Volumen exakt abgeglichen)`
                    : `Netto nach ${parsedFees.salesTaxPct}% Sales Tax + ${parsedFees.brokerFeePct}% Broker Fee`}
                  {arbMeta.routesResolved > 0 && (
                    <span className="ml-2 text-[#fde68a]">
                      ({arbMeta.routesResolved} neue Routen dauerhaft gecacht)
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3 w-3 text-[#667085]" />
                  <span>Sortierung:</span>
                  {(
                    [
                      ['profit', 'Netto-Gewinn'],
                      ['isk_m3', 'ISK / m³'],
                      ['margin', 'Netto-Marge %'],
                      ['jumps', 'Wenigste Jumps'],
                      ['capital', 'Kapitalbedarf'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setArbSort(key)}
                      className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                        arbSort === key
                          ? 'bg-[#451a03] text-[#fef3c7]'
                          : 'text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#0b0e13]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#10141c] font-mono text-[10px] tracking-wider text-[#98a2b3] uppercase">
                    <th className="px-3 py-2.5">Item</th>
                    <th className="px-3 py-2.5">Kaufen (Quelle)</th>
                    <th className="px-3 py-2.5">Verkaufen (Ziel)</th>
                    <th className="px-3 py-2.5 text-center">Jumps</th>
                    <th className="px-3 py-2.5 text-right">Menge & Kapital</th>
                    <th className="px-3 py-2.5 text-right">Netto-Marge</th>
                    <th className="px-3 py-2.5 text-right">Netto-Gewinn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {sortedArbitrage.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#98a2b3]">
                        Keine Arbitrage-Treffer für diese Filter. Tipp: Oben mindestens 2 Hubs (z. B. Jita + Amarr/Dodixie) oder eine Region für Stations-Arbitrage per{' '}
                        <strong className="text-[#fde68a]">„Gewählte Hubs scannen“</strong> laden.
                      </td>
                    </tr>
                  ) : (
                    sortedArbitrage.map((row) => {
                      const jumpBadgeCls =
                        row.jumps == null
                          ? 'border-white/[0.1] bg-white/[0.04] text-[#98a2b3]'
                          : row.jumps === 0
                            ? 'border-[#4ade80]/45 bg-[#065f46]/65 text-[#dcfce7]'
                            : row.jumps <= 10
                              ? 'border-[#fbbf24]/45 bg-[#451a03]/75 text-[#fef3c7]'
                              : row.jumps <= 25
                                ? 'border-[#fcd34d]/30 bg-[#1f180b] text-[#fde68a]'
                                : 'border-white/[0.12] bg-white/[0.05] text-[#cbd5e1]';

                      return (
                        <tr
                          key={row.id}
                          onClick={() => onOpenItemInMarket(row.typeId, row.sellRegionId)}
                          className="cursor-pointer transition-colors hover:bg-[#451a03]/20"
                        >
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-[#f3f5f8]">{row.itemName}</div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#667085]">
                              {row.sameRegion ? (
                                <span className="rounded border border-[#fbbf24]/30 bg-[#451a03]/45 px-1.5 py-0.2 text-[#fde68a]">
                                  Station-Arbitrage
                                </span>
                              ) : (
                                <span>Cross-Region</span>
                              )}
                              {row.groupName && <span>· {row.groupName}</span>}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-mono text-[10px] font-semibold ${getEveSecColorClass(row.buySecurity)}`}
                              >
                                {formatSec(row.buySecurity)}
                              </span>
                              <span className="truncate font-medium text-[#e2e8f0]" title={row.buyStationName}>
                                {shortenStationName(row.buyStationName)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#98a2b3]">
                              <span>{row.buyRegionName}</span>
                              <span className="text-[#fde68a]">{formatIsk(row.buyPrice, true)}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-mono text-[10px] font-semibold ${getEveSecColorClass(row.sellSecurity)}`}
                              >
                                {formatSec(row.sellSecurity)}
                              </span>
                              <span className="truncate font-medium text-[#e2e8f0]" title={row.sellStationName}>
                                {shortenStationName(row.sellStationName)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#98a2b3]">
                              <span>{row.sellRegionName}</span>
                              <span className="text-[#86efac]">{formatIsk(row.sellPrice, true)}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              title={
                                row.jumps != null
                                  ? `${row.jumps} Jumps (${row.routeFlag === 'secure' ? 'Sicher / Highsec' : 'Kürzeste Route'})`
                                  : 'Route noch nicht aufgelöst oder nicht erreichbar'
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${jumpBadgeCls}`}
                            >
                              <Navigation className="h-3 w-3" />
                              <span>{row.jumps != null ? `${row.jumps} J` : '—'}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-[#e2e8f0]">{formatNumber(row.tradableQty)} Stk</div>
                            <div className="text-[11px] text-[#667085]">
                              Kap: {formatIskCompact(row.totalCapital)}
                              {row.totalVolumeM3 != null && (
                                <span
                                  className="ml-1.5 text-[#94a3b8]"
                                  title={
                                    row.unitVolumeM3 != null
                                      ? `Verpacktes Volumen: ${formatVolumeM3(row.unitVolumeM3)} / Stk`
                                      : undefined
                                  }
                                >
                                  · {formatVolumeM3(row.totalVolumeM3)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="font-semibold text-[#86efac]">
                              {formatPct(row.netMarginPct, true)}
                            </div>
                            <div className="text-[11px] text-[#667085]">
                              +{formatIskCompact(row.netProfitPerUnit)} / Stk
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div className="text-sm font-bold text-[#fef3c7]">
                              +{formatIskCompact(row.totalNetProfit)} ISK
                            </div>
                            <div className="text-[10px] text-[#98a2b3]">
                              {row.iskPerM3 != null && (
                                <span className="font-semibold text-[#7dd3fc]">
                                  {formatIskCompact(row.iskPerM3)} ISK/m³
                                </span>
                              )}
                              {row.iskPerM3 != null && ' · '}
                              {row.dailyVolumeDest != null
                                ? `Ziel Ø ${formatNumber(row.dailyVolumeDest)} Stk/T`
                                : row.mode === 'instant'
                                  ? 'Sofort ausführbar'
                                  : 'Sell-Listing'}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
