import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcMedian,
  computeBandDepth,
  computeLiquidityMetrics,
  computeSpreadAndNetMargin,
  evaluateListingArbitrage,
  matchInstantArbitrageBook,
  maxPositive,
  minPositive,
} from '../shared/tradingMath.ts';
import {
  computeFleetPayouts,
  escapeCsvCell,
  pickLatestLootEntries,
} from '../src/lib/format.ts';
import type { LootEntry, SessionItemPrice } from '../shared/types.ts';

describe('shared/tradingMath', () => {
  it('computes stack-safe minPositive/maxPositive even on large arrays', () => {
    const big = new Array<number>(200_000);
    for (let i = 0; i < big.length; i++) big[i] = i + 1;
    big[500] = -10;
    big[1000] = Number.NaN;
    assert.equal(minPositive(big), 1);
    assert.equal(maxPositive(big), 200_000);
    assert.equal(minPositive([0, -5, Number.NaN]), null);
  });

  it('computes median for odd and even positive arrays', () => {
    assert.equal(calcMedian([10, 30, 20]), 20);
    assert.equal(calcMedian([10, 40, 20, 30]), 25);
    assert.equal(calcMedian([0, -1, 100]), 100);
    assert.equal(calcMedian([]), null);
  });

  it('computes ±5% sell and buy market depth accurately', () => {
    const sellOrders = [
      { price: 100, volumeRemain: 500 },
      { price: 104.9, volumeRemain: 300 },
      { price: 105.0, volumeRemain: 200 },
      { price: 120.0, volumeRemain: 90_000 }, // far outside 5%
    ];
    const sell5 = computeBandDepth(sellOrders, 100, 'sell', 0.05);
    assert.equal(sell5.volume, 1000);
    assert.equal(sell5.orderCount, 3);

    const buyOrders = [
      { price: 100, volumeRemain: 400 },
      { price: 95, volumeRemain: 600 },
      { price: 50, volumeRemain: 50_000 }, // lowball outside 5%
    ];
    const buy5 = computeBandDepth(buyOrders, 100, 'buy', 0.05);
    assert.equal(buy5.volume, 1000);
    assert.equal(buy5.orderCount, 2);
  });

  it('computes liquidity ratio L and turnover duration T', () => {
    const m = computeLiquidityMetrics(1000, 3000);
    assert.ok(m.liquidity !== null && Math.abs(m.liquidity - 1 / 3) < 1e-9);
    assert.equal(m.turnoverDays, 3);
    assert.deepEqual(computeLiquidityMetrics(0, 3000), { liquidity: null, turnoverDays: null });
    assert.deepEqual(computeLiquidityMetrics(1000, 0), { liquidity: null, turnoverDays: null });
  });

  it('computes after-fee spread and net station-trading margin', () => {
    const m = computeSpreadAndNetMargin(120, 100, { salesTaxPct: 4.5, brokerFeePct: 3.0 });
    assert.ok(m.grossSpreadPct !== null && Math.abs(m.grossSpreadPct - 20) < 1e-9);
    // Buy cost = 100 * 1.03 = 103; Sell rev = 120 * (1 - 0.075) = 111; Net = 8
    assert.ok(m.netProfitPerUnit !== null && Math.abs(m.netProfitPerUnit - 8) < 1e-9);
    assert.ok(m.netMarginPct !== null && Math.abs(m.netMarginPct - (8 / 103) * 100) < 1e-9);
  });

  it('matches multi-level instant arbitrage order books and stops when net revenue drops below cost', () => {
    const originSells = [
      { price: 100, vol: 10 },
      { price: 110, vol: 20 },
      { price: 150, vol: 50 }, // unprofitable
    ];
    const destBuys = [
      { price: 140, vol: 15 },
      { price: 120, vol: 10 },
      { price: 105, vol: 100 }, // unprofitable after tax
    ];
    // 5% sales tax => revenueFactor = 0.95
    // Level 1: 10 @ 100 vs 140*0.95=133 -> profit 330
    // Level 2: 5 @ 110 vs 140*0.95=133 -> profit 115
    // Level 3: 10 @ 110 vs 120*0.95=114 -> profit 40
    // Level 4: 5 @ 110 vs 105*0.95=99.75 -> stops!
    const match = matchInstantArbitrageBook(originSells, destBuys, 0.95);
    assert.ok(match !== null);
    assert.equal(match.matchedQty, 25);
    assert.ok(Math.abs(match.totalBuyCost - (10 * 100 + 15 * 110)) < 1e-9);
    assert.ok(Math.abs(match.totalNetProfit - 485) < 1e-9);
  });

  it('evaluates Sell-to-Sell listing arbitrage within 2% ceiling', () => {
    const originSells = [
      { price: 100, vol: 10 },
      { price: 102, vol: 5 },
      { price: 105, vol: 100 }, // above 1.02 * 100
    ];
    const match = evaluateListingArbitrage(originSells, 130, 0.925, 1.05);
    assert.ok(match !== null);
    assert.equal(match.availQty, 15);
    assert.ok(match.totalNetProfit > 0);
  });
});

describe('fleet payouts & CSV formula neutralization', () => {
  it('picks latest cumulative snapshot per (character, item) and computes payouts', () => {
    const entries: LootEntry[] = [
      {
        id: '1',
        sessionId: 's1',
        timestamp: '2026.03.10 20:00:00',
        characterName: 'Pilot A',
        characterId: 1001,
        itemName: 'Veldspar',
        typeId: 1230,
        itemGroup: 'Veldspar',
        quantity: 1000,
        sourceFile: 'f1.txt',
      },
      {
        id: '2',
        sessionId: 's1',
        timestamp: '2026.03.10 20:30:00',
        characterName: 'Pilot A',
        characterId: null,
        itemName: 'Veldspar',
        typeId: null,
        itemGroup: '',
        quantity: 2500,
        sourceFile: 'f2.txt',
      },
    ];
    const latest = pickLatestLootEntries(entries);
    assert.equal(latest.length, 1);
    assert.equal(latest[0].quantity, 2500);
    assert.equal(latest[0].characterId, 1001);
    assert.equal(latest[0].typeId, 1230);

    const prices: Record<string, SessionItemPrice> = {
      Veldspar: {
        itemName: 'Veldspar',
        typeId: 1230,
        unitPrice: 20,
        source: 'history_avg',
        regionId: 10000002,
        updatedAt: null,
      },
    };
    const payout = computeFleetPayouts(entries, prices, 90);
    assert.equal(payout.grandTotal, 2500 * 20 * 0.9);
    assert.equal(payout.pilots.length, 1);
    assert.equal(payout.pilots[0].totalPayout, 45_000);
  });

  it('neutralizes spreadsheet formula prefixes in string CSV cells while keeping numbers intact', () => {
    assert.equal(escapeCsvCell('=CMD|\' /C calc\'!A0'), "'=CMD|' /C calc'!A0");
    assert.equal(escapeCsvCell('+1+1'), "'+1+1");
    assert.equal(escapeCsvCell('-2+3'), "'-2+3");
    assert.equal(escapeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
    assert.equal(escapeCsvCell('  =HYPERLINK("http://evil")'), `"'  =HYPERLINK(""http://evil"")"`);
    // Numeric values remain plain numbers
    assert.equal(escapeCsvCell(-42.5), '-42.5');
    assert.equal(escapeCsvCell(12345), '12345');
    // Semicolon triggers quoting
    assert.equal(escapeCsvCell('Veldspar; Ore'), '"Veldspar; Ore"');
  });

  it('deducts Orca boost tax from enabled pilots and computes total boost earnings while exempting toggled-off pilots', () => {
    const entries: LootEntry[] = [
      {
        id: 'a1',
        sessionId: 's1',
        timestamp: '2026.03.10 21:00:00',
        characterName: 'Miner Alpha',
        characterId: 1001,
        itemName: 'Veldspar',
        typeId: 1230,
        itemGroup: 'Veldspar',
        quantity: 1000,
        sourceFile: 'f1.txt',
      },
      {
        id: 'b1',
        sessionId: 's1',
        timestamp: '2026.03.10 21:00:00',
        characterName: 'Orca Booster',
        characterId: 1002,
        itemName: 'Veldspar',
        typeId: 1230,
        itemGroup: 'Veldspar',
        quantity: 500,
        sourceFile: 'f1.txt',
      },
    ];
    const prices: Record<string, SessionItemPrice> = {
      Veldspar: {
        itemName: 'Veldspar',
        typeId: 1230,
        unitPrice: 100,
        source: 'order_buy',
        regionId: 10000002,
        updatedAt: null,
      },
    };
    // Payout 90% => Miner Alpha gross = 90_000, Orca Booster gross = 45_000
    // Orca Tax 10% with Orca Booster toggled OFF => Alpha pays 9_000 tax (net 81_000), Booster pays 0 tax (net 45_000)
    const payout = computeFleetPayouts(entries, prices, 90, {}, [], false, 10, ['Orca Booster']);
    const alpha = payout.pilots.find((p) => p.characterName === 'Miner Alpha')!;
    const booster = payout.pilots.find((p) => p.characterName === 'Orca Booster')!;

    assert.equal(alpha.grossPayout, 90_000);
    assert.equal(alpha.orcaTaxEnabled, true);
    assert.equal(alpha.orcaTaxAmount, 9_000);
    assert.equal(alpha.totalPayout, 81_000);

    assert.equal(booster.grossPayout, 45_000);
    assert.equal(booster.orcaTaxEnabled, false);
    assert.equal(booster.orcaTaxAmount, 0);
    assert.equal(booster.totalPayout, 45_000);

    assert.equal(payout.grossGrandTotal, 135_000);
    assert.equal(payout.totalOrcaTax, 9_000);
    assert.equal(payout.grandTotal, 126_000);
  });
});
