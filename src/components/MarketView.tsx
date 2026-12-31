import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Database,
  Globe,
  Info,
  MapPin,
  Minus,
  Radar,
  RefreshCw,
  Search,
  Settings,
  Square,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  EsiStats,
  ExcludeFlags,
  MarketGroup,
  MarketItem,
  MarketItemDetail,
  RegionInfo,
  SyncEstimate,
  SyncJobStatus,
} from '../../shared/types.ts';
import {
  calcMedian as calcMedianValue,
  maxPositive,
  minPositive,
} from '../../shared/tradingMath.ts';
import {
  formatDateTime,
  formatIsk,
  formatIskCompact,
  formatIskShort,
  formatNumber,
  formatShortDate,
  formatVolumeM3,
  getEveSecColorClass,
  shortenStationName,
} from '../lib/format.ts';
import { ConfirmModal } from './ConfirmModal.tsx';
import { MarketCompareModal } from './MarketCompareModal.tsx';
import {
  MarketLiquidityCard,
  type LiquidityBandKey,
  type LiquidityDays,
} from './MarketLiquidityCard.tsx';
import { CryoCheckbox } from './ModernControls.tsx';

type RangeKey = '500' | '365' | '90' | '30' | '15' | '5' | 'live';

interface MarketViewProps {
  regions: RegionInfo[];
  defaultRegionId: number;
  excludeFlags: ExcludeFlags;
  syncStatus: SyncJobStatus;
  advancedMode: boolean;
  onSetAdvancedMode: (value: boolean) => void;
  onOpenScanner?: () => void;
  onUpdateExcludeFlags: (flags: ExcludeFlags) => void;
  onNotify: (level: 'info' | 'success' | 'warn' | 'error', message: string) => void;
  onRegionsUpdated: (regions: RegionInfo[]) => void;
  externalSelection?: { typeId: number; regionId: number; seq: number } | null;
}

const EXCLUDE_LABELS: Array<{ key: keyof ExcludeFlags; label: string }> = [
  { key: 'nullsec', label: 'Nullsec' },
  { key: 'lowsec', label: 'Lowsec' },
  { key: 'highsec', label: 'Highsec' },
  { key: 'npcStations', label: 'NPC Stations' },
  { key: 'playerStations', label: 'Player Stations' },
];

const RECENT_ITEMS_STORAGE_KEY = 'cryo_ops_recent_market_items';
const MAX_RECENT_ITEMS = 50;

function readRecentTypeIds(): number[] {
  try {
    const raw = localStorage.getItem(RECENT_ITEMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0)
      .slice(0, MAX_RECENT_ITEMS);
  } catch {
    return [];
  }
}

function getSellPriceColorClass(
  price: number | null | undefined,
  weightedMedian: number | null | undefined,
): string {
  if (price == null || weightedMedian == null) return 'text-[#cbd5e1]';
  const diff = price - weightedMedian;
  if (diff < -1e-6) return 'text-[#86efac]';
  if (diff > 1e-6) return 'text-[#fda4af]';
  return 'text-[#fcd34d]';
}

function calcWeightedBuyMedian(
  median5d: number | null | undefined,
  median30d: number | null | undefined,
): number | null {
  if (median5d == null || median30d == null) return null;
  return median5d * 0.7 + median30d * 0.3;
}

function getBuyAmpelColorClass(
  price: number | null | undefined,
  weightedMedian: number | null | undefined,
): string {
  if (price == null || weightedMedian == null) return 'text-[#cbd5e1]';
  const diff = price - weightedMedian;
  if (diff > 1e-6) return 'text-[#86efac]';
  if (diff < -1e-6) return 'text-[#fda4af]';
  return 'text-[#fcd34d]';
}

function getBuyAmpelTitle(
  price: number | null | undefined,
  _median5d: number | null | undefined,
  _median30d: number | null | undefined,
  weightedMedian: number | null | undefined,
): string | undefined {
  if (price == null || weightedMedian == null || weightedMedian <= 0) {
    return undefined;
  }
  const diff = price - weightedMedian;
  const pct = (diff / weightedMedian) * 100;
  const absPct = Math.abs(pct).toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  if (diff > 1e-6) {
    return `Median: ${formatIsk(weightedMedian, true)} (+${absPct} % über Median)`;
  }
  if (diff < -1e-6) {
    return `Median: ${formatIsk(weightedMedian, true)} (−${absPct} % unter Median)`;
  }
  return `Median: ${formatIsk(weightedMedian, true)} (entspricht Median)`;
}

interface TrendMetric {
  label: string;
  pct: number | null;
  title: string;
}

function calcTrendMetric(
  history: MarketItemDetail['history'],
  days: number,
): TrendMetric {
  const slice = history.slice(-days);
  if (slice.length < 2) {
    return {
      label: `Trend (${days} Tage)`,
      pct: null,
      title: `${days}-Tage-Trend: nicht genügend Historiendaten vorhanden`,
    };
  }
  const first = slice[0];
  const last = slice[slice.length - 1];
  if (!Number.isFinite(first.average) || first.average <= 0 || !Number.isFinite(last.average)) {
    return {
      label: `Trend (${days} Tage)`,
      pct: null,
      title: `${days}-Tage-Trend: keine gültige Basis`,
    };
  }
  const pct = ((last.average - first.average) / first.average) * 100;
  return {
    label: `Trend (${days} Tage)`,
    pct,
    title: `${days}-Tage-Trend: von ${formatIsk(first.average, true)} (${formatShortDate(first.date)}) auf ${formatIsk(last.average, true)} (${formatShortDate(last.date)})`,
  };
}

function calcLiveTrendMetric(snapshots: MarketItemDetail['snapshots']): TrendMetric {
  const series = snapshots
    .map((s) => ({ fetchedAt: s.fetchedAt, val: s.sellMin ?? s.buyMax }))
    .filter((p): p is { fetchedAt: string; val: number } => p.val != null && Number.isFinite(p.val) && p.val > 0);
  if (series.length < 2) {
    return {
      label: 'Trend (Tag / Live)',
      pct: null,
      title: 'Live-Trend: mindestens 2 Snapshots nötig',
    };
  }
  const first = series[0];
  const last = series[series.length - 1];
  const pct = ((last.val - first.val) / first.val) * 100;
  return {
    label: 'Trend (Tag / Live)',
    pct,
    title: `Live-Trend (Sell Min): von ${formatIsk(first.val, true)} (${formatDateTime(first.fetchedAt)}) auf ${formatIsk(last.val, true)} (${formatDateTime(last.fetchedAt)})`,
  };
}

function formatTrendPct(pct: number | null): string {
  if (pct == null || !Number.isFinite(pct)) return '—';
  const sign = pct > 0.05 ? '+' : pct < -0.05 ? '−' : '';
  const abs = Math.abs(pct).toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${sign}${abs} %`;
}

export function MarketView({
  regions,
  defaultRegionId,
  excludeFlags,
  syncStatus,
  advancedMode,
  onSetAdvancedMode,
  onOpenScanner,
  onUpdateExcludeFlags,
  onNotify,
  onRegionsUpdated,
  externalSelection,
}: MarketViewProps) {
  const [regionId, setRegionId] = useState<number>(externalSelection?.regionId ?? defaultRegionId);
  const [groups, setGroups] = useState<MarketGroup[]>([]);
  const [groupsLoadedOnce, setGroupsLoadedOnce] = useState(false);
  const [groupSyncRequested, setGroupSyncRequested] = useState(false);
  const [groupSyncError, setGroupSyncError] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<number>>(new Set());
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<MarketItem[]>([]);
  const [focusedTypeId, setFocusedTypeId] = useState<number | null>(null);
  const [recentTypeIds, setRecentTypeIds] = useState<number[]>(() => readRecentTypeIds());
  const [itemDetail, setItemDetail] = useState<MarketItemDetail | null>(null);
  const [range, setRange] = useState<RangeKey>('30');
  const [showMedian, setShowMedian] = useState(false);
  const [showRange, setShowRange] = useState(true);
  const [showLiquidity, setShowLiquidity] = useState(false);
  const [liquidityDays, setLiquidityDays] = useState<LiquidityDays>(14);
  const [liquidityBand, setLiquidityBand] = useState<LiquidityBandKey>('pct5');
  const [syncBothInAdvanced, setSyncBothInAdvanced] = useState(false);
  const [stats, setStats] = useState<EsiStats | null>(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [lookingUpEsi, setLookingUpEsi] = useState(false);
  const [resolvingBook, setResolvingBook] = useState<'sell' | 'buy' | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<MarketItem[]>([]);
  const [pendingEstimate, setPendingEstimate] = useState<{
    estimate: SyncEstimate;
    typeIds: number[];
    includeHistory: boolean;
    includeOrders: boolean;
    forceHistory: boolean;
  } | null>(null);

  const hubRegions = useMemo(() => regions.filter((r) => r.isHub), [regions]);
  const isShowingRecent = !search.trim() && selectedGroupId == null;
  const recentKey = isShowingRecent ? recentTypeIds.join(',') : '';

  const recordRecentItems = useCallback((ids: number[]) => {
    const valid = ids.filter((id) => Number.isInteger(id) && id > 0);
    if (valid.length === 0) return;
    setRecentTypeIds((prev) => {
      const merged = Array.from(new Set([...valid, ...prev])).slice(0, MAX_RECENT_ITEMS);
      try {
        localStorage.setItem(RECENT_ITEMS_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // ignore storage errors
      }
      return merged;
    });
  }, []);

  const excludeQueryString = useMemo(() => {
    const p = new URLSearchParams();
    p.set('regionId', String(regionId));
    p.set('nullsec', String(excludeFlags.nullsec));
    p.set('lowsec', String(excludeFlags.lowsec));
    p.set('highsec', String(excludeFlags.highsec));
    p.set('npcStations', String(excludeFlags.npcStations));
    p.set('playerStations', String(excludeFlags.playerStations));
    return p.toString();
  }, [regionId, excludeFlags]);

  const loadGroupsAndStats = useCallback(async () => {
    try {
      const [gRes, sRes] = await Promise.all([
        fetch('/api/market/groups'),
        fetch('/api/market/stats'),
      ]);
      if (gRes.ok) {
        const gData = await gRes.json();
        setGroups(gData.groups ?? []);
      }
      if (sRes.ok) {
        const sData = await sRes.json();
        setStats(sData.stats ?? null);
      }
    } catch {
      // ignore
    } finally {
      setGroupsLoadedOnce(true);
    }
  }, []);

  const itemsAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      itemsAbortRef.current?.abort();
      detailAbortRef.current?.abort();
    };
  }, []);

  const loadItems = useCallback(async () => {
    itemsAbortRef.current?.abort();
    const trimmed = search.trim();
    if (!trimmed && selectedGroupId == null) {
      if (!recentKey) {
        setItems([]);
        setLoadingItems(false);
        return;
      }
      const controller = new AbortController();
      itemsAbortRef.current = controller;
      setLoadingItems(true);
      try {
        const p = new URLSearchParams(excludeQueryString);
        p.set('typeIds', recentKey);
        p.set('limit', String(MAX_RECENT_ITEMS));
        const res = await fetch(`/api/market/items?${p.toString()}`, { signal: controller.signal });
        if (res.ok && !controller.signal.aborted) {
          const data = await res.json();
          setItems(data.items ?? []);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      } finally {
        if (!controller.signal.aborted) setLoadingItems(false);
      }
      return;
    }

    const controller = new AbortController();
    itemsAbortRef.current = controller;
    setLoadingItems(true);
    try {
      const p = new URLSearchParams(excludeQueryString);
      if (trimmed) p.set('q', trimmed);
      if (selectedGroupId != null) p.set('groupId', String(selectedGroupId));
      p.set('limit', '200');
      const res = await fetch(`/api/market/items?${p.toString()}`, { signal: controller.signal });
      if (res.ok && !controller.signal.aborted) {
        const data = await res.json();
        setItems(data.items ?? []);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
    } finally {
      if (!controller.signal.aborted) setLoadingItems(false);
    }
  }, [excludeQueryString, search, selectedGroupId, recentKey]);

  const loadItemDetail = useCallback(
    async (typeId: number) => {
      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;
      try {
        const res = await fetch(`/api/market/items/${typeId}?${excludeQueryString}`, {
          signal: controller.signal,
        });
        if (res.ok && !controller.signal.aborted) {
          const data = (await res.json()) as MarketItemDetail;
          setItemDetail(data);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    },
    [excludeQueryString],
  );

  useEffect(() => {
    void loadGroupsAndStats();
  }, [loadGroupsAndStats]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadItems();
    }, 150);
    return () => clearTimeout(t);
  }, [loadItems]);

  useEffect(() => {
    if (!externalSelection) return;
    setRegionId(externalSelection.regionId);
    setFocusedTypeId(externalSelection.typeId);
    recordRecentItems([externalSelection.typeId]);
  }, [externalSelection, recordRecentItems]);

  useEffect(() => {
    if (focusedTypeId != null) {
      void loadItemDetail(focusedTypeId);
    }
  }, [focusedTypeId, loadItemDetail]);

  // Reload data when an ESI sync finishes
  useEffect(() => {
    if (!syncStatus.running && syncStatus.finishedAt) {
      void loadGroupsAndStats();
      void loadItems();
      if (focusedTypeId != null) void loadItemDetail(focusedTypeId);
    }
  }, [syncStatus.running, syncStatus.finishedAt, loadGroupsAndStats, loadItems, loadItemDetail, focusedTypeId]);

  const groupChildrenMap = useMemo(() => {
    const map = new Map<number | null, MarketGroup[]>();
    for (const g of groups) {
      const list = map.get(g.parentGroupId) ?? [];
      list.push(g);
      map.set(g.parentGroupId, list);
    }
    return map;
  }, [groups]);

  const toggleGroupExpand = async (group: MarketGroup) => {
    const next = new Set(expandedGroups);
    if (next.has(group.marketGroupId)) {
      next.delete(group.marketGroupId);
      setExpandedGroups(next);
      return;
    }
    next.add(group.marketGroupId);
    setExpandedGroups(next);
    if (!group.loaded) {
      try {
        const res = await fetch(`/api/market/groups/${group.marketGroupId}/load`, { method: 'POST' });
        if (res.ok) {
          const data = await res.json();
          setGroups(data.groups ?? []);
          void loadItems();
        }
      } catch {
        // ignore
      }
    }
  };

  const handleSyncGroups = async () => {
    setGroupSyncRequested(true);
    setGroupSyncError(null);
    try {
      const res = await fetch('/api/market/groups/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error ?? `Marktgruppen-Abruf fehlgeschlagen (HTTP ${res.status}).`);
      }
      onNotify('info', 'EVE-Marktgruppen werden gedrosselt aus ESI geladen…');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fehler beim Gruppen-Sync';
      setGroupSyncError(msg);
      onNotify('error', msg);
    }
  };

  const handleSyncRegions = async () => {
    try {
      const res = await fetch('/api/market/regions/sync', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        onRegionsUpdated(data.regions ?? []);
        onNotify('success', `${data.count} Regionen aus ESI geladen.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Fehler beim Regionen-Sync');
    }
  };

  const handleEsiSearch = async () => {
    const q = search.trim();
    if (!q) return;
    setLookingUpEsi(true);
    try {
      const res = await fetch('/api/market/items/lookup-esi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Suche fehlgeschlagen');
      const found = (data.found ?? []) as Array<{ typeId: number; name: string }>;
      if (found.length === 0) {
        onNotify('warn', `Kein exakter Treffer für "${q}" in ESI gefunden.`);
      } else {
        onNotify('success', `${found.map((f) => f.name).join(', ')} in lokaler DB gespeichert.`);
        recordRecentItems(found.map((f) => f.typeId));
        setFocusedTypeId(found[0].typeId);
        await loadItems();
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'ESI-Suche fehlgeschlagen');
    } finally {
      setLookingUpEsi(false);
    }
  };

  const resolveSyncMode = () => {
    const syncBoth = advancedMode && syncBothInAdvanced;
    if (syncBoth) {
      return { includeHistory: true, includeOrders: true, forceHistory: false };
    }
    if (range === 'live') {
      return { includeHistory: false, includeOrders: true, forceHistory: false };
    }
    return { includeHistory: true, includeOrders: false, forceHistory: false };
  };

  const triggerPriceSync = async (
    typeIds: number[],
    modeOverride?: { includeHistory: boolean; includeOrders: boolean; forceHistory?: boolean },
  ) => {
    if (typeIds.length === 0) {
      onNotify('warn', 'Bitte wähle zuerst mindestens ein Item oder eine Gruppe aus.');
      return;
    }
    recordRecentItems(typeIds);
    const mode = modeOverride
      ? {
          includeHistory: modeOverride.includeHistory,
          includeOrders: modeOverride.includeOrders,
          forceHistory: modeOverride.forceHistory ?? false,
        }
      : resolveSyncMode();
    try {
      const estRes = await fetch('/api/market/sync/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionId, typeIds, ...mode }),
      });
      if (!estRes.ok) throw new Error('Schätzung fehlgeschlagen');
      const { estimate } = (await estRes.json()) as { estimate: SyncEstimate };

      if (estimate.totalRequests === 0) {
        onNotify('info', 'Alle gewählten Items sind bereits aktuell.');
        return;
      }

      if (estimate.warningLevel !== 'none') {
        setPendingEstimate({
          estimate,
          typeIds,
          includeHistory: mode.includeHistory,
          includeOrders: mode.includeOrders,
          forceHistory: mode.includeHistory && (estimate.historyWithinRule ?? 0) > 0,
        });
        return;
      }

      await startConfirmedSync(typeIds, mode);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Fehler bei der Preisanfrage');
    }
  };

  const startConfirmedSync = async (
    typeIds: number[],
    mode: { includeHistory: boolean; includeOrders: boolean; forceHistory: boolean },
  ) => {
    setPendingEstimate(null);
    const res = await fetch('/api/market/sync/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regionId, typeIds, ...mode }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      onNotify('error', errData.error ?? 'Start fehlgeschlagen');
    }
  };

  const handleAbort = async () => {
    await fetch('/api/market/sync/abort', { method: 'POST' });
  };

  const handleResolveBookStations = async (
    bookKey: 'sell' | 'buy',
    orders: MarketItemDetail['topSellOrders'],
  ) => {
    if (!orders || orders.length === 0 || focusedTypeId == null) return;
    setResolvingBook(bookKey);
    try {
      const uniqueLocations = Array.from(
        new Map(
          orders.map((o) => [o.locationId, { locationId: o.locationId, systemId: o.systemId }]),
        ).values(),
      );
      const res = await fetch('/api/market/stations/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locations: uniqueLocations }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Auflösung fehlgeschlagen');
      await loadItemDetail(focusedTypeId);

      const npc = Number(data.npcResolved ?? 0);
      const sys = Number(data.systemsResolved ?? 0);
      const players = Number(data.playerStructures ?? 0);
      if (players > 0) {
        onNotify(
          'info',
          `${npc} NPC-Station(en) und ${sys} Systemname(n) aktualisiert. Echte Namen von ${players} Spielerstation(en) gibt EVE ESI nur per EVE-SSO-Login frei.`,
        );
      } else if (npc > 0) {
        onNotify('success', `${npc} Stationsname(n) aus ESI aufgelöst.`);
      } else {
        onNotify('info', 'Alle sichtbaren Stationen sind bereits aufgelöst.');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Fehler beim Auflösen der Stationen');
    } finally {
      setResolvingBook(null);
    }
  };

  const chartData = useMemo<
    Array<{
      label: string;
      primary: number;
      volume: number;
      orderCount: number;
      sellMin?: number | null;
      buyMax?: number | null;
      highest?: number;
      lowest?: number;
      fullDate?: string;
    }>
  >(() => {
    if (!itemDetail) return [];
    if (range === 'live') {
      return itemDetail.snapshots.map((s) => ({
        label: new Date(s.fetchedAt).toLocaleString('de-DE', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        primary: s.sellMin ?? s.buyMax ?? 0,
        sellMin: s.sellMin,
        buyMax: s.buyMax,
        volume: s.totalVolume,
        orderCount: s.orderCount,
      }));
    }
    const days = Number(range);
    return itemDetail.history.slice(-days).map((h) => ({
      label: formatShortDate(h.date),
      fullDate: h.date,
      primary: h.average,
      highest: h.highest,
      lowest: h.lowest,
      volume: h.volume,
      orderCount: h.orderCount,
    }));
  }, [itemDetail, range]);

  const formatCountCompact = (value: number): string => {
    if (!Number.isFinite(value)) return '0';
    const abs = Math.abs(value);
    if (abs >= 1_000_000_000) {
      return `${(value / 1_000_000_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mrd`;
    }
    if (abs >= 1_000_000) {
      return `${(value / 1_000_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mio`;
    }
    if (abs >= 1_000) {
      return `${(value / 1_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} K`;
    }
    return Math.round(value).toLocaleString('de-DE');
  };

  const formatAxisIsk = (value: number): string => {
    if (!Number.isFinite(value)) return '0';
    const abs = Math.abs(value);
    const fmt = (n: number) =>
      n.toLocaleString('de-DE', {
        minimumFractionDigits: 0,
        maximumFractionDigits: Math.abs(n) >= 100 ? 1 : 2,
      });
    if (abs >= 1_000_000_000) return `${fmt(value / 1_000_000_000)} B`;
    if (abs >= 1_000_000) return `${fmt(value / 1_000_000)} M`;
    if (abs >= 1_000) return `${fmt(value / 1_000)} K`;
    return fmt(value);
  };

  const yAxisScale = useMemo<{
    domain: [number, number] | ['auto', 'auto'];
    ticks?: number[];
  }>(() => {
    const values =
      range === 'live'
        ? chartData
            .flatMap((d) => [d.sellMin, d.buyMax])
            .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0)
        : chartData
            .flatMap((d) => (showRange ? [d.primary, d.highest, d.lowest] : [d.primary]))
            .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
    if (values.length === 0) return { domain: ['auto', 'auto'] };

    const rawMin = minPositive(values);
    const rawMax = maxPositive(values);
    if (rawMin == null || rawMax == null) return { domain: ['auto', 'auto'] };
    const rawSpan = rawMax - rawMin;
    const effectiveSpan = rawSpan > 0 ? rawSpan : Math.max(rawMin * 0.1, 1);

    const roughStep = effectiveSpan / 4;
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const normalized = roughStep / magnitude;
    let niceMultiplier = 1;
    if (normalized <= 1) niceMultiplier = 1;
    else if (normalized <= 2) niceMultiplier = 2;
    else if (normalized <= 2.5) niceMultiplier = 2.5;
    else if (normalized <= 5) niceMultiplier = 5;
    else niceMultiplier = 10;
    const step = niceMultiplier * magnitude;

    const pad = rawSpan > 0 ? rawSpan * 0.08 : effectiveSpan * 0.5;
    const niceMin = Math.max(0, Math.floor((rawMin - pad) / step) * step);
    const niceMax = Math.ceil((rawMax + pad) / step) * step;

    const ticks: number[] = [];
    const count = Math.round((niceMax - niceMin) / step);
    for (let i = 0; i <= Math.min(count, 8); i++) {
      ticks.push(Number((niceMin + i * step).toPrecision(10)));
    }
    return { domain: [niceMin, niceMax], ticks };
  }, [chartData, range, showRange]);

  const medianPrice = useMemo<number | null>(() => {
    if (range === 'live') return null;
    return calcMedianValue(chartData.map((d) => d.primary));
  }, [chartData, range]);

  const periodStats = useMemo(() => {
    if (chartData.length === 0) return null;
    if (range === 'live') {
      let highest: number | null = null;
      let highestLabel = '';
      let lowest: number | null = null;
      let lowestLabel = '';
      for (const d of chartData) {
        const candidates = [d.sellMin, d.buyMax].filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0,
        );
        for (const v of candidates) {
          if (highest == null || v > highest) {
            highest = v;
            highestLabel = d.label;
          }
          if (lowest == null || v < lowest) {
            lowest = v;
            lowestLabel = d.label;
          }
        }
      }
      const latest = chartData[chartData.length - 1];
      return {
        isLive: true,
        highest,
        highestSub: highestLabel ? `am ${highestLabel}` : '',
        lowest,
        lowestSub: lowestLabel ? `am ${lowestLabel}` : '',
        volumeMain: latest?.volume ?? 0,
        volumeSub: 'aktueller Snapshot',
        ordersMain: latest?.orderCount ?? 0,
        ordersSub: 'aktive Orders',
      };
    }

    let highest: number | null = null;
    let highestDate = '';
    let lowest: number | null = null;
    let lowestDate = '';
    let totalVolume = 0;
    let totalOrders = 0;

    for (const d of chartData) {
      const hi = d.highest ?? d.primary;
      const lo = d.lowest ?? d.primary;
      if (Number.isFinite(hi) && hi > 0 && (highest == null || hi > highest)) {
        highest = hi;
        highestDate = d.label;
      }
      if (Number.isFinite(lo) && lo > 0 && (lowest == null || lo < lowest)) {
        lowest = lo;
        lowestDate = d.label;
      }
      if (Number.isFinite(d.volume) && d.volume > 0) totalVolume += d.volume;
      if (Number.isFinite(d.orderCount) && d.orderCount > 0) totalOrders += d.orderCount;
    }

    const days = chartData.length;
    return {
      isLive: false,
      highest,
      highestSub: highestDate ? `am ${highestDate}` : '',
      lowest,
      lowestSub: lowestDate ? `am ${lowestDate}` : '',
      volumeMain: totalVolume,
      volumeSub: `Ø ${formatCountCompact(totalVolume / days)} / Tag`,
      ordersMain: totalOrders,
      ordersSub: `Ø ${formatNumber(totalOrders / days)} / Tag`,
    };
  }, [chartData, range]);

  // Fast local autocomplete suggestions without hiding the group tree
  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const p = new URLSearchParams(excludeQueryString);
        p.set('q', q);
        p.set('limit', '8');
        const res = await fetch(`/api/market/items?${p.toString()}`);
        if (res.ok && !cancelled) {
          const data = await res.json();
          setSuggestions(data.items ?? []);
        }
      } catch {
        // ignore
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [search, excludeQueryString]);

  const groupSuggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    return groups.filter((g) => g.name.toLowerCase().includes(q)).slice(0, 4);
  }, [groups, search]);

  const expandParentChain = (groupId: number) => {
    const byId = new Map(groups.map((g) => [g.marketGroupId, g]));
    const next = new Set(expandedGroups);
    let cur = byId.get(groupId);
    while (cur && cur.parentGroupId != null) {
      next.add(cur.parentGroupId);
      cur = byId.get(cur.parentGroupId);
    }
    setExpandedGroups(next);
  };

  const renderGroupTree = (parentId: number | null, depth = 0) => {
    const list = groupChildrenMap.get(parentId) ?? [];
    if (list.length === 0) return null;
    return list.map((g) => {
      const isExpanded = expandedGroups.has(g.marketGroupId);
      const isSelected = selectedGroupId === g.marketGroupId;
      const hasChildren = g.childCount > 0 || !g.loaded;
      return (
        <div key={g.marketGroupId}>
          <div
            className={`mx-2 flex items-center gap-1 rounded-lg border pr-2 text-xs transition-all duration-150 ${
              isSelected
                ? 'border-[#4ade80]/30 bg-[#065f46]/65 text-[#dcfce7] shadow-[0_0_14px_-5px_rgba(34,197,94,0.45)]'
                : 'border-transparent text-[#98a2b3] hover:bg-white/[0.04] hover:text-[#f3f5f8]'
            }`}
            style={{ paddingLeft: `${6 + depth * 12}px` }}
          >
            <button
              type="button"
              onClick={() => void toggleGroupExpand(g)}
              className="flex h-7 w-5 shrink-0 items-center justify-center text-[#667085] transition-colors hover:text-[#f3f5f8]"
              aria-label="Gruppe aufklappen"
            >
              {hasChildren ? (
                isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <span className="h-1 w-1 rounded-full bg-white/20" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSelectedGroupId(isSelected ? null : g.marketGroupId)}
              className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 text-left"
            >
              <span className="truncate">{g.name}</span>
              {g.typeCount > 0 && (
                <span className="font-mono text-[10px] text-[#667085] tabular-nums">{g.typeCount}</span>
              )}
            </button>
          </div>
          {isExpanded && renderGroupTree(g.marketGroupId, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] bg-[#0a0c10]/60 px-8 py-5 backdrop-blur-md">
        <div>
          <div className="font-mono text-[11px] font-medium tracking-[0.16em] text-[#98a2b3] uppercase">
            {advancedMode
              ? 'EVE Online / ESI Market Database · Erweitert'
              : 'EVE Online / ESI Market Database'}
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#f3f5f8]">
            {advancedMode ? 'Markt & Preisportal — Erweiterte Ansicht' : 'Markt & Preisportal'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-5 font-mono text-[11px] text-[#98a2b3] tabular-nums">
          <span>
            Gruppen: <strong className="text-[#f3f5f8]">{stats?.groupsLoaded ?? 0}</strong>
          </span>
          <span>
            Items: <strong className="text-[#f3f5f8]">{formatNumber(stats?.typesLoaded ?? 0)}</strong>
          </span>
          <span>
            Historie: <strong className="text-[#f3f5f8]">{formatNumber(stats?.historyRows ?? 0)}</strong>
          </span>
          <span>
            Error-Limit:{' '}
            <strong
              className={
                (syncStatus.errorLimitRemain ?? stats?.errorLimitRemain ?? 100) < 25
                  ? 'text-[#fcd34d]'
                  : 'text-[#86efac]'
              }
            >
              {syncStatus.errorLimitRemain ?? stats?.errorLimitRemain ?? '—'}
            </strong>
          </span>
          {advancedMode ? (
            <div className="flex items-center gap-2">
              {onOpenScanner && (
                <button
                  type="button"
                  onClick={onOpenScanner}
                  title="Market Scanner (Liquidity, Shortage & Arbitrage) öffnen"
                  className="flex items-center gap-1.5 rounded-lg border border-[#fbbf24]/45 bg-[#451a03]/85 px-3 py-1.5 font-sans text-xs font-medium text-[#fef3c7] shadow-[0_0_16px_-4px_rgba(251,191,36,0.42)] transition-all hover:border-[#fbbf24]/70 hover:bg-[#78350f]/80 whitespace-nowrap"
                >
                  <Radar className="h-3.5 w-3.5 text-[#fbbf24]" />
                  <span>Market Scanner</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSetAdvancedMode(false)}
                title="Zurück zur Standard-Ansicht"
                className="flex items-center gap-1.5 rounded-lg border border-[#4ade80]/45 bg-[#065f46]/85 px-3 py-1.5 font-sans text-xs font-medium text-[#dcfce7] shadow-[0_0_16px_-4px_rgba(34,197,94,0.48)] transition-all hover:bg-[#047857] whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Standard-Ansicht</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onSetAdvancedMode(true)}
              title="Erweiterte Markt-Optionen öffnen"
              aria-label="Erweiterte Markt-Optionen öffnen"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-[#171b22] text-[#98a2b3] transition-colors hover:border-[#4ade80]/55 hover:bg-[#1e232c] hover:text-[#4ade80]"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Market Groups Tree */}
        <aside className="flex w-72 shrink-0 flex-col border-r border-white/[0.07] bg-[#0e1116]">
          <div className="border-b border-white/[0.07] p-3">
            <div className="relative flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
                <input
                  type="text"
                  value={search}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setShowSuggestions(false);
                      if (advancedMode) {
                        void handleEsiSearch();
                      } else if (suggestions.length > 0) {
                        setFocusedTypeId(suggestions[0].typeId);
                        recordRecentItems([suggestions[0].typeId]);
                      }
                    }
                    if (e.key === 'Escape') setShowSuggestions(false);
                  }}
                  placeholder="Item suchen (z. B. Veldspar)"
                  className="w-full rounded-lg border border-white/[0.08] bg-[#171b22] py-1.5 pr-2.5 pl-8 text-xs text-[#f3f5f8] placeholder-[#667085] transition-colors focus:border-[#4ade80]/60 focus:outline-none"
                />
                {showSuggestions &&
                  search.trim().length >= 2 &&
                  (groupSuggestions.length > 0 || suggestions.length > 0) && (
                    <div className="absolute top-full left-0 z-40 mt-1.5 max-h-80 w-[440px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-white/10 bg-[#141820]/95 shadow-2xl shadow-black/70 backdrop-blur-md">
                      {groupSuggestions.length > 0 && (
                        <div>
                          <div className="border-b border-white/[0.06] px-3 py-1.5 font-mono text-[10px] tracking-[0.12em] text-[#667085] uppercase">
                            Marktgruppen
                          </div>
                          {groupSuggestions.map((g) => (
                            <button
                              key={g.marketGroupId}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                expandParentChain(g.marketGroupId);
                                setSelectedGroupId(g.marketGroupId);
                                setShowSuggestions(false);
                              }}
                              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs text-[#4ade80] transition-colors hover:bg-white/[0.05]"
                            >
                              <span className="truncate font-medium">{g.name}</span>
                              <span className="shrink-0 font-mono text-[10px] text-[#667085]">Gruppe</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {suggestions.length > 0 && (
                        <div className={groupSuggestions.length > 0 ? 'border-t border-white/[0.07]' : ''}>
                          <div className="border-b border-white/[0.06] px-3 py-1.5 font-mono text-[10px] tracking-[0.12em] text-[#667085] uppercase">
                            Items
                          </div>
                          {suggestions.map((s) => (
                            <button
                              key={s.typeId}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setFocusedTypeId(s.typeId);
                                recordRecentItems([s.typeId]);
                                if (s.marketGroupId != null) {
                                  expandParentChain(s.marketGroupId);
                                }
                                setShowSuggestions(false);
                              }}
                              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs text-[#f3f5f8] transition-colors hover:bg-white/[0.05]"
                            >
                              <span className="truncate">{s.name}</span>
                              {s.groupName && (
                                <span className="max-w-[160px] shrink-0 truncate text-[11px] text-[#667085]">
                                  {s.groupName}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
              </div>
              {advancedMode && (
                <button
                  type="button"
                  onClick={() => void handleEsiSearch()}
                  disabled={lookingUpEsi || !search.trim()}
                  title="Exakten Item-Namen über ESI nachschlagen und lokal speichern"
                  className="rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 text-[11px] font-medium text-[#f3f5f8] transition-colors hover:border-[#4ade80]/60 hover:bg-[#1e232c] disabled:opacity-40 whitespace-nowrap"
                >
                  {lookingUpEsi ? '…' : 'ESI'}
                </button>
              )}
            </div>
            {advancedMode && (
              <button
                type="button"
                onClick={() => void handleSyncGroups()}
                disabled={syncStatus.running}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 text-[11px] font-medium text-[#98a2b3] transition-colors hover:border-[#4ade80]/45 hover:bg-[#1e232c] hover:text-[#dcfce7] disabled:opacity-40"
              >
                <Database className="h-3 w-3" />
                <span>Marktgruppen aus ESI laden</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between px-4 py-2.5 text-[10px] font-mono tracking-[0.12em] text-[#667085] uppercase">
            <span>Marktgruppen</span>
            {selectedGroupId != null && (
              <button
                type="button"
                onClick={() => setSelectedGroupId(null)}
                className="text-[#4ade80] hover:underline"
              >
                Alle
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto pb-6">
            {(() => {
              const effectiveGroupError =
                groupSyncError ??
                (groupSyncRequested && !syncStatus.running && (syncStatus.lastError || syncStatus.failed > 0)
                  ? syncStatus.lastError ?? `${syncStatus.failed} Marktgruppe(n) konnten nicht geladen werden.`
                  : null);

              if (!groupsLoadedOnce) {
                return (
                  <p className="px-4 py-6 text-xs text-[#667085]">Lade Marktgruppen…</p>
                );
              }

              if (groups.length === 0) {
                return (
                  <div className="mx-3 mt-2 space-y-3 rounded-xl border border-white/[0.08] bg-[#131720] p-4">
                    {syncStatus.running ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-medium text-[#f3f5f8]">
                          <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[#4ade80]" />
                          <span>Lade Marktgruppen…</span>
                        </div>
                        <div className="font-mono text-[11px] text-[#98a2b3] tabular-nums">
                          {syncStatus.completed} / {syncStatus.total || '…'}
                          {syncStatus.failed > 0 ? ` · ${syncStatus.failed} Fehler` : ''}
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className="h-full rounded-full bg-[#22c55e] shadow-[0_0_10px_rgba(34,197,94,0.65)] transition-all"
                            style={{
                              width: `${syncStatus.total > 0 ? Math.min(100, (syncStatus.completed / syncStatus.total) * 100) : 12}%`,
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAbort()}
                          className="w-full rounded-lg border border-white/[0.1] bg-[#1a1f29] px-3 py-1.5 text-xs font-medium text-[#d5d9e0] transition-colors hover:border-[#fda4af]/40 hover:text-[#fecdd3]"
                        >
                          Abbrechen
                        </button>
                      </div>
                    ) : effectiveGroupError ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2 text-xs leading-relaxed text-[#fef08a]">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#fcd34d]" />
                          <span>{effectiveGroupError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSyncGroups()}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#fcd34d] px-3 py-2 text-xs font-semibold text-[#1a1406] transition-colors hover:bg-[#fde68a]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Erneut versuchen (Retry)</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs leading-relaxed text-[#98a2b3]">
                          Noch keine Marktgruppen lokal gespeichert. Lade sie einmalig von EVE ESI, um alle Kategorien und Items zu durchsuchen.
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleSyncGroups()}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#4ade80]/45 bg-[#065f46] px-3 py-2 text-xs font-semibold text-[#dcfce7] shadow-[0_0_20px_-4px_rgba(34,197,94,0.48)] transition-all hover:bg-[#047857]"
                        >
                          <Database className="h-3.5 w-3.5" />
                          <span>Marktgruppen laden</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <>
                  {effectiveGroupError && (
                    <div className="mx-3 mb-2 space-y-2 rounded-xl border border-[#fcd34d]/30 bg-[#fcd34d]/[0.07] p-3">
                      <div className="flex items-start gap-2 text-[11px] leading-relaxed text-[#fef08a]">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fcd34d]" />
                        <span>{effectiveGroupError}</span>
                      </div>
                      <button
                        type="button"
                        disabled={syncStatus.running}
                        onClick={() => void handleSyncGroups()}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#fcd34d] px-2.5 py-1.5 text-[11px] font-semibold text-[#1a1406] transition-colors hover:bg-[#fde68a] disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Fehlende Gruppen erneut laden (Retry)</span>
                      </button>
                    </div>
                  )}
                  {renderGroupTree(null, 0)}
                </>
              );
            })()}
          </div>
        </aside>

        {/* Right: Filters, Chart, Items Table */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-7 py-5">
          {/* Region & Hub Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {hubRegions.map((hub) => (
                <button
                  key={hub.regionId}
                  type="button"
                  onClick={() => setRegionId(hub.regionId)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    regionId === hub.regionId
                      ? 'border-[#4ade80]/45 bg-[#065f46]/85 text-[#dcfce7] shadow-[0_0_16px_-4px_rgba(34,197,94,0.48)]'
                      : 'border-white/[0.08] bg-[#171b22] text-[#98a2b3] hover:border-white/[0.16] hover:text-[#f3f5f8]'
                  }`}
                >
                  {hub.hubName}
                </button>
              ))}
              <select
                value={regionId}
                onChange={(e) => setRegionId(Number(e.target.value))}
                className="rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1 text-xs text-[#f3f5f8] transition-colors focus:border-[#4ade80]/60 focus:outline-none"
              >
                {regions.map((r) => (
                  <option key={r.regionId} value={r.regionId}>
                    {r.hubName ? `${r.hubName} — ${r.name}` : r.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleSyncRegions()}
                className="rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1 text-[11px] text-[#98a2b3] transition-colors hover:border-white/[0.16] hover:text-[#f3f5f8]"
                title="Alle EVE-Regionen von ESI laden"
              >
                Alle Regionen
              </button>
            </div>

            <div className="flex items-center gap-2">
              {syncStatus.running ? (
                <button
                  type="button"
                  onClick={() => void handleAbort()}
                  className="flex items-center gap-1.5 rounded-lg bg-[#fda4af] px-3 py-1.5 text-xs font-semibold text-[#1a0b0e] transition-colors hover:bg-[#fecdd3] whitespace-nowrap"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Abbrechen</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void triggerPriceSync(
                      focusedTypeId != null
                        ? [focusedTypeId]
                        : items.map((i) => i.typeId),
                    )
                  }
                  disabled={items.length === 0 && focusedTypeId == null}
                  title={
                    advancedMode && syncBothInAdvanced
                      ? 'Ruft Live-Orders (5 Min.) und Market History (1× täglich) gemeinsam ab'
                      : range === 'live'
                        ? 'Aktiver Reiter: Tag / Live · Ruft nur Live-Orders ab (Hinweis-Regel: alle 5 Min.)'
                        : 'Aktiver Reiter: Mehrtages-Ansicht · Ruft nur Market History ab (Hinweis-Regel: 1× täglich)'
                  }
                  className="flex items-center gap-1.5 rounded-lg border border-[#4ade80]/45 bg-[#065f46] px-4 py-1.5 text-xs font-semibold text-[#dcfce7] shadow-[0_0_20px_-4px_rgba(34,197,94,0.48)] transition-all duration-150 hover:bg-[#047857] disabled:opacity-40 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>
                    {advancedMode && syncBothInAdvanced
                      ? 'Live + Historie abrufen'
                      : range === 'live'
                        ? 'Live-Preise abrufen'
                        : 'Historie abrufen'}{' '}
                    ({focusedTypeId != null ? 1 : items.length})
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Exclude Filters & Sync Options */}
          <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-mono text-[10px] tracking-[0.12em] text-[#667085] uppercase">
                Exclude:
              </span>
              {EXCLUDE_LABELS.map(({ key, label }) => {
                const active = excludeFlags[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onUpdateExcludeFlags({ ...excludeFlags, [key]: !active })}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap ${
                      active
                        ? 'border-[#fda4af]/45 bg-[#fda4af]/12 text-[#fecdd3] line-through'
                        : 'border-white/[0.08] bg-[#171b22] text-[#98a2b3] hover:border-white/[0.16] hover:text-[#f3f5f8]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {advancedMode && (
              <div className="flex items-center gap-4 text-[11px] text-[#98a2b3]">
                <label
                  className="group relative flex cursor-pointer items-center gap-2 select-none"
                  title="Standardmäßig richtet sich der Abruf nach dem aktiven Reiter: Tag/Live lädt nur Live-Orders (5-Min.-Hinweis), Mehrtages-Reiter laden nur Market History (1×-täglich-Hinweis). Mit dieser Option werden beide gemeinsam geladen."
                >
                  <CryoCheckbox
                    checked={syncBothInAdvanced}
                    tone="emerald"
                    onChange={() => setSyncBothInAdvanced((v) => !v)}
                    ariaLabel="Live + History gemeinsam abrufen"
                  />
                  <span className="transition-colors group-hover:text-[#f3f5f8]">Live + History gemeinsam abrufen</span>
                  <Info className="h-3.5 w-3.5 text-[#667085] transition-colors group-hover:text-[#4ade80]" />
                </label>
              </div>
            )}
          </div>

          {/* Sync Progress Banner */}
          {syncStatus.running && (
            <div className="mt-3 shrink-0 rounded-xl border border-[#4ade80]/35 bg-[#12151b] px-4 py-3 shadow-[0_0_20px_-8px_rgba(34,197,94,0.4)]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#f3f5f8]">
                  Abruf läuft: <strong className="font-mono">{syncStatus.currentItem}</strong>
                </span>
                <span className="font-mono text-[#4ade80] tabular-nums">
                  {syncStatus.completed} / {syncStatus.total}
                  {syncStatus.skipped > 0 ? ` (${syncStatus.skipped} Cache)` : ''}
                  {syncStatus.failed > 0 ? ` · ${syncStatus.failed} Fehler` : ''}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-[#22c55e] shadow-[0_0_10px_rgba(34,197,94,0.65)] transition-all"
                  style={{
                    width: `${syncStatus.total > 0 ? Math.min(100, (syncStatus.completed / syncStatus.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Price History Chart Panel */}
          <section className="panel-modern mt-5 shrink-0 p-5">
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] tracking-[0.14em] text-[#667085] uppercase">
                  Preisentwicklung (Max. 500 Tage · Durchschnitt)
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h2 className="text-lg font-bold text-[#f3f5f8]">
                    {itemDetail ? itemDetail.item.name : 'Item aus der Tabelle wählen'}
                  </h2>
                  {itemDetail && (itemDetail.item.packagedVolume != null || itemDetail.item.volume != null) && (() => {
                    const pkg = itemDetail.item.packagedVolume;
                    const raw = itemDetail.item.volume;
                    const hasDiff =
                      pkg != null && raw != null && Math.abs(pkg - raw) > Math.max(0.001, raw * 0.001);
                    return (
                      <span
                        className="font-mono text-[11px] tabular-nums text-[#94a3b8]"
                        title={
                          hasDiff
                            ? `Verpackt: ${formatVolumeM3(pkg)} · Montiert: ${formatVolumeM3(raw)}`
                            : `Volumen: ${formatVolumeM3(pkg ?? raw)}`
                        }
                      >
                        {hasDiff
                          ? `${formatVolumeM3(pkg)} verpackt · ${formatVolumeM3(raw)}`
                          : formatVolumeM3(pkg ?? raw)}
                      </span>
                    );
                  })()}
                </div>
                {itemDetail && (() => {
                  const focusedAvg5d =
                    itemDetail.item.avg5d ??
                    (itemDetail.history.length > 0
                      ? itemDetail.history.slice(-5).reduce((sum, h) => sum + h.average, 0) /
                        Math.min(5, itemDetail.history.length)
                      : null);
                  const focusedMedian5d =
                    itemDetail.item.median5d ??
                    calcMedianValue(itemDetail.history.slice(-5).map((h) => h.average));
                  const focusedMedian30d =
                    itemDetail.item.median30d ??
                    calcMedianValue(itemDetail.history.slice(-30).map((h) => h.average));
                  const focusedWeightedBuyMedian = calcWeightedBuyMedian(
                    focusedMedian5d,
                    focusedMedian30d,
                  );
                  const isLive = range === 'live';
                  return (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#98a2b3] tabular-nums">
                    <span>
                      5T Avg:{' '}
                      <strong className={isLive ? 'text-[#7dd3fc]' : 'text-[#e2e8f0]'}>
                        {formatIsk(focusedAvg5d, true)}
                      </strong>
                    </span>
                    <span className="text-white/20" aria-hidden="true">·</span>
                    <span>
                      Schnitt 30T:{' '}
                      <strong className="text-[#f3f5f8]">{formatIsk(itemDetail.item.avg30d, true)}</strong>
                    </span>
                    <span className="text-white/20" aria-hidden="true">·</span>
                    <span
                      title={getBuyAmpelTitle(
                        itemDetail.filteredSummary.sellMin,
                        focusedMedian5d,
                        focusedMedian30d,
                        focusedWeightedBuyMedian,
                      )}
                    >
                      Sell Min (gefiltert):{' '}
                      <strong
                        className={
                          isLive
                            ? getSellPriceColorClass(
                                itemDetail.filteredSummary.sellMin,
                                focusedWeightedBuyMedian,
                              )
                            : 'text-[#f3f5f8]'
                        }
                      >
                        {formatIsk(itemDetail.filteredSummary.sellMin, true)}
                      </strong>
                    </span>
                    <span className="text-white/20" aria-hidden="true">·</span>
                    <span
                      title={getBuyAmpelTitle(
                        itemDetail.filteredSummary.buyMax,
                        focusedMedian5d,
                        focusedMedian30d,
                        focusedWeightedBuyMedian,
                      )}
                    >
                      Buy Max (gefiltert):{' '}
                      <strong
                        className={
                          isLive
                            ? getBuyAmpelColorClass(
                                itemDetail.filteredSummary.buyMax,
                                focusedWeightedBuyMedian,
                              )
                            : 'text-[#d5d9e0]'
                        }
                      >
                        {formatIsk(itemDetail.filteredSummary.buyMax, true)}
                      </strong>
                    </span>
                    {itemDetail.filteredSummary.excludedCount > 0 && (
                      <>
                        <span className="text-white/20" aria-hidden="true">·</span>
                        <span className={isLive ? 'text-[#fda4af]/85' : 'text-[#98a2b3]'}>
                          {itemDetail.filteredSummary.excludedCount} Orders ausgeblendet
                        </span>
                      </>
                    )}
                  </div>
                  );
                })()}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap rounded-lg border border-white/[0.08] bg-[#0d1015] p-0.5">
                    {(
                      [
                        ['500', '500 Tage'],
                        ['365', '365 Tage'],
                        ['90', '90 Tage'],
                        ['30', '30 Tage'],
                        ['15', '15 Tage'],
                        ['5', '5 Tage'],
                        ['live', 'Tag / Live'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setRange(key)}
                        className={`rounded-md border px-3 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                          range === key
                            ? 'border-[#4ade80]/35 bg-[#065f46]/85 text-[#dcfce7] shadow-[0_0_14px_-4px_rgba(34,197,94,0.45)]'
                            : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {range !== 'live' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowMedian((v) => !v)}
                        title={
                          medianPrice != null
                            ? `Median-Linie (${formatIsk(medianPrice, true)}) ein-/ausblenden`
                            : 'Median-Linie ein-/ausblenden'
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                          showMedian
                            ? 'border-[#4ade80]/45 bg-[#065f46]/75 text-[#dcfce7] shadow-[0_0_14px_-4px_rgba(34,197,94,0.45)]'
                            : 'border-white/[0.08] bg-[#0d1015] text-[#98a2b3] hover:border-white/[0.16] hover:text-[#f3f5f8]'
                        }`}
                      >
                        Median
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRange((v) => !v)}
                        title="Höchst- und Tiefstpreis-Linien (highest / lowest) ein-/ausblenden"
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          showRange
                            ? 'border-[#86efac]/45 bg-[#86efac]/10 text-[#bbf7d0]'
                            : 'border-white/[0.08] bg-[#0d1015] text-[#98a2b3] hover:border-white/[0.16] hover:text-[#f3f5f8]'
                        }`}
                      >
                        Hoch / Tief
                      </button>
                    </>
                  )}

                  {itemDetail && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowLiquidity((v) => !v)}
                        title="Liquidität & Markttiefe (Handelsvolumen vs. aktives Orderbuch) ein-/ausblenden"
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                          showLiquidity
                            ? 'border-[#4ade80]/50 bg-[#065f46]/85 text-[#dcfce7] shadow-[0_0_16px_-4px_rgba(34,197,94,0.5)]'
                            : 'border-white/[0.08] bg-[#0d1015] text-[#98a2b3] hover:border-[#4ade80]/40 hover:text-[#f3f5f8]'
                        }`}
                      >
                        <Activity className="h-3.5 w-3.5" />
                        <span>Liquidität</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompareOpen(true)}
                        title="Besten Sell- und Buy-Preis dieses Items über alle Regionen (ohne Wurmlöcher) vergleichen"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#4ade80]/40 bg-[#065f46]/70 px-2.5 py-1 text-xs font-medium text-[#dcfce7] shadow-[0_0_16px_-5px_rgba(34,197,94,0.45)] transition-all hover:border-[#4ade80]/65 hover:bg-[#047857] whitespace-nowrap"
                      >
                        <Globe className="h-3.5 w-3.5" />
                        <span>Regionen vergleichen</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {itemDetail && (() => {
                const metric =
                  range === 'live'
                    ? calcLiveTrendMetric(itemDetail.snapshots)
                    : calcTrendMetric(itemDetail.history, Number(range));
                const isUp = metric.pct != null && metric.pct > 0.05;
                const isDown = metric.pct != null && metric.pct < -0.05;
                const colorClass = isUp
                  ? 'text-[#86efac]'
                  : isDown
                    ? 'text-[#fda4af]'
                    : 'text-[#98a2b3]';
                const borderClass = isUp
                  ? 'border-[#86efac]/25 bg-[#86efac]/[0.05]'
                  : isDown
                    ? 'border-[#fda4af]/25 bg-[#fda4af]/[0.05]'
                    : 'border-white/[0.08] bg-[#0d1015]/80';
                return (
                  <div
                    title={metric.title}
                    className={`shrink-0 rounded-xl border px-4 py-3 text-right ${borderClass}`}
                  >
                    <div className="font-mono text-[10px] tracking-[0.14em] text-[#98a2b3] uppercase whitespace-nowrap">
                      {metric.label}
                    </div>
                    <div className={`mt-1 inline-flex items-center justify-end gap-1.5 font-mono text-2xl font-bold leading-none tabular-nums whitespace-nowrap ${colorClass}`}>
                      {isUp ? (
                        <TrendingUp className="h-5 w-5" />
                      ) : isDown ? (
                        <TrendingDown className="h-5 w-5" />
                      ) : metric.pct != null ? (
                        <Minus className="h-5 w-5" />
                      ) : null}
                      <span>{formatTrendPct(metric.pct)}</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Notice when prices/history were requested for this region and EVE ESI returned no data */}
            {itemDetail && (() => {
              const activeRegion = regions.find((r) => r.regionId === regionId);
              const regionLabel = activeRegion
                ? activeRegion.hubName
                  ? `${activeRegion.name} (${activeRegion.hubName})`
                  : activeRegion.name
                : `Region #${regionId}`;
              const ordersChecked = itemDetail.syncMeta?.ordersFetchedAt ?? null;
              const historyChecked = itemDetail.syncMeta?.historyFetchedAt ?? null;
              const ordersEmptyAfterFetch =
                Boolean(ordersChecked) &&
                itemDetail.snapshots.length === 0 &&
                itemDetail.topSellOrders.length === 0 &&
                itemDetail.topBuyOrders.length === 0;
              const historyEmptyAfterFetch =
                Boolean(historyChecked) && itemDetail.history.length === 0;

              const showNotice =
                (range === 'live' && ordersEmptyAfterFetch) ||
                (range !== 'live' && historyEmptyAfterFetch);
              if (!showNotice) return null;

              const checkedAt = range === 'live' ? ordersChecked : historyChecked;
              return (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fbbf24]/35 bg-[#451a03]/35 px-4 py-2.5 text-xs text-[#fef3c7]">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#fbbf24]" />
                    <div>
                      <span className="font-semibold text-[#fef3c7]">
                        {range === 'live'
                          ? `Keine Live-Preise für diese Region (${regionLabel}) verfügbar`
                          : `Keine Preishistorie für diese Region (${regionLabel}) verfügbar`}
                      </span>
                      <span className="text-[#fde68a]/85">
                        {checkedAt ? ` · Stand Abfrage: ${formatDateTime(checkedAt)}` : ''}.{' '}
                        {range === 'live'
                          ? 'Laut EVE ESI existieren in dieser Region aktuell keine aktiven Buy- oder Sell-Orders.'
                          : 'Laut EVE ESI wurden in dieser Region für dieses Item keine historischen Handelsdaten erfasst.'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompareOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#fbbf24]/45 bg-[#451a03]/90 px-2.5 py-1 text-[11px] font-semibold text-[#fef3c7] transition-colors hover:bg-[#78350f]/90 whitespace-nowrap"
                  >
                    <Globe className="h-3 w-3" />
                    <span>Andere Regionen prüfen</span>
                  </button>
                </div>
              );
            })()}

            {/* Period Summary Strip: Highest / Lowest / Volume / Orders */}
            {itemDetail && periodStats && (
              <div className="mt-4 grid grid-cols-2 divide-y divide-white/[0.06] border-y border-white/[0.07] py-3 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="pr-4 pb-2.5 sm:pb-0">
                  <div className="text-[11px] font-medium text-[#98a2b3]">Höchster Preis</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[#86efac] tabular-nums">
                    {formatIsk(periodStats.highest, true)}
                  </div>
                  {periodStats.highestSub && (
                    <div className="mt-0.5 font-mono text-[10px] text-[#667085] tabular-nums">
                      {periodStats.highestSub}
                    </div>
                  )}
                </div>

                <div className="pb-2.5 pl-0 sm:px-4 sm:pb-0">
                  <div className="text-[11px] font-medium text-[#98a2b3]">Niedrigster Preis</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[#fda4af] tabular-nums">
                    {formatIsk(periodStats.lowest, true)}
                  </div>
                  {periodStats.lowestSub && (
                    <div className="mt-0.5 font-mono text-[10px] text-[#667085] tabular-nums">
                      {periodStats.lowestSub}
                    </div>
                  )}
                </div>

                <div className="pt-2.5 pr-4 sm:px-4 sm:pt-0">
                  <div className="text-[11px] font-medium text-[#98a2b3]">Gehandeltes Volumen</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[#f3f5f8] tabular-nums">
                    {formatNumber(periodStats.volumeMain)} Stk
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#667085] tabular-nums">
                    {periodStats.volumeSub}
                  </div>
                </div>

                <div className="pt-2.5 pl-0 sm:pt-0 sm:pl-4">
                  <div className="text-[11px] font-medium text-[#98a2b3]">Anzahl Orders</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-[#7dd3fc] tabular-nums">
                    {formatNumber(periodStats.ordersMain)}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#667085] tabular-nums">
                    {periodStats.ordersSub}
                  </div>
                </div>
              </div>
            )}

            {/* Chart Legend */}
            {itemDetail && chartData.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-[#98a2b3]">
                <div className="flex flex-wrap items-center gap-4">
                  {range === 'live' ? (
                    <>
                      <span className="flex items-center gap-1.5">
                        <span className="inline-block h-0.5 w-3 bg-[#93c5fd]" />
                        <span className="text-[#bfdbfe]">Sell Min</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="inline-block h-0.5 w-3 bg-[#fcd34d]" />
                        <span className="text-[#fef08a]">Buy Max</span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="flex items-center gap-1.5">
                        <span className="inline-block h-0.5 w-3 bg-[#93c5fd]" />
                        <span className="text-[#bfdbfe]">Durchschnitt</span>
                      </span>
                      {showRange && (
                        <>
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block h-0.5 w-3 border-t border-dashed border-[#86efac]" />
                            <span className="text-[#bbf7d0]/90">Höchster Preis</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="inline-block h-0.5 w-3 border-t border-dashed border-[#fda4af]" />
                            <span className="text-[#fecdd3]/90">Niedrigster Preis</span>
                          </span>
                        </>
                      )}
                      {showMedian && medianPrice != null && (
                        <span className="flex items-center gap-1.5 rounded-md border border-[#fbbf24]/30 bg-[#fbbf24]/[0.08] px-2 py-0.5 tabular-nums">
                          <span className="inline-block h-0.5 w-3 border-t-[1.5px] border-dashed border-[#fbbf24]" />
                          <span className="text-[#fde68a]">
                            Median: <strong className="font-semibold text-[#fef3c7]">{formatIsk(medianPrice, true)}</strong>
                          </span>
                        </span>
                      )}
                    </>
                  )}
                </div>
                <div className="flex items-center gap-4 text-[10px] text-[#667085]">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-[2px] bg-[#93c5fd]/45" />
                    <span>Volumen</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-0.5 w-3 bg-[#38bdf8]" />
                    <span>Orders</span>
                  </span>
                </div>
              </div>
            )}

            <div className="mt-3 w-full">
              {!itemDetail || chartData.length === 0 ? (
                (() => {
                  const activeRegion = regions.find((r) => r.regionId === regionId);
                  const regionLabel = activeRegion
                    ? activeRegion.hubName
                      ? `${activeRegion.name} (${activeRegion.hubName})`
                      : activeRegion.name
                    : `Region #${regionId}`;
                  const checkedAt =
                    range === 'live'
                      ? itemDetail?.syncMeta?.ordersFetchedAt ?? null
                      : itemDetail?.syncMeta?.historyFetchedAt ?? null;
                  const alreadyFetchedEmpty = Boolean(itemDetail && checkedAt);
                  return (
                    <div className="flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-white/[0.01] px-6 text-center text-xs text-[#667085]">
                      <p className={alreadyFetchedEmpty ? 'text-[#fde68a]' : undefined}>
                        {!itemDetail
                          ? 'Wähle unten ein Item aus, um seinen Preisverlauf anzuzeigen.'
                          : alreadyFetchedEmpty
                            ? range === 'live'
                              ? `Für dieses Item sind in ${regionLabel} aktuell keine Live-Orders verfügbar (geprüft am ${formatDateTime(checkedAt)}).`
                              : `Für dieses Item ist in ${regionLabel} keine Preishistorie verfügbar (geprüft am ${formatDateTime(checkedAt)}).`
                            : range === 'live'
                              ? 'Noch keine Live-Order-Snapshots für dieses Item gespeichert.'
                              : 'Noch keine Preishistorie in der lokalen Datenbank.'}
                      </p>
                      {itemDetail && (
                        <div className="mt-3 flex flex-wrap items-center justify-center gap-4">
                          <button
                            type="button"
                            onClick={() => void triggerPriceSync([itemDetail.item.typeId])}
                            className="text-[#4ade80] underline hover:text-[#86efac]"
                          >
                            {alreadyFetchedEmpty
                              ? 'Erneut aus ESI anfragen'
                              : range === 'live'
                                ? 'Live-Orders jetzt aus ESI abrufen'
                                : 'Preishistorie jetzt aus ESI abrufen'}
                          </button>
                          {alreadyFetchedEmpty && (
                            <button
                              type="button"
                              onClick={() => setCompareOpen(true)}
                              className="text-[#fde68a] underline hover:text-[#fef3c7]"
                            >
                              Regionen vergleichen
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <>
                  {/* Main Price Chart */}
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={chartData}
                        syncId="marketChart"
                        margin={{ top: 12, right: 72, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#93c5fd" stopOpacity={0.15} />
                            <stop offset="95%" stopColor="#93c5fd" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="buyFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#fcd34d" stopOpacity={0.14} />
                            <stop offset="95%" stopColor="#fcd34d" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="rgba(255,255,255,0.07)" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={false}
                          tickLine={false}
                          height={6}
                          axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                        />
                        <YAxis
                          stroke="#98a2b3"
                          tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono', fill: '#98a2b3' }}
                          tickLine={false}
                          axisLine={false}
                          domain={yAxisScale.domain}
                          ticks={yAxisScale.ticks}
                          allowDataOverflow={false}
                          tickFormatter={(v) => formatAxisIsk(Number(v))}
                          width={78}
                        />
                        <Tooltip
                          cursor={{ stroke: 'rgba(147,197,253,0.45)', strokeDasharray: '3 3' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const pt = payload[0]?.payload as (typeof chartData)[number] | undefined;
                            if (!pt) return null;
                            return (
                              <div className="min-w-[250px] rounded-xl border border-white/[0.16] bg-[#0b0f17]/95 px-4 py-3 font-mono text-xs shadow-2xl shadow-black/90 backdrop-blur-md tabular-nums">
                                <div className="border-b border-white/[0.08] pb-1.5 text-[11px] font-medium text-[#98a2b3]">
                                  {pt.fullDate ? pt.fullDate : pt.label}
                                </div>
                                <div className="mt-2 space-y-1.5">
                                  {range === 'live' ? (
                                    <>
                                      <div className="flex items-center justify-between gap-6">
                                        <span className="text-[#98a2b3]">Sell Min</span>
                                        <span className="font-semibold text-[#93c5fd]">
                                          {formatIsk(pt.sellMin, true)}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-6">
                                        <span className="text-[#98a2b3]">Buy Max</span>
                                        <span className="font-semibold text-[#fcd34d]">
                                          {formatIsk(pt.buyMax, true)}
                                        </span>
                                      </div>
                                    </>
                                  ) : (
                                    <>
                                      <div className="flex items-center justify-between gap-6">
                                        <span className="text-[#98a2b3]">Durchschnitt</span>
                                        <span className="font-semibold text-[#93c5fd]">
                                          {formatIsk(pt.primary, true)}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-6">
                                        <span className="text-[#98a2b3]">Höchster Preis</span>
                                        <span className="text-[#86efac]">
                                          {formatIsk(pt.highest, true)}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-6">
                                        <span className="text-[#98a2b3]">Niedrigster Preis</span>
                                        <span className="text-[#fda4af]">
                                          {formatIsk(pt.lowest, true)}
                                        </span>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          }}
                        />
                        {range === 'live' ? (
                          <>
                            <Area
                              type="monotone"
                              dataKey="sellMin"
                              name="sellMin"
                              stroke="#93c5fd"
                              strokeWidth={2.25}
                              fill="url(#priceFill)"
                              connectNulls
                              dot={{ r: 2.5, fill: '#93c5fd', stroke: '#0a0c10', strokeWidth: 1 }}
                              activeDot={{ r: 4.5, fill: '#bfdbfe', stroke: '#0a0c10', strokeWidth: 1.5 }}
                            />
                            <Area
                              type="monotone"
                              dataKey="buyMax"
                              name="buyMax"
                              stroke="#fcd34d"
                              strokeWidth={2.25}
                              fill="url(#buyFill)"
                              connectNulls
                              dot={{ r: 2.5, fill: '#fcd34d', stroke: '#0a0c10', strokeWidth: 1 }}
                              activeDot={{ r: 4.5, fill: '#fef08a', stroke: '#0a0c10', strokeWidth: 1.5 }}
                            />
                          </>
                        ) : (
                          <>
                            {showRange && (
                              <>
                                <Line
                                  type="monotone"
                                  dataKey="highest"
                                  name="highest"
                                  stroke="#86efac"
                                  strokeOpacity={0.75}
                                  strokeWidth={1.35}
                                  strokeDasharray="3 3"
                                  dot={false}
                                  activeDot={{ r: 3.5, fill: '#86efac', stroke: '#0a0c10', strokeWidth: 1.5 }}
                                  connectNulls
                                />
                                <Line
                                  type="monotone"
                                  dataKey="lowest"
                                  name="lowest"
                                  stroke="#fda4af"
                                  strokeOpacity={0.75}
                                  strokeWidth={1.35}
                                  strokeDasharray="3 3"
                                  dot={false}
                                  activeDot={{ r: 3.5, fill: '#fda4af', stroke: '#0a0c10', strokeWidth: 1.5 }}
                                  connectNulls
                                />
                              </>
                            )}
                            <Area
                              type="monotone"
                              dataKey="primary"
                              stroke="#93c5fd"
                              strokeWidth={2.25}
                              fill="url(#priceFill)"
                              dot={
                                chartData.length > 45
                                  ? false
                                  : { r: 2.75, fill: '#93c5fd', stroke: '#0a0c10', strokeWidth: 1.25 }
                              }
                              activeDot={{ r: 4.5, fill: '#bfdbfe', stroke: '#0a0c10', strokeWidth: 1.5 }}
                            />
                            {showMedian && medianPrice != null && (
                              <ReferenceLine
                                y={medianPrice}
                                stroke="#fbbf24"
                                strokeDasharray="5 4"
                                strokeWidth={1.6}
                                strokeOpacity={0.92}
                                label={(props: { viewBox?: { x?: number; y?: number; width?: number } }) => {
                                  const vb = props.viewBox;
                                  if (!vb || vb.x == null || vb.y == null || vb.width == null) return null;
                                  const tagX = vb.x + vb.width + 6;
                                  const tagY = vb.y - 10;
                                  const compactLabel = formatAxisIsk(medianPrice);
                                  return (
                                    <g>
                                      <rect
                                        x={tagX}
                                        y={tagY}
                                        width={62}
                                        height={20}
                                        rx={5}
                                        fill="#17140b"
                                        stroke="#fbbf24"
                                        strokeOpacity={0.65}
                                        strokeWidth={1}
                                      />
                                      <text
                                        x={tagX + 31}
                                        y={tagY + 13.5}
                                        textAnchor="middle"
                                        fill="#fde68a"
                                        fontSize={10}
                                        fontWeight={600}
                                        fontFamily="IBM Plex Mono, monospace"
                                      >
                                        {compactLabel}
                                      </text>
                                    </g>
                                  );
                                }}
                              />
                            )}
                          </>
                        )}
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Synchronized Volume & Order Count Sub-Chart */}
                  <div className="mt-2 h-24 w-full border-t border-white/[0.06] pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={chartData}
                        syncId="marketChart"
                        margin={{ top: 4, right: 24, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          stroke="#98a2b3"
                          tick={{ fontSize: 10, fontFamily: 'IBM Plex Mono', fill: '#98a2b3' }}
                          tickLine={false}
                          minTickGap={28}
                          axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                          height={20}
                        />
                        <YAxis
                          yAxisId="vol"
                          stroke="#98a2b3"
                          tick={{ fontSize: 10, fontFamily: 'IBM Plex Mono', fill: '#98a2b3' }}
                          tickLine={false}
                          axisLine={false}
                          tickCount={3}
                          tickFormatter={(v) => formatCountCompact(Number(v))}
                          width={78}
                        />
                        <YAxis
                          yAxisId="orders"
                          orientation="right"
                          stroke="#667085"
                          tick={{ fontSize: 10, fontFamily: 'IBM Plex Mono', fill: '#38bdf8' }}
                          tickLine={false}
                          axisLine={false}
                          tickCount={3}
                          tickFormatter={(v) => formatCountCompact(Number(v))}
                          width={48}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const pt = payload[0]?.payload as (typeof chartData)[number] | undefined;
                            if (!pt) return null;
                            return (
                              <div className="rounded-lg border border-white/[0.12] bg-[#10141b]/95 px-3 py-2 font-mono text-[11px] shadow-xl tabular-nums">
                                <div className="text-[10px] text-[#98a2b3]">
                                  {pt.fullDate ? pt.fullDate : pt.label}
                                </div>
                                <div className="mt-1 flex items-center justify-between gap-4">
                                  <span className="text-[#98a2b3]">Volumen</span>
                                  <span className="text-[#f3f5f8]">{formatNumber(pt.volume)} Stk</span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-[#98a2b3]">Orders</span>
                                  <span className="text-[#7dd3fc]">{formatNumber(pt.orderCount)}</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Bar
                          yAxisId="vol"
                          dataKey="volume"
                          fill="#93c5fd"
                          fillOpacity={0.32}
                          radius={[2, 2, 0, 0]}
                          maxBarSize={18}
                        />
                        <Line
                          yAxisId="orders"
                          type="monotone"
                          dataKey="orderCount"
                          stroke="#38bdf8"
                          strokeWidth={1.5}
                          dot={false}
                          activeDot={{ r: 3, fill: '#7dd3fc' }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </div>

            <p className="mt-3 text-[11px] text-[#667085]">
              Hinweis: Die Tageshistorie (bis zu 500 Tage) ist laut EVE-ESI nur regionsweit verfügbar; die Exclude-Filter (Nullsec/Lowsec/Highsec/NPC/Player) greifen auf die gespeicherten Live-Orders & Tages-Snapshots.
            </p>
          </section>

          {/* Toggleable Liquidity & Market Depth Card */}
          {showLiquidity && itemDetail && (
            <MarketLiquidityCard
              itemDetail={itemDetail}
              days={liquidityDays}
              onChangeDays={setLiquidityDays}
              band={liquidityBand}
              onChangeBand={setLiquidityBand}
              syncRunning={syncStatus.running}
              onFetchMissing={(opts) => void triggerPriceSync([itemDetail.item.typeId], opts)}
            />
          )}

          {/* Top 25 Sell & Buy Orders (shown in Tag / Live view) */}
          {range === 'live' && itemDetail && (() => {
            const focusedMedian5d =
              itemDetail.item.median5d ??
              calcMedianValue(itemDetail.history.slice(-5).map((h) => h.average));
            const focusedMedian30d =
              itemDetail.item.median30d ??
              calcMedianValue(itemDetail.history.slice(-30).map((h) => h.average));
            const focusedWeightedBuyMedian = calcWeightedBuyMedian(
              focusedMedian5d,
              focusedMedian30d,
            );
            return (
            <section className="mt-5 grid shrink-0 grid-cols-1 gap-5 xl:grid-cols-2">
              {(
                [
                  {
                    key: 'sell' as const,
                    title: 'Top 25 Sell Orders',
                    orders: itemDetail.topSellOrders ?? [],
                    isSell: true,
                    emptyText: 'Keine Sell Orders im aktuellen Filter vorhanden.',
                  },
                  {
                    key: 'buy' as const,
                    title: 'Top 25 Buy Orders',
                    orders: itemDetail.topBuyOrders ?? [],
                    isSell: false,
                    emptyText: 'Keine Buy Orders im aktuellen Filter vorhanden.',
                  },
                ] as const
              ).map((book) => (
                <div key={book.title} className="panel-modern overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
                    <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[#d5d9e0] uppercase">
                      {book.title}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {advancedMode && (
                        <button
                          type="button"
                          onClick={() => void handleResolveBookStations(book.key, book.orders)}
                          disabled={resolvingBook !== null || book.orders.length === 0}
                          title="NPC-Stationsnamen und Sonnensystemnamen für Spielerstationen über ESI anfragen (echte Namen privater/Upwell-Strukturen erfordern EVE-SSO)"
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#171b22] px-2 py-1 font-mono text-[10px] text-[#98a2b3] transition-colors hover:border-[#93c5fd]/50 hover:text-[#93c5fd] disabled:opacity-40 whitespace-nowrap"
                        >
                          <MapPin className={`h-3 w-3 ${resolvingBook === book.key ? 'animate-pulse text-[#93c5fd]' : ''}`} />
                          <span>
                            {resolvingBook === book.key ? 'Löse auf…' : 'Stationen auflösen'}
                          </span>
                        </button>
                      )}
                      <span className="font-mono text-[10px] text-[#667085] tabular-nums whitespace-nowrap">
                        {book.orders.length} Orders
                        {itemDetail.filteredSummary.lastFetchedAt
                          ? ` · ${formatDateTime(itemDetail.filteredSummary.lastFetchedAt)}`
                          : ''}
                      </span>
                    </div>
                  </div>
                  <div className="max-h-96 overflow-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#161a22]/95 backdrop-blur-sm">
                        <tr className="border-b border-white/[0.07] font-mono text-[10px] tracking-[0.1em] text-[#98a2b3] uppercase">
                          <th className="px-3 py-2 text-left font-medium">Station / Struktur</th>
                          <th className="w-14 px-2 py-2 text-right font-medium">Sec</th>
                          <th className="px-3 py-2 text-right font-medium">Menge</th>
                          <th className="px-3 py-2 text-right font-medium">Preis</th>
                        </tr>
                      </thead>
                      <tbody>
                        {book.orders.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-6 text-center text-[#667085]">
                              {book.emptyText}
                            </td>
                          </tr>
                        ) : (
                          book.orders.map((o, idx) => {
                            const sec = o.securityStatus;
                            const secClass = getEveSecColorClass(sec);
                            const priceClass = book.isSell
                              ? getSellPriceColorClass(o.price, focusedWeightedBuyMedian)
                              : getBuyAmpelColorClass(o.price, focusedWeightedBuyMedian);
                            return (
                              <tr
                                key={`${o.locationId}-${o.price}-${idx}`}
                                className="border-b border-white/[0.05] transition-colors last:border-b-0 hover:bg-white/[0.03]"
                              >
                                <td className="max-w-[240px] truncate px-3 py-2 text-[#d5d9e0]" title={o.stationName}>
                                  {shortenStationName(o.stationName)}
                                </td>
                                <td className={`px-2 py-2 text-right font-mono tabular-nums ${secClass}`}>
                                  {sec != null ? sec.toFixed(1) : '—'}
                                </td>
                                <td className="px-3 py-2 text-right font-mono text-[#98a2b3] tabular-nums whitespace-nowrap">
                                  {formatNumber(o.volumeRemain)}
                                </td>
                                <td
                                  title={
                                    getBuyAmpelTitle(
                                      o.price,
                                      focusedMedian5d,
                                      focusedMedian30d,
                                      focusedWeightedBuyMedian,
                                    ) ?? formatIsk(o.price, true)
                                  }
                                  className={`px-3 py-2 text-right font-mono font-medium tabular-nums whitespace-nowrap ${priceClass}`}
                                >
                                  {formatIskShort(o.price)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </section>
            );
          })()}

          {/* Items Table */}
          <section className="panel-modern mt-5 shrink-0 overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3 text-xs">
              <span className="font-mono text-[10px] tracking-[0.14em] text-[#98a2b3] uppercase tabular-nums">
                {loadingItems
                  ? 'Lade…'
                  : isShowingRecent
                    ? `Zuletzt genutzt: ${items.length} / ${MAX_RECENT_ITEMS}`
                    : `${items.length} Items`}
              </span>
              <span className="text-[11px] text-[#667085]">
                Delta-Cache aktiv (fragt nur fehlende Tage ab)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#161a22] font-mono text-[10px] tracking-[0.1em] text-[#98a2b3] uppercase">
                    <th className="px-4 py-2.5 text-left font-medium">Item</th>
                    <th className="px-3 py-2.5 text-right font-medium">Sell Min</th>
                    <th className="px-3 py-2.5 text-right font-medium">Buy Max</th>
                    <th className="px-3 py-2.5 text-right font-medium">5T Avg</th>
                    <th className="px-3 py-2.5 text-right font-medium">15T Avg</th>
                    <th className="px-3 py-2.5 text-right font-medium">30T Avg</th>
                    <th className="px-3 py-2.5 text-right font-medium">Stand</th>
                    <th className="w-20 px-3 py-2.5 text-right font-medium">Aktion</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-[#667085]">
                        {isShowingRecent
                          ? advancedMode
                            ? 'Noch keine zuletzt genutzten Items. Suche oben nach einem Item (oder nutze den Button „ESI“) bzw. wähle links eine Marktgruppe.'
                            : 'Noch keine zuletzt genutzten Items. Suche oben nach einem Item oder wähle links eine Marktgruppe.'
                          : advancedMode
                            ? 'Keine Items gefunden. Wähle eine Marktgruppe oder suche oben nach einem exakten EVE-Item-Namen (Button „ESI“).'
                            : 'Keine Items gefunden. Wähle eine Marktgruppe oder suche oben nach einem anderen Begriff.'}
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => {
                      const isFocused = item.typeId === focusedTypeId;
                      const isLive = range === 'live';
                      return (
                        <tr
                          key={item.typeId}
                          onClick={() => {
                            setFocusedTypeId(item.typeId);
                            recordRecentItems([item.typeId]);
                          }}
                          className={`cursor-pointer border-b border-white/[0.05] transition-colors duration-100 last:border-b-0 ${
                            isFocused ? 'bg-[#065f46]/28' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className="px-4 py-2 font-medium text-[#f3f5f8] whitespace-nowrap">
                            <div>{item.name}</div>
                            {item.groupName && (
                              <div className="text-[10px] font-normal text-[#667085]">{item.groupName}</div>
                            )}
                          </td>
                          <td
                            title={getBuyAmpelTitle(
                              item.sellMin,
                              item.median5d,
                              item.median30d,
                              calcWeightedBuyMedian(item.median5d, item.median30d),
                            )}
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              isLive
                                ? getSellPriceColorClass(
                                    item.sellMin,
                                    calcWeightedBuyMedian(item.median5d, item.median30d),
                                  )
                                : 'text-[#f3f5f8]'
                            }`}
                          >
                            {formatIsk(item.sellMin, true)}
                          </td>
                          <td
                            title={getBuyAmpelTitle(
                              item.buyMax,
                              item.median5d,
                              item.median30d,
                              calcWeightedBuyMedian(item.median5d, item.median30d),
                            )}
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${
                              isLive
                                ? getBuyAmpelColorClass(
                                    item.buyMax,
                                    calcWeightedBuyMedian(item.median5d, item.median30d),
                                  )
                                : 'text-[#d5d9e0]'
                            }`}
                          >
                            {formatIsk(item.buyMax, true)}
                          </td>
                          <td className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${isLive ? 'text-[#7dd3fc]/90' : 'text-[#98a2b3]'}`}>
                            {formatIsk(item.avg5d, true)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[#98a2b3] tabular-nums whitespace-nowrap">
                            {formatIsk(item.avg15d, true)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[#d5d9e0] tabular-nums whitespace-nowrap">
                            {formatIsk(item.avg30d, true)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[10px] text-[#667085] tabular-nums whitespace-nowrap">
                            {item.lastSnapshotAt
                              ? formatDateTime(item.lastSnapshotAt)
                              : item.lastHistoryDate
                                ? item.lastHistoryDate
                                : '—'}
                          </td>
                          <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => void triggerPriceSync([item.typeId])}
                              disabled={syncStatus.running}
                              title={
                                range === 'live'
                                  ? 'Live-Orders abrufen (5-Min.-Hinweis)'
                                  : 'Preishistorie abrufen (1×-täglich-Hinweis)'
                              }
                              className="rounded-md border border-white/[0.08] bg-[#171b22] px-2 py-1 font-mono text-[10px] text-[#98a2b3] transition-colors hover:border-[#4ade80]/55 hover:bg-[#065f46]/45 hover:text-[#dcfce7] disabled:opacity-40"
                            >
                              {range === 'live' ? 'Live' : 'Historie'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* Rate-Limit & Rule Warning Confirmation Modal */}
      <ConfirmModal
        open={Boolean(pendingEstimate)}
        title={
          pendingEstimate &&
          pendingEstimate.estimate.totalRequests <= 25 &&
          (pendingEstimate.estimate.ruleWarnings?.length ?? 0) > 0
            ? (pendingEstimate.estimate.ordersWithinRule ?? 0) > 0 &&
              (pendingEstimate.estimate.historyWithinRule ?? 0) === 0
              ? 'Hinweis zur 5-Minuten-Regel'
              : (pendingEstimate.estimate.historyWithinRule ?? 0) > 0 &&
                  (pendingEstimate.estimate.ordersWithinRule ?? 0) === 0
                ? 'Hinweis zur 1×-täglich-Regel'
                : 'Hinweis zur Aktualisierungsregel'
            : 'Große ESI-Preisanfrage bestätigen'
        }
        description={pendingEstimate?.estimate.message ?? ''}
        confirmLabel="Trotzdem abrufen"
        tone={pendingEstimate?.estimate.warningLevel === 'high' ? 'danger' : 'warn'}
        onCancel={() => setPendingEstimate(null)}
        onConfirm={() => {
          if (pendingEstimate) {
            void startConfirmedSync(pendingEstimate.typeIds, {
              includeHistory: pendingEstimate.includeHistory,
              includeOrders: pendingEstimate.includeOrders,
              forceHistory: pendingEstimate.forceHistory,
            });
          }
        }}
      >
        {pendingEstimate && (
          <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#0d1015] p-3.5 font-mono text-xs text-[#98a2b3] tabular-nums">
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {pendingEstimate.includeOrders && !pendingEstimate.includeHistory
                  ? 'Modus: Tag / Live (nur Market Orders · 5-Min.-Regel)'
                  : pendingEstimate.includeHistory && !pendingEstimate.includeOrders
                    ? 'Modus: Mehrtages-Ansicht (nur Market History · 1× täglich)'
                    : 'Rate-Limit-Schutz aktiv (max. 4 parallel)'}
              </span>
            </div>
            {(pendingEstimate.estimate.ruleWarnings?.length ?? 0) > 0 && (
              <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                {pendingEstimate.estimate.ruleWarnings?.join(' ')}
              </div>
            )}
            <div className="flex justify-between pt-1">
              <span>Ausgewählte Items</span>
              <span className="text-[#f3f5f8]">{pendingEstimate.estimate.totalItems}</span>
            </div>
            {pendingEstimate.includeHistory && (
              <div className="flex justify-between">
                <span>History-Requests</span>
                <span className="text-[#f3f5f8]">{pendingEstimate.estimate.historyRequestsNeeded}</span>
              </div>
            )}
            {pendingEstimate.includeOrders && (
              <div className="flex justify-between">
                <span>Live-Order-Requests</span>
                <span className="text-[#f3f5f8]">{pendingEstimate.estimate.orderRequestsNeeded}</span>
              </div>
            )}
            {pendingEstimate.estimate.skippedCached > 0 && (
              <div className="flex justify-between">
                <span>Aus Cache übersprungen</span>
                <span className="text-[#86efac]">{pendingEstimate.estimate.skippedCached}</span>
              </div>
            )}
          </div>
        )}
      </ConfirmModal>

      {itemDetail && (
        <MarketCompareModal
          open={compareOpen}
          typeId={itemDetail.item.typeId}
          itemName={itemDetail.item.name}
          currentRegionId={regionId}
          excludeFlags={excludeFlags}
          onUpdateExcludeFlags={onUpdateExcludeFlags}
          onClose={() => setCompareOpen(false)}
          onSelectRegion={(nextRegionId) => setRegionId(nextRegionId)}
          onOrdersUpdated={() => {
            if (focusedTypeId != null) void loadItemDetail(focusedTypeId);
          }}
          onRegionsUpdated={onRegionsUpdated}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
