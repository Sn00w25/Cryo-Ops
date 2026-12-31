import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { ExcludeFlags, ScannerFeeConfig } from '../shared/types.ts';
import {
  computeOfflineRouteJumps,
  getOfflineStargateGraphStats,
} from '../server/sdeRouting.ts';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryo-ops-sde-nodes-'));
process.env.CRYO_OPS_HOME = tmpDir;
delete process.env.CRYO_OPS_SKIP_SDE_SEED;

const NO_EXCLUDE: ExcludeFlags = {
  nullsec: false,
  lowsec: false,
  highsec: false,
  npcStations: false,
  playerStations: false,
};

const FEES: ScannerFeeConfig = {
  salesTaxPct: 3.6,
  brokerFeePct: 3.0,
};

let dbMod: typeof import('../server/db.ts');
let industryMod: typeof import('../server/sdeIndustry.ts');

describe('EVE SDE 4-Node Integration (Routing, NPC Stations, Volumes, Industry & PI)', () => {
  before(async () => {
    dbMod = await import('../server/db.ts');
    industryMod = await import('../server/sdeIndustry.ts');
    dbMod.getDb();
  });

  after(() => {
    dbMod.closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('computes exact EVE stargate jump counts offline for shortest and secure routes', () => {
    const stats = getOfflineStargateGraphStats();
    assert.equal(stats.loaded, true);
    assert.ok(stats.systems > 5000, `Expected >5000 K-space systems, got ${stats.systems}`);

    // Jita (30000142) <-> Amarr (30002187) in CCP Tranquility SDE 3857798
    assert.equal(computeOfflineRouteJumps(30000142, 30002187, 'shortest'), 11);
    assert.equal(computeOfflineRouteJumps(30000142, 30002187, 'secure'), 34);
    // Symmetric reverse check
    assert.equal(computeOfflineRouteJumps(30002187, 30000142, 'secure'), 34);

    // Jita (30000142) <-> Dodixie (30002659)
    assert.equal(computeOfflineRouteJumps(30000142, 30002659, 'secure'), 15);

    // Same system = 0 jumps
    assert.equal(computeOfflineRouteJumps(30000142, 30000142, 'secure'), 0);

    // Wormhole system has no stargates -> null
    assert.equal(computeOfflineRouteJumps(31000001, 30000142, 'shortest'), null);
  });

  it('seeds NPC stations with reprocessing efficiency and computes Arbitrage hauling m3 and ISK/m3', () => {
    const db = dbMod.getDb();
    const row = db
      .prepare(`SELECT name, reprocessing_efficiency FROM stations WHERE location_id = ?`)
      .get(60003760) as { name: string; reprocessing_efficiency: number } | undefined;
    assert.equal(row?.name, 'Jita IV - Moon 4 - Caldari Navy Assembly Plant');
    assert.equal(row?.reprocessing_efficiency, 0.5);

    // Insert synthetic Arbitrage orders for Rifter (typeId 587, packagedVolume = 2500 m3)
    // Buy in Jita (30000142), sell to Buy order in Amarr (30002187)
    dbMod.saveRegionBulkOrders(
      10000002,
      [
        {
          typeId: 587,
          isBuy: false,
          price: 500_000,
          volumeRemain: 10,
          locationId: 60003760,
          systemId: 30000142,
          securityStatus: 0.9,
          isPlayerStructure: false,
        },
      ],
      1,
    );
    dbMod.saveRegionBulkOrders(
      10000043,
      [
        {
          typeId: 587,
          isBuy: true,
          price: 1_500_000,
          volumeRemain: 4,
          locationId: 60008494,
          systemId: 30002187,
          securityStatus: 1.0,
          isPlayerStructure: false,
        },
      ],
      1,
    );

    const scan = dbMod.runArbitrageScanQuery({
      mode: 'instant',
      scope: 'region_pair',
      buyRegionId: 10000002,
      sellRegionId: 10000043,
      groupId: null,
      fees: FEES,
      excludeFlags: NO_EXCLUDE,
      routeFlag: 'secure',
      maxJumps: 50,
      minNetProfitIsk: 100_000,
      minNetMarginPct: 1,
      limit: 20,
    });

    const rifterRow = scan.results.find((r) => r.typeId === 587);
    assert.ok(rifterRow, 'Expected Rifter arbitrage row');
    assert.equal(rifterRow.jumps, 34);
    assert.equal(rifterRow.tradableQty, 4);
    assert.equal(rifterRow.unitVolumeM3, 2500);
    assert.equal(rifterRow.totalVolumeM3, 10_000);
    assert.ok(
      rifterRow.iskPerM3 != null &&
        Math.abs(rifterRow.iskPerM3 - rifterRow.totalNetProfit / 10_000) < 0.01,
    );
    // Offline stargate graph resolved Jita->Amarr immediately with zero uncached route pairs!
    assert.equal(scan.uncachedRoutePairs.length, 0);
  });

  it('evaluates Manufacturing blueprints and Reactions with official EVE ME/TE formulas', () => {
    const stats = industryMod.getIndustrySdeStats();
    assert.equal(stats.loaded, true);
    assert.ok(stats.blueprintCount > 4000);
    assert.equal(stats.piSchematicCount, 68);

    const hits = industryMod.searchIndustryBlueprints({
      query: 'Rifter',
      activity: 'manufacturing',
      limit: 10,
    });
    const rifterBp = hits.find((h) => h.productTypeId === 587);
    assert.ok(rifterBp, 'Expected Rifter Blueprint in SDE catalog');

    const evalRes = industryMod.evaluateIndustryBlueprint({
      blueprintTypeId: rifterBp.blueprintTypeId,
      activity: 'manufacturing',
      regionId: 10000002,
      excludeFlags: NO_EXCLUDE,
      runs: 10,
      meLevel: 10,
      teLevel: 20,
      facilityMaterialBonusPct: 2.98,
      facilityTimeBonusPct: 32,
      systemCostIndexPct: 3.0,
      facilityTaxPct: 0.25,
      salesTaxPct: 3.6,
      priceOverrides: {
        587: 1_000_000,
        34: 5,
        35: 10,
        36: 50,
        37: 200,
      },
    });
    assert.ok(evalRes);
    assert.equal(evalRes.totalOutputQty, 10);
    assert.equal(evalRes.productUnitVolumeM3, 2500);
    assert.equal(evalRes.productTotalVolumeM3, 25_000);

    // Verify exact EVE ME formula on every material line
    for (const mat of evalRes.materials) {
      const expectedQty = Math.max(
        10,
        Math.ceil(10 * mat.baseQtyPerRun * 0.9 * (1 - 0.0298)),
      );
      assert.equal(mat.adjustedQty, expectedQty);
    }

    // Verify Reactions enforce ME=0 and TE=0 even if non-zero passed
    const rxList = industryMod.searchIndustryBlueprints({
      activity: 'reaction',
      limit: 5,
    });
    assert.ok(rxList.length > 0, 'Expected Reaction formulas in SDE catalog');
    const rxEval = industryMod.evaluateIndustryBlueprint({
      blueprintTypeId: rxList[0].blueprintTypeId,
      activity: 'reaction',
      regionId: 10000002,
      excludeFlags: NO_EXCLUDE,
      runs: 5,
      meLevel: 10,
      teLevel: 20,
      facilityMaterialBonusPct: 2.0,
      facilityTimeBonusPct: 20,
    });
    assert.ok(rxEval);
    assert.equal(rxEval.meLevel, 0);
    assert.equal(rxEval.teLevel, 0);
  });

  it('evaluates PI schematics with exact CCP POCO export and 50% import tax rules', () => {
    // Seed order snapshots for Bacteria (P1, typeId 2393) and Microorganisms (P0, typeId 2073)
    const now = new Date().toISOString();
    dbMod.saveOrderSnapshot(10000002, 2393, now, [
      {
        isBuy: false,
        price: 1_500,
        volumeRemain: 1000,
        locationId: 60003760,
        systemId: 30000142,
        securityStatus: 0.9,
        isPlayerStructure: false,
      },
    ]);
    dbMod.saveOrderSnapshot(10000002, 2073, now, [
      {
        isBuy: false,
        price: 5,
        volumeRemain: 100_000,
        locationId: 60003760,
        systemId: 30000142,
        securityStatus: 0.9,
        isPlayerStructure: false,
      },
    ]);

    const p1List = industryMod.evaluatePiSchematics({
      regionId: 10000002,
      excludeFlags: NO_EXCLUDE,
      tier: 1,
      pocoTaxPct: 10,
      salesTaxPct: 0,
      includeImportTax: true,
    });
    const bacteria = p1List.find((s) => s.outputTypeId === 2393);
    assert.ok(bacteria, 'Expected Bacteria P1 schematic');
    assert.equal(bacteria.cycleTimeSec, 1800);
    assert.equal(bacteria.cyclesPerHour, 2);
    assert.equal(bacteria.outputQtyPerCycle, 20);
    // Export tax: 20 units * 400 ISK P1 base value * 10% = 800 ISK
    assert.equal(bacteria.exportTaxPerCycle, 800);
    // Import tax: 3000 units * 5 ISK P0 base value * 10% * 50% = 750 ISK
    assert.equal(bacteria.importTaxPerCycle, 750);
    assert.equal(bacteria.totalPocoTaxPerCycle, 1550);
    // Revenue = 20 * 1500 = 30000; Input = 3000 * 5 = 15000; Net/cycle = 30000 - 15000 - 1550 = 13450
    assert.equal(bacteria.netProfitPerCycle, 13_450);
    assert.equal(bacteria.netProfitPerHour, 26_900);
  });

  it('filters Region Comparison quotes by Nullsec/Lowsec/Highsec and exposes exact systems for Cross-Region jump count', () => {
    const typeId = 34; // Tritanium
    const now = new Date().toISOString();

    // The Forge (10000002): cheap Lowsec sell (4.0), medium Highsec sell in Jita (5.5), Highsec buy (5.0)
    dbMod.saveOrderSnapshot(10000002, typeId, now, [
      {
        isBuy: false,
        price: 4.0,
        volumeRemain: 10_000,
        locationId: 60004588,
        systemId: 30000119, // lowsec system
        securityStatus: 0.2,
        isPlayerStructure: false,
      },
      {
        isBuy: false,
        price: 5.5,
        volumeRemain: 50_000,
        locationId: 60003760,
        systemId: 30000142, // Jita (0.9)
        securityStatus: 0.9,
        isPlayerStructure: false,
      },
      {
        isBuy: true,
        price: 5.0,
        volumeRemain: 20_000,
        locationId: 60003760,
        systemId: 30000142,
        securityStatus: 0.9,
        isPlayerStructure: false,
      },
    ]);

    // Domain (10000043): very high Nullsec buy (12.0), medium Highsec buy in Amarr (7.5)
    dbMod.saveOrderSnapshot(10000043, typeId, now, [
      {
        isBuy: true,
        price: 12.0,
        volumeRemain: 5_000,
        locationId: 1020000000001,
        systemId: 30002190,
        securityStatus: -0.4,
        isPlayerStructure: true,
      },
      {
        isBuy: true,
        price: 7.5,
        volumeRemain: 30_000,
        locationId: 60008494,
        systemId: 30002187, // Amarr (1.0)
        securityStatus: 1.0,
        isPlayerStructure: false,
      },
    ]);

    // Without exclusions: Lowsec sell 4.0 in The Forge, Nullsec buy 12.0 in Domain
    const unfiltered = dbMod.getRegionPriceQuotes(typeId, NO_EXCLUDE);
    const forgeAll = unfiltered.find((q) => q.regionId === 10000002);
    const domainAll = unfiltered.find((q) => q.regionId === 10000043);
    assert.equal(forgeAll?.sellMin, 4.0);
    assert.equal(forgeAll?.sellMinSystemId, 30000119);
    assert.equal(domainAll?.buyMax, 12.0);
    assert.equal(domainAll?.buyMaxSystemId, 30002190);

    // Excluding Nullsec + Lowsec: only Jita sell (5.5) and Amarr buy (7.5) remain
    const highsecOnly = dbMod.getRegionPriceQuotes(typeId, {
      ...NO_EXCLUDE,
      nullsec: true,
      lowsec: true,
    });
    const forgeHs = highsecOnly.find((q) => q.regionId === 10000002);
    const domainHs = highsecOnly.find((q) => q.regionId === 10000043);
    assert.equal(forgeHs?.sellMin, 5.5);
    assert.equal(forgeHs?.sellMinSystemId, 30000142);
    assert.equal(forgeHs?.sellMinSecurity, 0.9);
    assert.equal(domainHs?.buyMax, 7.5);
    assert.equal(domainHs?.buyMaxSystemId, 30002187);
    assert.equal(domainHs?.buyMaxSecurity, 1.0);

    // Cross-Region Arbitrage minimum jumps between Jita (sell) and Amarr (buy)
    assert.equal(
      computeOfflineRouteJumps(forgeHs!.sellMinSystemId!, domainHs!.buyMaxSystemId!, 'shortest'),
      11,
    );
    assert.equal(
      computeOfflineRouteJumps(forgeHs!.sellMinSystemId!, domainHs!.buyMaxSystemId!, 'secure'),
      34,
    );

    // Excluding Highsec removes Jita/Amarr highsec orders
    const noHighsec = dbMod.getRegionPriceQuotes(typeId, {
      ...NO_EXCLUDE,
      highsec: true,
    });
    const forgeNoHs = noHighsec.find((q) => q.regionId === 10000002);
    assert.equal(forgeNoHs?.sellMin, 4.0);
    assert.equal(forgeNoHs?.buyMax, null);
  });
});
