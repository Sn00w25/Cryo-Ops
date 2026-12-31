import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findRefineryItemByName, toggleCompressedCatalogItem } from '../shared/refineryData.ts';
import {
  DEFAULT_REFINERY_CONFIG,
  computeEffectiveYield,
  computeFacilityTaxPct,
  computeRefineryReport,
  parseOreInputText,
  type RefineryMarketQuote,
} from '../shared/refineryMath.ts';

describe('EVE Refinery Reprocessing Formula', () => {
  it('calculates exact Nullsec Tatara T2 Rig + Max Skills + RX-804 yield (~90.63%)', () => {
    const res = computeEffectiveYield(DEFAULT_REFINERY_CONFIG);
    // 53% * 1.055 * 1.12 * 1.15 * 1.10 * 1.10 * 1.04 = 0.906299...
    assert.ok(Math.abs(res.effectiveYieldPct - 90.63) < 0.02, `Expected ~90.63%, got ${res.effectiveYieldPct}`);
    assert.equal(res.securityMultiplier, 1.12);
    assert.equal(res.structureMultiplier, 1.055);
  });

  it('ignores security multiplier when no rig is fitted on an Upwell structure', () => {
    const res = computeEffectiveYield({
      ...DEFAULT_REFINERY_CONFIG,
      rig: 'none',
      security: 'nullsec',
    });
    assert.equal(res.securityMultiplier, 1.0);
    assert.equal(res.rigBonusPct, 0);
  });

  it('computes NPC station base yield (50%) and standing-based tax (0% at 6.67)', () => {
    const npcBase = computeEffectiveYield({
      ...DEFAULT_REFINERY_CONFIG,
      facility: 'npc',
      npcStanding: 0,
    });
    assert.ok(Math.abs(npcBase.effectiveYieldPct - 72.36) < 0.05, `Expected ~72.36%, got ${npcBase.effectiveYieldPct}`);
    assert.equal(computeFacilityTaxPct({ ...DEFAULT_REFINERY_CONFIG, facility: 'npc', npcStanding: 0 }), 5);
    assert.equal(computeFacilityTaxPct({ ...DEFAULT_REFINERY_CONFIG, facility: 'npc', npcStanding: 6.67 }), 0);
  });
});

describe('Refinery Ore Parser & Catalog', () => {
  it('recognizes standard, Equinox, Moon, Ice, and Compressed variants from EVE copy-paste', () => {
    const parsed = parseOreInputText(
      [
        'Compressed Veldspar\t45.200\tVeldspar\t45,2 m3',
        'Mordunium 12,000',
        '50 x Blue Ice',
        'Compressed Veldspar\t800',
        'Unbekanntes Modul 5',
      ].join('\n'),
    );

    assert.equal(parsed.entries.length, 3);
    assert.equal(parsed.entries[0].item.name, 'Compressed Veldspar');
    assert.equal(parsed.entries[0].quantity, 46000);
    assert.equal(parsed.entries[1].item.name, 'Mordunium');
    assert.equal(parsed.entries[1].quantity, 12000);
    assert.equal(parsed.entries[2].item.name, 'Blue Ice');
    assert.equal(parsed.entries[2].quantity, 50);
    assert.deepEqual(parsed.unrecognizedLines, ['Unbekanntes Modul 5']);
  });

  it('toggles compressed <-> uncompressed ore variants cleanly using SDE pairs', () => {
    const raw = findRefineryItemByName('Zeolites');
    assert.ok(raw !== null);
    assert.equal(raw.typeId, 45490);
    const comp = toggleCompressedCatalogItem(raw);
    assert.equal(comp.name, 'Compressed Zeolites');
    assert.equal(comp.typeId, 62463);
    assert.ok(Math.abs(comp.unitVolume - 0.1) < 1e-6);
    assert.equal(toggleCompressedCatalogItem(comp).name, 'Zeolites');
  });

  it('matches official CCP SDE yields for standard, Equinox, A0, and moon ores and resolves legacy names', () => {
    const plagio = findRefineryItemByName('Plagioclase');
    assert.deepEqual(plagio?.yieldsPerBatch, { Tritanium: 175, Mexallon: 70 });

    const pyrox = findRefineryItemByName('Pyroxeres');
    assert.deepEqual(pyrox?.yieldsPerBatch, { Pyerite: 90, Mexallon: 30 });

    const kernite = findRefineryItemByName('Kernite');
    assert.deepEqual(kernite?.yieldsPerBatch, { Mexallon: 60, Isogen: 120 });

    const jaspet = findRefineryItemByName('Jaspet');
    assert.deepEqual(jaspet?.yieldsPerBatch, { Mexallon: 150, Nocxium: 50 });

    const omber = findRefineryItemByName('Omber');
    assert.deepEqual(omber?.yieldsPerBatch, { Pyerite: 90, Isogen: 75 });

    const mordunium = findRefineryItemByName('Mordunium');
    assert.deepEqual(mordunium?.yieldsPerBatch, { Pyerite: 97 });

    const kylixium = findRefineryItemByName('Kylixium');
    assert.deepEqual(kylixium?.yieldsPerBatch, { Tritanium: 300, Pyerite: 200, Mexallon: 550 });

    // Legacy pre-Grade names resolve to exact SDE entries
    const legacyVeld = findRefineryItemByName('Compressed Concentrated Veldspar');
    assert.equal(legacyVeld?.name, 'Compressed Veldspar II-Grade');
    assert.equal(legacyVeld?.typeId, 62517);
    assert.deepEqual(legacyVeld?.yieldsPerBatch, { Tritanium: 420 });

    const legacyIce = findRefineryItemByName('Thick Blue Ice');
    assert.equal(legacyIce?.name, 'Blue Ice IV-Grade');
    assert.equal(legacyIce?.typeId, 17975);
  });
});

describe('Refinery Profit Calculation & Manual Off-Market Overrides', () => {
  it('handles 100-unit batches, leftovers, selected market price metric, and custom ore price offers', () => {
    const veldspar = findRefineryItemByName('Compressed Veldspar');
    assert.ok(veldspar !== null);
    const quotes = new Map<string, RefineryMarketQuote>([
      [
        'compressed veldspar',
        {
          name: 'Compressed Veldspar',
          typeId: 62516,
          buyMax: 25,
          sellMin: 30,
          avg5d: 27,
          avg30d: 26,
          latestAvg: 27,
        },
      ],
      [
        'tritanium',
        {
          name: 'Tritanium',
          typeId: 34,
          buyMax: 5,
          sellMin: 6,
          avg5d: 5.5,
          avg30d: 5.2,
          latestAvg: 5.5,
        },
      ],
    ]);

    // 1050 units => 10 batches (1000 reprocessed) + 50 leftover
    // At 90.63% yield, 10 batches * 400 Tritanium = 3625 Tritanium
    // At Sell Min 6 ISK => 21,750 gross; 1% tax => 21,532.5 net
    // At market Buy Max 25 ISK => 1000 * 25 = 25,000 input => sell_raw
    const marketResult = computeRefineryReport({
      entries: [{ item: veldspar, quantity: 1050 }],
      config: DEFAULT_REFINERY_CONFIG,
      quotesByLowerName: quotes,
      orePriceMetric: 'buyMax',
      materialPriceMetric: 'sellMin',
    });

    assert.equal(marketResult.oreRows[0].batches, 10);
    assert.equal(marketResult.oreRows[0].leftoverQty, 50);
    assert.equal(marketResult.materialRows[0].materialName, 'Tritanium');
    assert.equal(marketResult.materialRows[0].quantity, 3625);
    assert.equal(marketResult.verdict, 'sell_raw');

    // Off-market offer of 18 ISK per Compressed Veldspar => 18,000 input vs 21,532.5 net => refine!
    const customOfferResult = computeRefineryReport({
      entries: [{ item: veldspar, quantity: 1050 }],
      config: DEFAULT_REFINERY_CONFIG,
      quotesByLowerName: quotes,
      orePriceMetric: 'buyMax',
      materialPriceMetric: 'sellMin',
      customOrePrices: { 'compressed veldspar': 18 },
    });

    assert.equal(customOfferResult.oreRows[0].isManualPrice, true);
    assert.equal(customOfferResult.oreRows[0].effectiveUnitPrice, 18);
    assert.equal(customOfferResult.manualOverrideCount, 1);
    assert.equal(customOfferResult.verdict, 'refine');
    assert.ok(customOfferResult.netDeltaIsk > 3000);
  });
});
