import { useMemo } from 'react';
import { Activity, Info, RefreshCw } from 'lucide-react';
import type { MarketItemDetail } from '../../shared/types.ts';
import { formatIskCompactWithUnit, formatNumber, formatShortDate } from '../lib/format.ts';

export type LiquidityDays = 7 | 14;
export type LiquidityBandKey = 'pct2' | 'pct5' | 'pct10' | 'all';

interface MarketLiquidityCardProps {
  itemDetail: MarketItemDetail;
  days: LiquidityDays;
  onChangeDays: (days: LiquidityDays) => void;
  band: LiquidityBandKey;
  onChangeBand: (band: LiquidityBandKey) => void;
  syncRunning: boolean;
  onFetchMissing: (opts: { includeHistory: boolean; includeOrders: boolean }) => void;
}

const BAND_OPTIONS: Array<{ key: LiquidityBandKey; label: string; desc: string }> = [
  { key: 'pct2', label: '±2 %', desc: 'innerhalb 2 % vom besten Preis' },
  { key: 'pct5', label: '±5 %', desc: 'innerhalb 5 % vom besten Preis' },
  { key: 'pct10', label: '±10 %', desc: 'innerhalb 10 % vom besten Preis' },
  { key: 'all', label: 'Gesamt', desc: 'alle gefilterten Orders' },
];

const parseUtcDateMs = (dateStr: string): number | null => {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
};

const formatDailyUnits = (val: number): string => {
  if (!Number.isFinite(val)) return '—';
  if (val >= 100) return `${formatNumber(val)} Stk`;
  if (val >= 1) {
    return `${val.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Stk`;
  }
  return `${val.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Stk`;
};

const formatRatio = (val: number | null): string => {
  if (val == null || !Number.isFinite(val)) return '—';
  if (val >= 100) return `${Math.round(val).toLocaleString('de-DE')}×`;
  if (val >= 10) return `${val.toLocaleString('de-DE', { maximumFractionDigits: 1 })}×`;
  return `${val.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`;
};

const formatTurnoverDays = (val: number | null): string => {
  if (val == null || !Number.isFinite(val)) return '—';
  if (val < 0.1) return '< 0,1 Tage';
  if (val >= 100) return `${Math.round(val).toLocaleString('de-DE')} Tage`;
  return `${val.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Tage`;
};

function rateTurnover(turnoverDays: number | null): {
  label: string;
  badgeClass: string;
  valueClass: string;
} {
  if (turnoverDays == null || !Number.isFinite(turnoverDays)) {
    return {
      label: 'Keine Daten',
      badgeClass: 'border-white/[0.1] bg-white/[0.04] text-[#98a2b3]',
      valueClass: 'text-[#98a2b3]',
    };
  }
  if (turnoverDays < 2) {
    return {
      label: 'Sehr liquide',
      badgeClass: 'border-[#4ade80]/40 bg-[#065f46]/70 text-[#dcfce7]',
      valueClass: 'text-[#86efac]',
    };
  }
  if (turnoverDays < 7) {
    return {
      label: 'Gut handelbar',
      badgeClass: 'border-[#38bdf8]/35 bg-[#172554]/75 text-[#dbeafe]',
      valueClass: 'text-[#93c5fd]',
    };
  }
  if (turnoverDays < 21) {
    return {
      label: 'Langsam',
      badgeClass: 'border-[#fcd34d]/35 bg-[#fcd34d]/10 text-[#fef08a]',
      valueClass: 'text-[#fcd34d]',
    };
  }
  return {
    label: 'Illiquide / Risiko',
    badgeClass: 'border-[#fda4af]/35 bg-[#fda4af]/12 text-[#fecdd3]',
    valueClass: 'text-[#fda4af]',
  };
}

export function MarketLiquidityCard({
  itemDetail,
  days,
  onChangeDays,
  band,
  onChangeBand,
  syncRunning,
  onFetchMissing,
}: MarketLiquidityCardProps) {
  const hasHistory = itemDetail.history.length > 0;
  const hasLiveOrders = Boolean(itemDetail.filteredSummary.lastFetchedAt);
  const depth = itemDetail.marketDepth;

  const volumeStats = useMemo(() => {
    if (!hasHistory) {
      return {
        dailyVolume: 0,
        dailyIskVolume: 0,
        totalVolume: 0,
        activeDays: 0,
        startDate: null as string | null,
        endDate: null as string | null,
      };
    }

    const dated = itemDetail.history
      .map((h) => ({ h, ms: parseUtcDateMs(h.date) }))
      .filter((x): x is { h: (typeof itemDetail.history)[number]; ms: number } => x.ms != null);

    if (dated.length === 0) {
      return {
        dailyVolume: 0,
        dailyIskVolume: 0,
        totalVolume: 0,
        activeDays: 0,
        startDate: null as string | null,
        endDate: null as string | null,
      };
    }

    const anchorMs = Math.max(...dated.map((d) => d.ms));
    const startMs = anchorMs - (days - 1) * 86_400_000;
    const anchorDateStr = new Date(anchorMs).toISOString().slice(0, 10);
    const startDateStr = new Date(startMs).toISOString().slice(0, 10);

    let totalVolume = 0;
    let totalIsk = 0;
    const activeDates = new Set<string>();

    for (const { h, ms } of dated) {
      if (ms < startMs || ms > anchorMs) continue;
      if (h.volume > 0) {
        totalVolume += h.volume;
        totalIsk += h.volume * (h.average || 0);
        activeDates.add(h.date);
      }
    }

    return {
      dailyVolume: totalVolume / days,
      dailyIskVolume: totalIsk / days,
      totalVolume,
      activeDays: activeDates.size,
      startDate: startDateStr,
      endDate: anchorDateStr,
    };
  }, [itemDetail.history, days, hasHistory]);

  const activeBand = depth?.bands[band] ?? {
    sellVolume: 0,
    sellOrderCount: 0,
    buyVolume: 0,
    buyOrderCount: 0,
  };
  const allBand = depth?.bands.all ?? activeBand;
  const bandMeta = BAND_OPTIONS.find((b) => b.key === band) ?? BAND_OPTIONS[1];

  const dailyVol = volumeStats.dailyVolume;
  const sellLiquidity =
    hasHistory && hasLiveOrders && dailyVol > 0 && activeBand.sellVolume > 0
      ? dailyVol / activeBand.sellVolume
      : null;
  const sellTurnover =
    hasHistory && hasLiveOrders && dailyVol > 0 && activeBand.sellVolume > 0
      ? activeBand.sellVolume / dailyVol
      : null;

  const buyLiquidity =
    hasHistory && hasLiveOrders && dailyVol > 0 && activeBand.buyVolume > 0
      ? dailyVol / activeBand.buyVolume
      : null;
  const buyTurnover =
    hasHistory && hasLiveOrders && dailyVol > 0 && activeBand.buyVolume > 0
      ? activeBand.buyVolume / dailyVol
      : null;

  const sellSharePct =
    allBand.sellVolume > 0 ? Math.min(100, (activeBand.sellVolume / allBand.sellVolume) * 100) : 0;
  const buySharePct =
    allBand.buyVolume > 0 ? Math.min(100, (activeBand.buyVolume / allBand.buyVolume) * 100) : 0;

  const sellRating = rateTurnover(sellTurnover);
  const buyRating = rateTurnover(buyTurnover);

  return (
    <section className="panel-modern mt-5 shrink-0 p-5">
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 shrink-0 text-[#4ade80]" />
            <h3 className="text-sm font-semibold tracking-tight text-[#f3f5f8]">
              Liquidität & Markttiefe
            </h3>
            <span className="font-mono text-[10px] tracking-[0.08em] text-[#98a2b3] uppercase">
              {bandMeta.label} · {days}T-Schnitt
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#667085]">
            Verhältnis zwischen rollierendem Handelsvolumen ({days} Kalendertage) und aktiver Markttiefe ({bandMeta.desc})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Rolling Window Switcher */}
          <div
            className="inline-flex rounded-lg border border-white/[0.08] bg-[#0d1015] p-0.5"
            title="Zeitraum für durchschnittliches Tagesvolumen (echte Kalendertage)"
          >
            {([7, 14] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeDays(d)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-all whitespace-nowrap ${
                  days === d
                    ? 'border-[#4ade80]/35 bg-[#065f46]/85 text-[#dcfce7] shadow-[0_0_12px_-4px_rgba(34,197,94,0.45)]'
                    : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                }`}
              >
                {d}T
              </button>
            ))}
          </div>

          {/* Price Band Switcher */}
          <div
            className="inline-flex rounded-lg border border-white/[0.08] bg-[#0d1015] p-0.5"
            title="Preisbereich für die aktive Markttiefe (Sell über Sell Min / Buy unter Buy Max)"
          >
            {BAND_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => onChangeBand(opt.key)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-all whitespace-nowrap ${
                  band === opt.key
                    ? 'border-[#4ade80]/35 bg-[#065f46]/85 text-[#dcfce7] shadow-[0_0_12px_-4px_rgba(34,197,94,0.45)]'
                    : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Missing data notice */}
      {(!hasHistory || !hasLiveOrders) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fcd34d]/25 bg-[#fcd34d]/[0.05] px-4 py-3 text-xs text-[#fef08a]">
          <span>
            Für die vollständige Liquiditätsberechnung fehlen noch{' '}
            {!hasHistory && !hasLiveOrders
              ? 'die Preishistorie und aktuelle Live-Orders'
              : !hasHistory
                ? 'die Preishistorie (Handelsvolumen)'
                : 'aktuelle Live-Orders (Markttiefe)'}
            .
          </span>
          <button
            type="button"
            disabled={syncRunning}
            onClick={() =>
              onFetchMissing({
                includeHistory: !hasHistory,
                includeOrders: !hasLiveOrders,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#4ade80]/45 bg-[#065f46] px-3 py-1.5 text-xs font-semibold text-[#dcfce7] shadow-[0_0_16px_-4px_rgba(34,197,94,0.45)] transition-all hover:bg-[#047857] disabled:opacity-40 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncRunning ? 'animate-spin' : ''}`} />
            <span>
              {!hasHistory && !hasLiveOrders
                ? 'Historie + Live-Orders abrufen'
                : !hasHistory
                  ? 'Historie abrufen'
                  : 'Live-Orders abrufen'}
            </span>
          </button>
        </div>
      )}

      {/* 3-Column Liquidity Metrics Grid */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Column 1: Rolling Daily Volume */}
        <div className="flex flex-col justify-between rounded-xl border border-white/[0.07] bg-[#0e1218]/90 p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-[0.12em] text-[#98a2b3] uppercase">
                Ø Handelsvolumen ({days}T)
              </span>
              {volumeStats.startDate && volumeStats.endDate && (
                <span className="font-mono text-[10px] text-[#667085] tabular-nums">
                  {formatShortDate(volumeStats.startDate)} – {formatShortDate(volumeStats.endDate)}
                </span>
              )}
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-[#f3f5f8] tabular-nums">
              {hasHistory ? `${formatDailyUnits(dailyVol)} / Tag` : '—'}
            </div>
            <div className="mt-1 font-mono text-xs text-[#86efac] tabular-nums">
              {hasHistory ? `~${formatIskCompactWithUnit(volumeStats.dailyIskVolume)} / Tag` : 'Keine Historie'}
            </div>
          </div>

          <div className="mt-4 space-y-1.5 border-t border-white/[0.06] pt-3 font-mono text-[11px] tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#667085]">Gesamt ({days} Tage)</span>
              <span className="text-[#d5d9e0]">
                {hasHistory ? `${formatNumber(volumeStats.totalVolume)} Stk` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#667085]">Aktive Handelstage</span>
              <span className="text-[#d5d9e0]">
                {hasHistory ? `${volumeStats.activeDays} / ${days} Tage` : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Column 2: Sell Side Liquidity */}
        <div className="flex flex-col justify-between rounded-xl border border-white/[0.07] bg-[#0e1218]/90 p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-[0.12em] text-[#93c5fd] uppercase">
                Sell-Markttiefe ({bandMeta.label})
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap ${sellRating.badgeClass}`}
              >
                {hasLiveOrders && activeBand.sellVolume === 0 ? 'Kein Angebot' : sellRating.label}
              </span>
            </div>

            <div className="mt-2 flex items-baseline justify-between gap-3">
              <div className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${sellRating.valueClass}`}>
                {formatTurnoverDays(sellTurnover)}
              </div>
              <div
                className="font-mono text-xs text-[#98a2b3] tabular-nums"
                title="Sell-Marktliquidität: L_sell = Ø Tagesvolumen / Sell-Volumen (höher = Angebot wird schneller abgebaut)"
              >
                L<sub className="text-[9px]">sell</sub>:{' '}
                <strong className="text-[#f3f5f8]">{formatRatio(sellLiquidity)}</strong>
              </div>
            </div>

            <div className="mt-1 font-mono text-[11px] text-[#98a2b3] tabular-nums">
              {hasLiveOrders ? (
                <>
                  <strong className="text-[#e2e8f0]">{formatNumber(activeBand.sellVolume)} Stk</strong>
                  {band !== 'all' && (
                    <span className="text-[#667085]">
                      {' '}
                      von {formatNumber(allBand.sellVolume)} gesamt
                    </span>
                  )}
                  <span className="text-[#667085]"> · {formatNumber(activeBand.sellOrderCount)} Orders</span>
                </>
              ) : (
                'Keine Live-Orders'
              )}
            </div>
          </div>

          <div className="mt-4 border-t border-white/[0.06] pt-3">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#667085] tabular-nums">
              <span>{band === 'all' ? 'Gesamtes Sell-Orderbuch' : `Anteil im ${bandMeta.label}-Preisband`}</span>
              <span className="text-[#98a2b3]">{hasLiveOrders ? `${Math.round(sellSharePct)} %` : '—'}</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="h-full rounded-full bg-[#38bdf8] transition-all duration-200"
                style={{ width: `${hasLiveOrders ? sellSharePct : 0}%` }}
              />
            </div>
          </div>
        </div>

        {/* Column 3: Buy Side Liquidity */}
        <div className="flex flex-col justify-between rounded-xl border border-white/[0.07] bg-[#0e1218]/90 p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-[0.12em] text-[#fcd34d] uppercase">
                Buy-Markttiefe ({bandMeta.label})
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap ${buyRating.badgeClass}`}
              >
                {hasLiveOrders && activeBand.buyVolume === 0 ? 'Keine Nachfrage' : buyRating.label}
              </span>
            </div>

            <div className="mt-2 flex items-baseline justify-between gap-3">
              <div className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${buyRating.valueClass}`}>
                {formatTurnoverDays(buyTurnover)}
              </div>
              <div
                className="font-mono text-xs text-[#98a2b3] tabular-nums"
                title="Buy-Marktliquidität: L_buy = Ø Tagesvolumen / Buy-Volumen (höher = Kaufnachfrage wird schneller bedient)"
              >
                L<sub className="text-[9px]">buy</sub>:{' '}
                <strong className="text-[#f3f5f8]">{formatRatio(buyLiquidity)}</strong>
              </div>
            </div>

            <div className="mt-1 font-mono text-[11px] text-[#98a2b3] tabular-nums">
              {hasLiveOrders ? (
                <>
                  <strong className="text-[#e2e8f0]">{formatNumber(activeBand.buyVolume)} Stk</strong>
                  {band !== 'all' && (
                    <span className="text-[#667085]">
                      {' '}
                      von {formatNumber(allBand.buyVolume)} gesamt
                    </span>
                  )}
                  <span className="text-[#667085]"> · {formatNumber(activeBand.buyOrderCount)} Orders</span>
                </>
              ) : (
                'Keine Live-Orders'
              )}
            </div>
          </div>

          <div className="mt-4 border-t border-white/[0.06] pt-3">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#667085] tabular-nums">
              <span>{band === 'all' ? 'Gesamtes Buy-Orderbuch' : `Anteil im ${bandMeta.label}-Preisband`}</span>
              <span className="text-[#98a2b3]">{hasLiveOrders ? `${Math.round(buySharePct)} %` : '—'}</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="h-full rounded-full bg-[#fbbf24] transition-all duration-200"
                style={{ width: `${hasLiveOrders ? buySharePct : 0}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Formula & Caveat Footer */}
      <div className="mt-3.5 flex items-start gap-2 text-[11px] leading-relaxed text-[#667085]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ade80]/75" />
        <span>
          <strong className="font-medium text-[#98a2b3]">Umschlag (T)</strong> = Ordervolumen / Ø Tagesvolumen (theoretischer Best-Case, da ESI-Umsatz Buy &amp; Sell zusammenfasst) ·{' '}
          <strong className="font-medium text-[#98a2b3]">Liquidität (L)</strong> = Ø Tagesvolumen / Ordervolumen · Tage ohne Handel zählen im {days}T-Schnitt als 0.
        </span>
      </div>
    </section>
  );
}
