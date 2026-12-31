import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Globe,
  Navigation,
  RefreshCw,
  Search,
  Square,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { ExcludeFlags, RegionInfo, RegionPriceQuote } from '../../shared/types.ts';
import { formatDateTime, formatIsk, formatNumber, getEveSecColorClass } from '../lib/format.ts';

type CompareScope = 'hubs' | 'all';
type SortKey = 'region' | 'sellMin' | 'buyMax' | 'spread';

const EXCLUDE_LABELS: Array<{ key: keyof ExcludeFlags; label: string }> = [
  { key: 'nullsec', label: 'Nullsec' },
  { key: 'lowsec', label: 'Lowsec' },
  { key: 'highsec', label: 'Highsec' },
  { key: 'npcStations', label: 'NPC Stations' },
  { key: 'playerStations', label: 'Player Stations' },
];

// Fallback trade-hub solar systems when a legacy cached quote has no per-order systemId yet
const HUB_SYSTEM_FALLBACK: Record<number, number> = {
  10000002: 30000142, // The Forge -> Jita
  10000043: 30002187, // Domain -> Amarr
  10000032: 30002659, // Sinq Laison -> Dodixie
  10000030: 30002510, // Heimatar -> Rens
  10000042: 30002053, // Metropolis -> Hek
};

function formatSecBadge(sec: number | null | undefined): string | null {
  if (sec == null || !Number.isFinite(sec)) return null;
  return sec.toFixed(1);
}

interface MarketCompareModalProps {
  open: boolean;
  typeId: number;
  itemName: string;
  currentRegionId: number;
  excludeFlags: ExcludeFlags;
  onUpdateExcludeFlags: (flags: ExcludeFlags) => void;
  onClose: () => void;
  onSelectRegion: (regionId: number) => void;
  onOrdersUpdated?: () => void;
  onRegionsUpdated: (regions: RegionInfo[]) => void;
  onNotify: (level: 'info' | 'success' | 'warn' | 'error', message: string) => void;
}

export function MarketCompareModal({
  open,
  typeId,
  itemName,
  currentRegionId,
  excludeFlags,
  onUpdateExcludeFlags,
  onClose,
  onSelectRegion,
  onOrdersUpdated,
  onRegionsUpdated,
  onNotify,
}: MarketCompareModalProps) {
  const [scope, setScope] = useState<CompareScope>('all');
  const [quotes, setQuotes] = useState<RegionPriceQuote[]>([]);
  const [arbRoute, setArbRoute] = useState<{
    from: number;
    to: number;
    shortestJumps: number | null;
    secureJumps: number | null;
  } | null>(null);
  const [loadingCache, setLoadingCache] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [lastScanStats, setLastScanStats] = useState<{ fetched: number; ruleExceeded: number } | null>(
    null,
  );
  const [progress, setProgress] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0,
  });
  const [sortKey, setSortKey] = useState<SortKey>('sellMin');
  const [sortAsc, setSortAsc] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  const stopScan = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setScanning(false);
    setStatusText('');
  };

  const runScan = async (targetScope: CompareScope) => {
    stopScan();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setScanning(true);
    setLastScanStats(null);
    setProgress({ completed: 0, total: 0 });
    setStatusText(
      targetScope === 'all' ? 'Starte Scan über alle K-Space-Regionen…' : 'Prüfe Trade-Hubs…',
    );

    try {
      const res = await fetch(`/api/market/items/${typeId}/compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: targetScope, excludeFlags }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          const msg = JSON.parse(line) as
            | { type: 'status'; message: string }
            | { type: 'regions'; regions: RegionInfo[] }
            | { type: 'start'; total: number }
            | {
                type: 'quote';
                quote: RegionPriceQuote;
                completed: number;
                total: number;
                ruleExceeded?: boolean;
              }
            | { type: 'done'; fetched?: number; ruleExceeded?: number }
            | { type: 'error'; error: string };

          if (msg.type === 'status') {
            setStatusText(msg.message);
          } else if (msg.type === 'regions') {
            onRegionsUpdated(msg.regions);
          } else if (msg.type === 'start') {
            setProgress({ completed: 0, total: msg.total });
            setStatusText(`0 / ${msg.total} Regionen geprüft`);
          } else if (msg.type === 'quote') {
            setQuotes((prev) => {
              const idx = prev.findIndex((q) => q.regionId === msg.quote.regionId);
              if (idx === -1) return [...prev, msg.quote];
              const next = prev.slice();
              next[idx] = msg.quote.error ? prev[idx] : msg.quote;
              return next;
            });
            setProgress({ completed: msg.completed, total: msg.total });
            setStatusText(`${msg.completed} / ${msg.total} Regionen geprüft`);
          } else if (msg.type === 'done') {
            const fetched = msg.fetched ?? 0;
            const ruleExceeded = msg.ruleExceeded ?? 0;
            setLastScanStats({ fetched, ruleExceeded });
            onOrdersUpdated?.();
            if (ruleExceeded > 0) {
              onNotify(
                'warn',
                `Hinweis: ${ruleExceeded} ${ruleExceeded === 1 ? 'Region wurde' : 'Regionen wurden'} innerhalb der letzten 5 Min. erneut abgerufen (Richtwert: Market Orders alle 5 Min.).`,
              );
            }
          } else if (msg.type === 'error') {
            onNotify('error', msg.error);
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        onNotify('error', err instanceof Error ? err.message : 'Regionsvergleich fehlgeschlagen.');
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setScanning(false);
      }
    }
  };

  const excludeKey = `${excludeFlags.nullsec}:${excludeFlags.lowsec}:${excludeFlags.highsec}:${excludeFlags.npcStations}:${excludeFlags.playerStations}`;

  useEffect(() => {
    if (!open) {
      stopScan();
      return;
    }

    stopScan();
    const ctrl = new AbortController();
    setLoadingCache(true);

    const params = new URLSearchParams({
      nullsec: String(excludeFlags.nullsec),
      lowsec: String(excludeFlags.lowsec),
      highsec: String(excludeFlags.highsec),
      npcStations: String(excludeFlags.npcStations),
      playerStations: String(excludeFlags.playerStations),
    });

    void (async () => {
      try {
        const res = await fetch(`/api/market/items/${typeId}/compare?${params.toString()}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          quotes: RegionPriceQuote[];
          lastFetchedAt: string | null;
        };
        if (!ctrl.signal.aborted) {
          setQuotes(Array.isArray(data.quotes) ? data.quotes : []);
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          onNotify('error', 'Gespeicherte Regionspreise konnten nicht geladen werden.');
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setLoadingCache(false);
        }
      }
    })();

    return () => {
      ctrl.abort();
      stopScan();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, typeId, excludeKey]);

  useEffect(() => {
    if (!open) {
      setLastScanStats(null);
      setQuotes([]);
      setArbRoute(null);
    }
  }, [open, typeId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const scopedQuotes = useMemo(
    () => (scope === 'hubs' ? quotes.filter((q) => q.isHub) : quotes),
    [quotes, scope],
  );

  const lastFetchedAt = useMemo<string | null>(() => {
    let latest: string | null = null;
    for (const q of scopedQuotes) {
      if (q.fetchedAt && (!latest || q.fetchedAt > latest)) {
        latest = q.fetchedAt;
      }
    }
    return latest;
  }, [scopedQuotes]);

  const bestSell = useMemo<RegionPriceQuote | null>(() => {
    let best: RegionPriceQuote | null = null;
    for (const q of scopedQuotes) {
      if (q.sellMin == null) continue;
      if (!best || q.sellMin < (best.sellMin ?? Infinity)) best = q;
    }
    return best;
  }, [scopedQuotes]);

  const bestBuy = useMemo<RegionPriceQuote | null>(() => {
    let best: RegionPriceQuote | null = null;
    for (const q of scopedQuotes) {
      if (q.buyMax == null) continue;
      if (!best || q.buyMax > (best.buyMax ?? -Infinity)) best = q;
    }
    return best;
  }, [scopedQuotes]);

  const currentQuote = useMemo(
    () => quotes.find((q) => q.regionId === currentRegionId) ?? null,
    [quotes, currentRegionId],
  );

  const visibleQuotes = useMemo(() => {
    const filtered = scopedQuotes.filter((q) => q.sellMin != null || q.buyMax != null);
    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'region') {
        cmp = a.regionName.localeCompare(b.regionName);
      } else if (sortKey === 'sellMin') {
        cmp = (a.sellMin ?? Infinity) - (b.sellMin ?? Infinity);
      } else if (sortKey === 'buyMax') {
        cmp = (a.buyMax ?? -Infinity) - (b.buyMax ?? -Infinity);
      } else if (sortKey === 'spread') {
        const sA = a.sellMin != null && a.buyMax != null ? a.sellMin - a.buyMax : Infinity;
        const sB = b.sellMin != null && b.buyMax != null ? b.sellMin - b.buyMax : Infinity;
        cmp = sA - sB;
      }
      return sortAsc ? cmp : -cmp;
    });
    return sorted;
  }, [scopedQuotes, sortKey, sortAsc]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(key === 'region' || key === 'sellMin' || key === 'spread');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3 w-3 opacity-35" />;
    return sortAsc ? (
      <ArrowUp className="h-3 w-3 text-[#93c5fd]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#93c5fd]" />
    );
  };

  const formatDelta = (price: number | null, baseline: number | null) => {
    if (price == null || baseline == null || baseline <= 0) return null;
    const pct = ((price - baseline) / baseline) * 100;
    if (Math.abs(pct) < 0.05) return 'gleich';
    const sign = pct > 0 ? '+' : '−';
    return `${sign}${Math.abs(pct).toLocaleString('de-DE', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} %`;
  };

  const arbitrage =
    bestSell?.sellMin != null &&
    bestBuy?.buyMax != null &&
    bestBuy.buyMax > bestSell.sellMin
      ? {
          diff: bestBuy.buyMax - bestSell.sellMin,
          pct: ((bestBuy.buyMax - bestSell.sellMin) / bestSell.sellMin) * 100,
        }
      : null;

  const arbFromSystemId =
    arbitrage && bestSell
      ? (bestSell.sellMinSystemId ?? HUB_SYSTEM_FALLBACK[bestSell.regionId] ?? null)
      : null;
  const arbToSystemId =
    arbitrage && bestBuy
      ? (bestBuy.buyMaxSystemId ?? HUB_SYSTEM_FALLBACK[bestBuy.regionId] ?? null)
      : null;

  useEffect(() => {
    if (!open || !arbitrage || !arbFromSystemId || !arbToSystemId) {
      setArbRoute(null);
      return;
    }
    if (arbFromSystemId === arbToSystemId) {
      setArbRoute({
        from: arbFromSystemId,
        to: arbToSystemId,
        shortestJumps: 0,
        secureJumps: 0,
      });
      return;
    }
    const ctrl = new AbortController();
    void (async () => {
      try {
        const res = await fetch(
          `/api/routes/jumps?from=${arbFromSystemId}&to=${arbToSystemId}`,
          { signal: ctrl.signal },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          from: number;
          to: number;
          shortestJumps: number | null;
          secureJumps: number | null;
        };
        if (!ctrl.signal.aborted) {
          setArbRoute(data);
        }
      } catch {
        // ignore abort / transient route errors
      }
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, Boolean(arbitrage), arbFromSystemId, arbToSystemId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0f1319] shadow-2xl shadow-black/80"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-[#4ade80] uppercase">
              <Globe className="h-3.5 w-3.5" />
              <span>Regions-Preisvergleich (ohne Wurmlöcher)</span>
            </div>
            <h2 className="mt-0.5 truncate text-lg font-bold text-[#f3f5f8]">{itemName}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-white/[0.08] bg-[#0a0c10] p-0.5">
              <button
                type="button"
                disabled={scanning}
                onClick={() => setScope('hubs')}
                className={`rounded-md border px-3 py-1 text-xs font-medium transition-all whitespace-nowrap disabled:opacity-60 ${
                  scope === 'hubs'
                    ? 'border-[#4ade80]/35 bg-[#065f46]/85 text-[#dcfce7] shadow-[0_0_14px_-4px_rgba(34,197,94,0.45)]'
                    : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                }`}
              >
                Trade-Hubs
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => setScope('all')}
                className={`rounded-md border px-3 py-1 text-xs font-medium transition-all whitespace-nowrap disabled:opacity-60 ${
                  scope === 'all'
                    ? 'border-[#4ade80]/35 bg-[#065f46]/85 text-[#dcfce7] shadow-[0_0_14px_-4px_rgba(34,197,94,0.45)]'
                    : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                }`}
              >
                Alle Regionen
              </button>
            </div>

            {scanning ? (
              <button
                type="button"
                onClick={stopScan}
                className="flex items-center gap-1.5 rounded-lg bg-[#fda4af] px-3 py-1.5 text-xs font-semibold text-[#1a0b0e] transition-colors hover:bg-[#fecdd3] whitespace-nowrap"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stopp</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={loadingCache}
                onClick={() => void runScan(scope)}
                className="flex items-center gap-1.5 rounded-lg border border-[#4ade80]/45 bg-[#065f46] px-3 py-1.5 text-xs font-semibold text-[#dcfce7] shadow-[0_0_20px_-4px_rgba(34,197,94,0.48)] transition-all hover:bg-[#047857] disabled:opacity-60 whitespace-nowrap"
              >
                {scopedQuotes.length > 0 ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Neu abfragen</span>
                  </>
                ) : (
                  <>
                    <Search className="h-3.5 w-3.5" />
                    <span>Preise abfragen</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#151921] text-[#98a2b3] transition-colors hover:border-white/[0.16] hover:text-[#f3f5f8]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Exclude Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0c0f15] px-6 py-2.5 text-xs">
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
                  disabled={scanning}
                  onClick={() => onUpdateExcludeFlags({ ...excludeFlags, [key]: !active })}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap disabled:opacity-50 ${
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
          {(excludeFlags.nullsec ||
            excludeFlags.lowsec ||
            excludeFlags.highsec ||
            excludeFlags.npcStations ||
            excludeFlags.playerStations) && (
            <button
              type="button"
              disabled={scanning}
              onClick={() =>
                onUpdateExcludeFlags({
                  nullsec: false,
                  lowsec: false,
                  highsec: false,
                  npcStations: false,
                  playerStations: false,
                })
              }
              className="font-mono text-[10px] text-[#98a2b3] underline decoration-white/20 underline-offset-2 transition-colors hover:text-[#f3f5f8] disabled:opacity-50"
            >
              Filter zurücksetzen
            </button>
          )}
        </div>

        {/* Progress Bar */}
        {scanning && (
          <div className="border-b border-white/[0.06] bg-[#12161e] px-6 py-2.5">
            <div className="flex items-center justify-between font-mono text-[11px] text-[#98a2b3] tabular-nums">
              <span>{statusText}</span>
              {progress.total > 0 && (
                <span className="text-[#4ade80]">
                  {Math.round((progress.completed / progress.total) * 100)} %
                </span>
              )}
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="h-full rounded-full bg-[#22c55e] shadow-[0_0_10px_rgba(34,197,94,0.65)] transition-all duration-200"
                style={{
                  width: `${
                    progress.total > 0
                      ? Math.min(100, (progress.completed / progress.total) * 100)
                      : 12
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Best Sell / Best Buy Hero Cards */}
        <div className="grid grid-cols-1 gap-4 border-b border-white/[0.07] bg-[#0b0e13]/60 px-6 py-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#86efac]/25 bg-[#86efac]/[0.04] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.13em] text-[#86efac] uppercase">
                <TrendingDown className="h-3.5 w-3.5" />
                <span>Bester Einkauf (Niedrigster Sell)</span>
              </span>
              {bestSell && bestSell.regionId !== currentRegionId && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectRegion(bestSell.regionId);
                    onClose();
                  }}
                  className="rounded-md border border-[#86efac]/30 bg-[#86efac]/10 px-2 py-0.5 text-[11px] font-medium text-[#bbf7d0] transition-colors hover:bg-[#86efac]/20"
                >
                  Region wählen
                </button>
              )}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <span className="font-mono text-2xl font-bold text-[#86efac] tabular-nums">
                {bestSell ? formatIsk(bestSell.sellMin, true) : '—'}
              </span>
              {bestSell && currentQuote?.sellMin != null && bestSell.regionId !== currentRegionId && (
                <span className="font-mono text-[11px] text-[#bbf7d0]/80 tabular-nums">
                  {formatDelta(bestSell.sellMin, currentQuote.sellMin)} vs. aktuell
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#98a2b3]">
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-[#f3f5f8]">
                <span className="truncate">
                  {bestSell
                    ? bestSell.hubName
                      ? `${bestSell.regionName} · ${bestSell.hubName}`
                      : bestSell.regionName
                    : scanning
                      ? 'Suche…'
                      : scopedQuotes.length === 0
                        ? 'Noch nicht abgefragt'
                        : 'Keine Sell Orders gefunden'}
                </span>
                {bestSell && formatSecBadge(bestSell.sellMinSecurity) && (
                  <span
                    className={`shrink-0 font-mono text-[10px] font-semibold tabular-nums ${getEveSecColorClass(bestSell.sellMinSecurity ?? null)}`}
                    title="Security-Status des günstigsten Sell-Order-Systems"
                  >
                    {formatSecBadge(bestSell.sellMinSecurity)}
                  </span>
                )}
              </span>
              {bestSell && (
                <span className="shrink-0 font-mono text-[11px] text-[#667085] tabular-nums">
                  {formatNumber(bestSell.sellVolume)} Stk
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#93c5fd]/25 bg-[#93c5fd]/[0.04] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.13em] text-[#93c5fd] uppercase">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Bester Verkauf (Höchster Buy)</span>
              </span>
              {bestBuy && bestBuy.regionId !== currentRegionId && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectRegion(bestBuy.regionId);
                    onClose();
                  }}
                  className="rounded-md border border-[#93c5fd]/30 bg-[#93c5fd]/10 px-2 py-0.5 text-[11px] font-medium text-[#bfdbfe] transition-colors hover:bg-[#93c5fd]/20"
                >
                  Region wählen
                </button>
              )}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <span className="font-mono text-2xl font-bold text-[#93c5fd] tabular-nums">
                {bestBuy ? formatIsk(bestBuy.buyMax, true) : '—'}
              </span>
              {bestBuy && currentQuote?.buyMax != null && bestBuy.regionId !== currentRegionId && (
                <span className="font-mono text-[11px] text-[#bfdbfe]/80 tabular-nums">
                  {formatDelta(bestBuy.buyMax, currentQuote.buyMax)} vs. aktuell
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#98a2b3]">
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-[#f3f5f8]">
                <span className="truncate">
                  {bestBuy
                    ? bestBuy.hubName
                      ? `${bestBuy.regionName} · ${bestBuy.hubName}`
                      : bestBuy.regionName
                    : scanning
                      ? 'Suche…'
                      : scopedQuotes.length === 0
                        ? 'Noch nicht abgefragt'
                        : 'Keine Buy Orders gefunden'}
                </span>
                {bestBuy && formatSecBadge(bestBuy.buyMaxSecurity) && (
                  <span
                    className={`shrink-0 font-mono text-[10px] font-semibold tabular-nums ${getEveSecColorClass(bestBuy.buyMaxSecurity ?? null)}`}
                    title="Security-Status des höchsten Buy-Order-Systems"
                  >
                    {formatSecBadge(bestBuy.buyMaxSecurity)}
                  </span>
                )}
              </span>
              {bestBuy && (
                <span className="shrink-0 font-mono text-[11px] text-[#667085] tabular-nums">
                  {formatNumber(bestBuy.buyVolume)} Stk
                </span>
              )}
            </div>
          </div>

          {arbitrage && bestSell && bestBuy && (
            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#86efac]/20 bg-[#86efac]/[0.05] px-4 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#d5d9e0]">
                <span>
                  Cross-Region-Arbitrage:{' '}
                  <strong className="text-[#f3f5f8]">
                    {bestSell.hubName ?? bestSell.regionName}
                  </strong>{' '}
                  →{' '}
                  <strong className="text-[#f3f5f8]">
                    {bestBuy.hubName ?? bestBuy.regionName}
                  </strong>
                </span>
                {arbRoute && arbRoute.shortestJumps != null && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border border-[#93c5fd]/25 bg-[#93c5fd]/10 px-2 py-0.5 font-mono text-[11px] font-medium text-[#bfdbfe] tabular-nums"
                    title={
                      arbRoute.secureJumps != null
                        ? `Kürzeste Route: ${arbRoute.shortestJumps} Sprünge · Sichere Highsec-Route: ${arbRoute.secureJumps} Sprünge`
                        : `Kürzeste Route: ${arbRoute.shortestJumps} Sprünge`
                    }
                  >
                    <Navigation className="h-3 w-3 shrink-0" />
                    <span>
                      {arbRoute.shortestJumps === 0
                        ? '0 Sprünge (gleiches System)'
                        : `Min. ${arbRoute.shortestJumps} ${arbRoute.shortestJumps === 1 ? 'Sprung' : 'Sprünge'}`}
                    </span>
                    {arbRoute.secureJumps != null &&
                      arbRoute.secureJumps !== arbRoute.shortestJumps && (
                        <span className="text-[#93c5fd]/80">
                          ({arbRoute.secureJumps} Highsec)
                        </span>
                      )}
                  </span>
                )}
              </div>
              <span className="font-mono font-semibold text-[#86efac] tabular-nums">
                +{formatIsk(arbitrage.diff, true)} (+
                {arbitrage.pct.toLocaleString('de-DE', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}{' '}
                %)
              </span>
            </div>
          )}
        </div>

        {/* Table Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-6 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#98a2b3] tabular-nums">
            <span>
              {visibleQuotes.length} {visibleQuotes.length === 1 ? 'Region' : 'Regionen'} mit aktiven Orders
              {scopedQuotes.length > 0 ? ` (${scopedQuotes.length} in DB)` : ''}
            </span>
            {lastScanStats && lastScanStats.ruleExceeded > 0 && (
              <span className="text-amber-300">
                Hinweis: {lastScanStats.ruleExceeded}× &lt; 5 Min. erneut geladen
              </span>
            )}
            {lastScanStats && lastScanStats.ruleExceeded === 0 && (
              <span className="text-[#86efac]">
                {lastScanStats.fetched} aktualisiert (auch in Tag/Live verfügbar)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#667085] tabular-nums">
            <span>Richtwert: Orders 5 Min. · History 1× täglich</span>
            {lastFetchedAt && <span>Stand: {formatDateTime(lastFetchedAt)}</span>}
          </div>
        </div>

        {/* Comparison Table */}
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-[#141820]/95 backdrop-blur-sm">
              <tr className="border-b border-white/[0.07] font-mono text-[10px] tracking-[0.1em] text-[#98a2b3] uppercase">
                <th className="px-6 py-2.5 text-left font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('region')}
                    className="inline-flex items-center gap-1 hover:text-[#f3f5f8]"
                  >
                    <span>Region</span>
                    {renderSortIcon('region')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('sellMin')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#f3f5f8]"
                  >
                    <span>Sell Min</span>
                    {renderSortIcon('sellMin')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-medium">Sell Vol.</th>
                <th className="px-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('buyMax')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#f3f5f8]"
                  >
                    <span>Buy Max</span>
                    {renderSortIcon('buyMax')}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right font-medium">Buy Vol.</th>
                <th className="px-3 py-2.5 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('spread')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#f3f5f8]"
                  >
                    <span>Spread</span>
                    {renderSortIcon('spread')}
                  </button>
                </th>
                <th className="px-6 py-2.5 text-right font-medium">Aktion</th>
              </tr>
            </thead>
            <tbody>
              {visibleQuotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-[#667085]">
                    {scanning
                      ? 'Lade aktuelle Marktpreise aus ESI…'
                      : loadingCache
                        ? 'Lade gespeicherte Preise…'
                        : scopedQuotes.length === 0
                          ? 'Noch keine Preise gespeichert. Klicke oben auf „Preise abfragen“, um die Regionen aus ESI zu laden.'
                          : 'Keine Regionen mit aktiven Orders gefunden.'}
                  </td>
                </tr>
              ) : (
                visibleQuotes.map((q) => {
                  const isBestSell = bestSell?.regionId === q.regionId && q.sellMin != null;
                  const isBestBuy = bestBuy?.regionId === q.regionId && q.buyMax != null;
                  const isCurrent = q.regionId === currentRegionId;
                  const spread =
                    q.sellMin != null && q.buyMax != null ? q.sellMin - q.buyMax : null;
                  return (
                    <tr
                      key={q.regionId}
                      onClick={() => {
                        onSelectRegion(q.regionId);
                        onClose();
                      }}
                      className={`cursor-pointer border-b border-white/[0.05] transition-colors last:border-b-0 ${
                        isCurrent ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="px-6 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#f3f5f8]">{q.regionName}</span>
                          {q.hubName && (
                            <span className="font-mono text-[10px] text-[#4ade80]">
                              {q.hubName}
                            </span>
                          )}
                          {isCurrent && (
                            <span className="font-mono text-[10px] text-[#667085]">
                              aktuell
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          isBestSell ? 'font-bold text-[#86efac]' : 'text-[#d5d9e0]'
                        }`}
                      >
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <span>{formatIsk(q.sellMin, true)}</span>
                          {formatSecBadge(q.sellMinSecurity) && (
                            <span
                              className={`text-[10px] font-semibold ${getEveSecColorClass(q.sellMinSecurity ?? null)}`}
                            >
                              {formatSecBadge(q.sellMinSecurity)}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#667085] tabular-nums whitespace-nowrap">
                        {q.sellVolume > 0 ? formatNumber(q.sellVolume) : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          isBestBuy ? 'font-bold text-[#93c5fd]' : 'text-[#d5d9e0]'
                        }`}
                      >
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <span>{formatIsk(q.buyMax, true)}</span>
                          {formatSecBadge(q.buyMaxSecurity) && (
                            <span
                              className={`text-[10px] font-semibold ${getEveSecColorClass(q.buyMaxSecurity ?? null)}`}
                            >
                              {formatSecBadge(q.buyMaxSecurity)}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#667085] tabular-nums whitespace-nowrap">
                        {q.buyVolume > 0 ? formatNumber(q.buyVolume) : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          spread != null && spread < 0 ? 'text-[#86efac]' : 'text-[#98a2b3]'
                        }`}
                      >
                        {spread != null ? formatIsk(spread, true) : '—'}
                      </td>
                      <td className="px-6 py-2.5 text-right">
                        <span className="inline-flex rounded-md border border-white/[0.08] bg-[#171b22] px-2 py-0.5 font-mono text-[10px] text-[#98a2b3]">
                          Wechseln
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
