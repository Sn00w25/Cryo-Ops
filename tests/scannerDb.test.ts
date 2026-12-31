import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExcludeFlags } from '../shared/types.ts';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cryo-ops-db-test-'));
process.env.CRYO_OPS_HOME = tmpHome;
process.env.CRYO_OPS_SKIP_SDE_SEED = '1';

// Dynamically import after setting CRYO_OPS_HOME so SQLite runs inside an isolated temp directory
const dbMod = await import('../server/db.ts');

const NO_EXCLUDE: ExcludeFlags = {
  nullsec: false,
  lowsec: false,
  highsec: false,
  npcStations: false,
  playerStations: false,
};

function isoDateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

describe('SQLite market & 3-in-1 scanner queries (isolated DB)', () => {
  before(() => {
    dbMod.ensureDirectories();
    dbMod.getDb();

    dbMod.upsertMarketGroups([
      { marketGroupId: 10, parentGroupId: null, name: 'Ships', description: '', hasTypes: false, loaded: true },
      { marketGroupId: 11, parentGroupId: 10, name: 'Frigates', description: '', hasTypes: true, loaded: true },
      { marketGroupId: 20, parentGroupId: null, name: 'Materials', description: '', hasTypes: true, loaded: true },
    ]);

    dbMod.upsertItemTypes([
      { typeId: 587, name: 'Rifter', marketGroupId: 11 },
      { typeId: 34, name: 'Tritanium', marketGroupId: 20 },
      { typeId: 35, name: 'Pyerite', marketGroupId: 20 },
    ]);

    dbMod.upsertStationNames([
      { locationId: 60003760, name: 'Jita IV - Moon 4 - Caldari Navy Assembly Plant' },
      { locationId: 60008494, name: 'Amarr VIII (Oris) - Emperor Family Academy' },
    ]);

    // Seed 7 days of price history in Jita (10000002) and Amarr (10000043)
    const jitaHist = Array.from({ length: 7 }, (_, i) => ({
      date: isoDateDaysAgo(i + 1),
      average: 500_000,
      highest: 520_000,
      lowest: 480_000,
      volume: 100,
      orderCount: 25,
    }));
    dbMod.savePriceHistory(10000002, 587, jitaHist);

    const amarrHist = Array.from({ length: 7 }, (_, i) => ({
      date: isoDateDaysAgo(i + 1),
      average: 750_000,
      highest: 800_000,
      lowest: 700_000,
      volume: 40,
      orderCount: 15,
    }));
    dbMod.savePriceHistory(10000043, 587, amarrHist);
    dbMod.savePriceHistory(10000043, 35, amarrHist); // Pyerite has history in Amarr, but 0 sell orders => stockout!

    // Seed regional bulk orders for Jita (10000002)
    dbMod.saveRegionBulkOrders(
      10000002,
      [
        {
          typeId: 587,
          isBuy: false,
          price: 500_000,
          volumeRemain: 80,
          locationId: 60003760,
          systemId: 30000142,
          securityStatus: 0.9,
          isPlayerStructure: false,
        },
        {
          typeId: 587,
          isBuy: true,
          price: 400_000,
          volumeRemain: 60,
          locationId: 60003760,
          systemId: 30000142,
          securityStatus: 0.9,
          isPlayerStructure: false,
        },
        {
          typeId: 35,
          isBuy: false,
          price: 450_000,
          volumeRemain: 200,
          locationId: 60003760,
          systemId: 30000142,
          securityStatus: 0.9,
          isPlayerStructure: false,
        },
      ],
      1,
    );

    // Seed regional bulk orders for Amarr (10000043):
    // Rifter has scarce sell supply (20 units vs 40/day => T_sell = 0.5 days) AND a lucrative Buy order @ 700k
    dbMod.saveRegionBulkOrders(
      10000043,
      [
        {
          typeId: 587,
          isBuy: false,
          price: 780_000,
          volumeRemain: 20,
          locationId: 60008494,
          systemId: 30002187,
          securityStatus: 1.0,
          isPlayerStructure: false,
        },
        {
          typeId: 587,
          isBuy: true,
          price: 700_000,
          volumeRemain: 30,
          locationId: 60008494,
          systemId: 30002187,
          securityStatus: 1.0,
          isPlayerStructure: false,
        },
      ],
      1,
    );

    dbMod.upsertRouteJumps([
      {
        originSystemId: 30000142,
        destinationSystemId: 30002187,
        routeFlag: 'secure',
        jumps: 10,
      },
    ]);
  });

  after(() => {
    dbMod.closeDb();
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('resolves descendant market groups and enriches batched market item searches', () => {
    const items = dbMod.searchMarketItems({
      groupId: 10, // parent group 'Ships' should include child 'Frigates' -> Rifter
      regionId: 10000002,
      excludeFlags: NO_EXCLUDE,
      limit: 50,
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].typeId, 587);
    assert.equal(items[0].name, 'Rifter');
    assert.equal(items[0].groupName, 'Frigates');
    assert.equal(items[0].avg5d, 500_000);
  });

  it('finds liquid items with accurate turnover and net margin via runLiquidityScanQuery', () => {
    const out = dbMod.runLiquidityScanQuery({
      regionId: 10000002,
      days: 7,
      band: 'pct5',
      fees: { salesTaxPct: 4.5, brokerFeePct: 3.0 },
      excludeFlags: NO_EXCLUDE,
      minDailyIsk: 1_000_000,
      minNetMarginPct: 5,
      maxTurnoverDays: 5,
    });
    assert.equal(out.meta.source, 'bulk');
    assert.equal(out.results.length, 1);
    assert.equal(out.results[0].typeId, 587);
    // 80 sell volume / 100 daily volume = 0.8 days
    assert.ok(
      out.results[0].sellTurnoverDays !== null &&
        Math.abs(out.results[0].sellTurnoverDays - 0.8) < 1e-6,
    );
  });

  it('detects both scarce items and stockouts with reference hub import margin via runShortageScanQuery', () => {
    const out = dbMod.runShortageScanQuery({
      regionId: 10000043,
      refRegionId: 10000002,
      days: 7,
      band: 'pct5',
      fees: { salesTaxPct: 4.5, brokerFeePct: 3.0 },
      excludeFlags: NO_EXCLUDE,
      maxTurnoverDays: 1.5,
      includeStockouts: true,
      minDailyVolume: 5,
    });
    assert.equal(out.meta.hasRefScan, true);
    const byId = new Map(out.results.map((r) => [r.typeId, r]));
    assert.ok(byId.has(587), 'Expected scarce Rifter in Amarr');
    assert.ok(byId.has(35), 'Expected stockout Pyerite in Amarr');
    assert.equal(byId.get(35)?.stockout, true);
    assert.equal(byId.get(587)?.stockout, false);
    assert.equal(byId.get(587)?.refSellMin, 500_000);
    assert.ok((byId.get(587)?.importNetMarginPct ?? 0) > 30);
  });

  it('detects instant & listing arbitrage and enforces maxJumps filter', () => {
    const instant = dbMod.runArbitrageScanQuery({
      mode: 'instant',
      scope: 'region_pair',
      buyRegionId: 10000002,
      sellRegionId: 10000043,
      fees: { salesTaxPct: 4.5, brokerFeePct: 3.0 },
      excludeFlags: NO_EXCLUDE,
      routeFlag: 'secure',
      maxJumps: 12,
      minNetProfitIsk: 100_000,
      minNetMarginPct: 5,
    });
    assert.equal(instant.results.length, 1);
    assert.equal(instant.results[0].typeId, 587);
    assert.equal(instant.results[0].jumps, 10);
    assert.equal(instant.results[0].tradableQty, 30); // min(80 sell, 30 buy)

    // maxJumps = 5 should filter out the 10-jump route
    const tooFar = dbMod.runArbitrageScanQuery({
      mode: 'instant',
      scope: 'region_pair',
      buyRegionId: 10000002,
      sellRegionId: 10000043,
      fees: { salesTaxPct: 4.5, brokerFeePct: 3.0 },
      excludeFlags: NO_EXCLUDE,
      routeFlag: 'secure',
      maxJumps: 5,
      minNetProfitIsk: 100_000,
      minNetMarginPct: 5,
    });
    assert.equal(tooFar.results.length, 0);

    // Listing mode (Jita 500k sell -> Amarr 780k sell)
    const listing = dbMod.runArbitrageScanQuery({
      mode: 'listing',
      scope: 'region_pair',
      buyRegionId: 10000002,
      sellRegionId: 10000043,
      fees: { salesTaxPct: 4.5, brokerFeePct: 3.0 },
      excludeFlags: NO_EXCLUDE,
      routeFlag: 'secure',
      maxJumps: 15,
      minNetProfitIsk: 100_000,
      minNetMarginPct: 5,
    });
    assert.equal(listing.results.length, 1);
    assert.equal(listing.results[0].tradableQty, 80);
  });

  it('persists Orca tax settings and preserves frozen prices on unlock until explicitly cleared', () => {
    const t1 = new Date(Date.now() - 3_600_000).toISOString();
    const t2 = new Date().toISOString();
    // Seed live buy order price = 500 ISK for Tritanium (typeId 34)
    dbMod.saveOrderSnapshot(10000002, 34, t1, [
      {
        isBuy: true,
        price: 500,
        volumeRemain: 10_000,
        locationId: 60003760,
        systemId: 30000142,
        securityStatus: 0.9,
        isPlayerStructure: false,
      },
    ]);

    const sess = dbMod.createSession({ name: 'Orca Ops Test', priceRegionId: 10000002 });
    assert.equal(sess.orcaTaxRate, 10);
    assert.deepEqual(sess.orcaTaxExcludedPilots, []);
    assert.deepEqual(sess.orcaTaxPaidPilots, []);
    assert.equal(sess.hasFrozenPrices, false);

    dbMod.insertLootEntries(sess.id, 'test.txt', '/tmp/test.txt', [
      {
        id: 'e1',
        timestamp: '2026.12.28 10:05:00',
        characterName: 'Miner One',
        itemName: 'Tritanium',
        itemGroup: 'Mineral',
        quantity: 100,
      },
    ]);

    // Update Orca tax rate (values > 10 are clamped to 10% max), excluded pilot & paid pilot
    const clampedPatch = dbMod.updateSession(sess.id, {
      orcaTaxRate: 15,
      orcaTaxExcludedPilots: ['Booster Alt'],
      orcaTaxPaidPilots: ['Miner One'],
    });
    assert.equal(clampedPatch?.orcaTaxRate, 10);
    assert.deepEqual(clampedPatch?.orcaTaxExcludedPilots, ['Booster Alt']);
    assert.deepEqual(clampedPatch?.orcaTaxPaidPilots, ['Miner One']);

    const patched = dbMod.updateSession(sess.id, { orcaTaxRate: 7.5 });
    assert.equal(patched?.orcaTaxRate, 7.5);

    // Archive session => freezes 500 ISK price
    const archived = dbMod.updateSession(sess.id, { status: 'archived' });
    assert.equal(archived?.status, 'archived');
    assert.equal(archived?.hasFrozenPrices, true);

    // Paid status can still be toggled even while session is archived
    const archivedPaidUpdate = dbMod.updateSession(sess.id, {
      orcaTaxPaidPilots: ['Miner One', 'Miner Two'],
    });
    assert.deepEqual(archivedPaidUpdate?.orcaTaxPaidPilots, ['Miner One', 'Miner Two']);

    // Market price changes to 999 ISK
    dbMod.saveOrderSnapshot(10000002, 34, t2, [
      {
        isBuy: true,
        price: 999,
        volumeRemain: 10_000,
        locationId: 60003760,
        systemId: 30000142,
        securityStatus: 0.9,
        isPlayerStructure: false,
      },
    ]);

    // Unlock session => must STILL serve frozen 500 ISK price!
    const unlocked = dbMod.updateSession(sess.id, { status: 'active' });
    assert.equal(unlocked?.status, 'active');
    assert.equal(unlocked?.hasFrozenPrices, true);
    const detailWhileFrozen = dbMod.getSessionDetail(sess.id);
    assert.equal(detailWhileFrozen?.prices['Tritanium']?.unitPrice, 500);

    // Re-archiving without requesting live prices must keep the original 500 ISK frozen price
    dbMod.updateSession(sess.id, { status: 'archived' });
    assert.equal(dbMod.getSessionDetail(sess.id)?.prices['Tritanium']?.unitPrice, 500);

    // Unlock again and explicitly clear frozen prices (simulating button request)
    dbMod.updateSession(sess.id, { status: 'active' });
    dbMod.clearSessionFrozenPrices(sess.id);
    const detailAfterRefresh = dbMod.getSessionDetail(sess.id);
    assert.equal(detailAfterRefresh?.session.hasFrozenPrices, false);
    assert.equal(detailAfterRefresh?.prices['Tritanium']?.unitPrice, 999);
  });

  it('seeds full CCP SDE marketplace structure (groups, items, regions, solar systems, NPC stations) idempotently', () => {
    const first = dbMod.seedMarketCatalogFromSde();
    assert.equal(first.seeded, true);
    assert.ok((first.buildNumber ?? 0) > 0);
    assert.ok(first.groups > 2000, `Expected >2000 market groups, got ${first.groups}`);
    assert.ok(first.types > 15000, `Expected >15000 market items, got ${first.types}`);
    assert.ok(first.systems > 8000, `Expected >8000 solar systems, got ${first.systems}`);
    assert.ok(first.stations > 5000, `Expected >5000 NPC stations, got ${first.stations}`);

    // Verify real SDE items, volumes, NPC station names, and hub metadata are intact
    const tritanium = dbMod.searchMarketItems({
      query: 'Tritanium',
      regionId: 10000002,
      excludeFlags: NO_EXCLUDE,
      limit: 10,
    });
    assert.ok(tritanium.some((it) => it.typeId === 34 && it.name === 'Tritanium'));

    const rifter = dbMod.getMarketItemById(587, 10000002, NO_EXCLUDE);
    assert.equal(rifter?.name, 'Rifter');
    assert.equal(rifter?.packagedVolume, 2500);
    assert.ok((rifter?.volume ?? 0) > 20000);

    const stations = dbMod.getCachedStationNames([60003760]);
    assert.equal(stations.get(60003760), 'Jita IV - Moon 4 - Caldari Navy Assembly Plant');

    const jitaRegion = dbMod.getRegions().find((r) => r.regionId === 10000002);
    assert.equal(jitaRegion?.hubName, 'Jita');
    assert.equal(jitaRegion?.isHub, true);

    // Second call skips seeding because the current SDE build is already present
    const second = dbMod.seedMarketCatalogFromSde();
    assert.equal(second.seeded, false);
    assert.equal(second.buildNumber, first.buildNumber);
  });
});
