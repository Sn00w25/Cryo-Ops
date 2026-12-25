import type { ScannerBandKey, ScannerFeeConfig } from './types.ts';

export interface PriceVol {
  price: number;
  vol: number;
}

export interface DepthBandMetrics {
  volume: number;
  orderCount: number;
}

export interface LiquiditySideMetrics {
  liquidity: number | null;
  turnoverDays: number | null;
}

export interface SpreadMarginMetrics {
  grossSpreadPct: number | null;
  netProfitPerUnit: number | null;
  netMarginPct: number | null;
}

export interface InstantArbitrageMatch {
  matchedQty: number;
  avgBuyPrice: number;
  avgGrossSellPrice: number;
  totalBuyCost: number;
  totalNetProfit: number;
  grossMarginPct: number;
  netMarginPct: number;
  netProfitPerUnit: number;
}

export interface ListingArbitrageMatch {
  availQty: number;
  avgBuyPrice: number;
  totalBuyCost: number;
  totalNetProfit: number;
  grossMarginPct: number;
  netMarginPct: number;
  netProfitPerUnit: number;
}

/**
 * Loop-based minimum that never overflows the JS call stack even on
 * tens of thousands of regional orders.
 */
export function minPositive(values: readonly number[]): number | null {
  let min: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isFinite(v) && v > 0 && (min === null || v < min)) {
      min = v;
    }
  }
  return min;
}

/**
 * Loop-based maximum that never overflows the JS call stack on large arrays.
 */
export function maxPositive(values: readonly number[]): number | null {
  let max: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isFinite(v) && v > 0 && (max === null || v > max)) {
      max = v;
    }
  }
  return max;
}

/**
 * Computes the statistical median over positive finite numbers.
 */
export function calcMedian(values: readonly number[]): number | null {
  const sorted = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Maps a named price-band key to its fractional tolerance around best price.
 */
export function getBandPct(band: ScannerBandKey): number | null {
  if (band === 'pct2') return 0.02;
  if (band === 'pct5') return 0.05;
  if (band === 'pct10') return 0.1;
  return null;
}

/**
 * Clamps a percentage fee (0–50%) and converts it into a decimal factor (0–0.5).
 */
export function clampFeeRate(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(50, pct)) / 100;
}

/**
 * Computes market depth volume and order count within a price band
 * (sell: price <= bestSell * (1 + bandPct); buy: price >= bestBuy * (1 - bandPct)).
 */
export function computeBandDepth(
  orders: ReadonlyArray<{ price: number; volumeRemain: number }>,
  anchorPrice: number | null,
  side: 'sell' | 'buy',
  bandPct: number | null,
): DepthBandMetrics {
  let volume = 0;
  let orderCount = 0;

  if (side === 'sell') {
    const cap = bandPct != null && anchorPrice != null ? anchorPrice * (1 + bandPct) : null;
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (cap == null || o.price <= cap) {
        volume += o.volumeRemain;
        orderCount += 1;
      }
    }
  } else {
    const floor = bandPct != null && anchorPrice != null ? anchorPrice * (1 - bandPct) : null;
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (floor == null || o.price >= floor) {
        volume += o.volumeRemain;
        orderCount += 1;
      }
    }
  }

  return { volume, orderCount };
}

/**
 * Computes market liquidity ratio L = dailyVolume / bandVolume
 * and theoretical turnover duration T = bandVolume / dailyVolume (in days).
 */
export function computeLiquidityMetrics(
  dailyVolume: number,
  bandVolume: number,
): LiquiditySideMetrics {
  if (!Number.isFinite(dailyVolume) || dailyVolume <= 0 || !Number.isFinite(bandVolume) || bandVolume <= 0) {
    return { liquidity: null, turnoverDays: null };
  }
  return {
    liquidity: dailyVolume / bandVolume,
    turnoverDays: bandVolume / dailyVolume,
  };
}

/**
 * Calculates gross spread and after-fee station-trading margin when placing a Buy order
 * (+ broker fee) and listing a Sell order (- sales tax - broker fee).
 */
export function computeSpreadAndNetMargin(
  sellMin: number | null,
  buyMax: number | null,
  fees: ScannerFeeConfig,
): SpreadMarginMetrics {
  if (
    sellMin == null ||
    buyMax == null ||
    !Number.isFinite(sellMin) ||
    !Number.isFinite(buyMax) ||
    buyMax <= 0
  ) {
    return { grossSpreadPct: null, netProfitPerUnit: null, netMarginPct: null };
  }
  const salesTax = clampFeeRate(fees.salesTaxPct);
  const brokerFee = clampFeeRate(fees.brokerFeePct);
  const grossSpreadPct = ((sellMin - buyMax) / buyMax) * 100;
  const buyCost = buyMax * (1 + brokerFee);
  const sellRev = sellMin * (1 - salesTax - brokerFee);
  const netProfitPerUnit = sellRev - buyCost;
  const netMarginPct = buyCost > 0 ? (netProfitPerUnit / buyCost) * 100 : null;
  return { grossSpreadPct, netProfitPerUnit, netMarginPct };
}

/**
 * Walks origin Sell orders (cheapest first) against destination Buy orders (highest first)
 * to calculate the exact immediately executable arbitrage volume and net profit after taxes.
 */
export function matchInstantArbitrageBook(
  originSells: ReadonlyArray<PriceVol>,
  destBuys: ReadonlyArray<PriceVol>,
  revenueFactor: number,
): InstantArbitrageMatch | null {
  if (originSells.length === 0 || destBuys.length === 0 || revenueFactor <= 0) return null;

  const oSells = [...originSells].sort((a, b) => a.price - b.price);
  const dBuys = [...destBuys].sort((a, b) => b.price - a.price);

  let si = 0;
  let bi = 0;
  let sRem = oSells[0].vol;
  let bRem = dBuys[0].vol;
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

  if (matchedQty <= 0 || totalBuyCost <= 0) return null;
  const totalNetProfit = totalNetRev - totalBuyCost;
  const avgBuyPrice = totalBuyCost / matchedQty;
  const avgGrossSellPrice = totalNetRev / revenueFactor / matchedQty;
  return {
    matchedQty,
    avgBuyPrice,
    avgGrossSellPrice,
    totalBuyCost,
    totalNetProfit,
    grossMarginPct: ((avgGrossSellPrice - avgBuyPrice) / avgBuyPrice) * 100,
    netMarginPct: (totalNetProfit / totalBuyCost) * 100,
    netProfitPerUnit: totalNetProfit / matchedQty,
  };
}

/**
 * Evaluates a Sell-to-Sell listing arbitrage opportunity by accumulating cheapest origin
 * Sell orders within 2% of origin min (and below the target margin price ceiling).
 */
export function evaluateListingArbitrage(
  originSells: ReadonlyArray<PriceVol>,
  targetSellPrice: number,
  revenueFactor: number,
  minRatio: number,
): ListingArbitrageMatch | null {
  if (originSells.length === 0 || targetSellPrice <= 0 || revenueFactor <= 0 || minRatio <= 0) {
    return null;
  }

  const oSells = [...originSells].sort((a, b) => a.price - b.price);
  const topBuyPrice = oSells[0].price;
  const unitNetRev = targetSellPrice * revenueFactor;
  const buyCap = Math.min(topBuyPrice * 1.02, unitNetRev / minRatio);

  let availQty = 0;
  let totalBuyCost = 0;
  for (let i = 0; i < oSells.length; i++) {
    const s = oSells[i];
    if (s.price > buyCap) break;
    if (s.vol <= 0) continue;
    availQty += s.vol;
    totalBuyCost += s.vol * s.price;
  }

  if (availQty <= 0 || totalBuyCost <= 0) return null;
  const avgBuyPrice = totalBuyCost / availQty;
  const netProfitPerUnit = unitNetRev - avgBuyPrice;
  const totalNetProfit = netProfitPerUnit * availQty;

  return {
    availQty,
    avgBuyPrice,
    totalBuyCost,
    totalNetProfit,
    grossMarginPct: ((targetSellPrice - avgBuyPrice) / avgBuyPrice) * 100,
    netMarginPct: (netProfitPerUnit / avgBuyPrice) * 100,
    netProfitPerUnit,
  };
}
