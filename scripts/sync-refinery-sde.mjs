#!/usr/bin/env node
/**
 * Syncs the EVE Online Refinery Calculator catalog directly from CCP's official
 * Tranquility Static Data Export (JSONL SDE):
 *   https://developers.eveonline.com/static-data/eve-online-static-data-latest-jsonl.zip
 *
 * Usage:
 *   node scripts/sync-refinery-sde.mjs                 # downloads latest CCP SDE automatically
 *   node scripts/sync-refinery-sde.mjs --dir /path/sde # reads pre-extracted JSONL files
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const REFINERY_OUTPUT_FILE = path.join(ROOT_DIR, 'shared', 'refinerySdeCatalog.ts');
const MARKET_SEED_OUTPUT_FILE = path.join(ROOT_DIR, 'server', 'sde-data', 'market-sde-seed.json.gz');
const STARGATE_GRAPH_OUTPUT_FILE = path.join(ROOT_DIR, 'server', 'sde-data', 'stargate-graph.json.gz');
const INDUSTRY_SDE_OUTPUT_FILE = path.join(ROOT_DIR, 'server', 'sde-data', 'industry-sde.json.gz');

const CCP_SDE_URL =
  'https://developers.eveonline.com/static-data/eve-online-static-data-latest-jsonl.zip';

const REQUIRED_FILES = [
  '_sde.jsonl',
  'groups.jsonl',
  'types.jsonl',
  'typeMaterials.jsonl',
  'typeDogma.jsonl',
  'compressibleTypes.jsonl',
  'marketGroups.jsonl',
  'mapRegions.jsonl',
  'mapSolarSystems.jsonl',
  'mapStargates.jsonl',
  'npcStations.jsonl',
  'stationOperations.jsonl',
  'npcCorporations.jsonl',
  'blueprints.jsonl',
  'planetSchematics.jsonl',
];

/** Exact CCP Reprocessing Skill Type ID -> RefinerySkillGroup */
const SKILL_TYPE_TO_GROUP = {
  60377: 'simple',
  60378: 'coherent',
  60379: 'variegated',
  60380: 'complex',
  60381: 'abyssal',
  12189: 'mercoxit',
  18025: 'ice',
  46152: 'moon_r4',
  46153: 'moon_r8',
  46154: 'moon_r16',
  46155: 'moon_r32',
  46156: 'moon_r64',
};

const STANDARD_ASTEROID_GROUP_IDS = new Set([
  450, // Arkonor
  451, // Bistot
  452, // Crokite
  453, // Dark Ochre
  454, // Hedbergite
  455, // Hemorphite
  456, // Jaspet
  457, // Kernite
  458, // Plagioclase
  459, // Pyroxeres
  460, // Scordite
  461, // Spodumain
  462, // Veldspar
  467, // Gneiss
  468, // Mercoxit
  469, // Omber
]);

const EQUINOX_GROUP_IDS = new Set([
  4755, // Kylixium
  4756, // Nocxite
  4757, // Ueganite
  4758, // Hezorime
  4759, // Griemeer
]);

const MOON_GROUP_IDS = new Set([
  1884, // Ubiquitous Moon Asteroids (R4)
  1920, // Common Moon Asteroids (R8)
  1921, // Uncommon Moon Asteroids (R16)
  1922, // Rare Moon Asteroids (R32)
  1923, // Exceptional Moon Asteroids (R64)
]);

const ICE_GROUP_ID = 465;

const MOON_BONUS_15_PREFIXES = ['Brimful ', 'Copious ', 'Lavish ', 'Replete ', 'Bountiful '];
const MOON_BONUS_100_PREFIXES = ['Glistening ', 'Twinkling ', 'Shimmering ', 'Glowing ', 'Shining '];

function parseArgs(argv) {
  let sdeDir = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir' && argv[i + 1]) {
      sdeDir = path.resolve(argv[i + 1]);
      i++;
    }
  }
  return { sdeDir };
}

function readJsonl(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const rows = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    rows.push(JSON.parse(trimmed));
  }
  return rows;
}

function ensureSdeDirectory(explicitDir) {
  if (explicitDir) {
    for (const file of REQUIRED_FILES) {
      const full = path.join(explicitDir, file);
      if (!fs.existsSync(full)) {
        throw new Error(`Missing required SDE file: ${full}`);
      }
    }
    return { dir: explicitDir, cleanup: () => {} };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cryo-ops-sde-'));
  const zipPath = path.join(tmpDir, 'sde-jsonl.zip');
  console.log(`Downloading official CCP EVE SDE from ${CCP_SDE_URL} ...`);
  execFileSync('curl', ['-fsSL', '-o', zipPath, CCP_SDE_URL], { stdio: 'inherit' });
  execFileSync('unzip', ['-o', '-q', zipPath, ...REQUIRED_FILES, '-d', tmpDir], { stdio: 'inherit' });
  return {
    dir: tmpDir,
    cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
  };
}

function resolveCategory(groupId) {
  if (groupId === ICE_GROUP_ID) return 'ice';
  if (MOON_GROUP_IDS.has(groupId)) return 'moon';
  if (STANDARD_ASTEROID_GROUP_IDS.has(groupId)) return 'asteroid';
  if (EQUINOX_GROUP_IDS.has(groupId)) return 'equinox';
  return 'a0_abyssal';
}

function resolveMaterialCategory(materialGroupId) {
  if (materialGroupId === 423) return 'ice';
  if (materialGroupId === 427) return 'moon';
  return 'mineral';
}

function resolveBaseName(name, groupName, groupId) {
  const uncomp = name.replace(/^Compressed\s+/i, '');
  if (MOON_GROUP_IDS.has(groupId)) {
    for (const prefix of [...MOON_BONUS_15_PREFIXES, ...MOON_BONUS_100_PREFIXES]) {
      if (uncomp.startsWith(prefix)) return uncomp.slice(prefix.length);
    }
    return uncomp;
  }
  if (groupId === ICE_GROUP_ID) {
    return uncomp.replace(/\s+IV-Grade$/i, '');
  }
  return groupName;
}

function resolveBonusPct(name, groupId) {
  const uncomp = name.replace(/^Compressed\s+/i, '');
  if (/\b0-Grade$/i.test(uncomp)) return -50;
  if (/\bII-Grade$/i.test(uncomp)) return 5;
  if (/\bIII-Grade$/i.test(uncomp)) return 10;
  if (/\bIV-Grade$/i.test(uncomp)) return 15;
  if (MOON_GROUP_IDS.has(groupId)) {
    if (MOON_BONUS_100_PREFIXES.some((p) => uncomp.startsWith(p))) return 100;
    if (MOON_BONUS_15_PREFIXES.some((p) => uncomp.startsWith(p))) return 15;
  }
  return 0;
}

function toMaterialId(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

const CATEGORY_ORDER = {
  asteroid: 0,
  equinox: 1,
  a0_abyssal: 2,
  moon: 3,
  ice: 4,
};

const MATERIAL_CATEGORY_ORDER = {
  mineral: 0,
  ice: 1,
  moon: 2,
};

function main() {
  const { sdeDir } = parseArgs(process.argv.slice(2));
  const { dir, cleanup } = ensureSdeDirectory(sdeDir);

  try {
    const sdeMetaRow = readJsonl(path.join(dir, '_sde.jsonl'))[0] ?? {};
    const buildNumber = Number(sdeMetaRow.buildNumber ?? 0);
    const releaseDate = String(sdeMetaRow.releaseDate ?? '');

    const groups = new Map(readJsonl(path.join(dir, 'groups.jsonl')).map((g) => [g._key, g]));
    const types = new Map(readJsonl(path.join(dir, 'types.jsonl')).map((t) => [t._key, t]));
    const typeMaterials = new Map(
      readJsonl(path.join(dir, 'typeMaterials.jsonl')).map((m) => [m._key, m.materials ?? []]),
    );
    const typeDogma = new Map(
      readJsonl(path.join(dir, 'typeDogma.jsonl')).map((d) => [d._key, d.dogmaAttributes ?? []]),
    );
    const compressibleRows = readJsonl(path.join(dir, 'compressibleTypes.jsonl'));
    const rawToCompressed = new Map();
    const compressedToRaw = new Map();
    for (const row of compressibleRows) {
      rawToCompressed.set(row._key, row.compressedTypeID);
      compressedToRaw.set(row.compressedTypeID, row._key);
    }

    // Filter to all published, market-tradeable Category 25 (Asteroid/Ore/Moon/Ice) items
    // excluding legacy pre-2022 "Batch Compressed ..." items.
    const candidateTypes = [];
    for (const t of types.values()) {
      const group = groups.get(t.groupID);
      if (!group || group.categoryID !== 25) continue;
      if (!t.published || !t.marketGroupID) continue;
      const mats = typeMaterials.get(t._key);
      if (!mats || mats.length === 0) continue;
      const name = String(t.name?.en ?? '').trim();
      if (!name || /^Batch Compressed\b/i.test(name)) continue;
      candidateTypes.push({ type: t, group, mats, name });
    }

    const materialIdSet = new Set();
    const catalogItems = [];
    const includedTypeIds = new Set(candidateTypes.map((c) => c.type._key));

    for (const { type: t, group, mats, name } of candidateTypes) {
      const attrs = typeDogma.get(t._key) ?? [];
      const skillAttr = attrs.find((a) => a.attributeID === 790);
      const skillTypeId = skillAttr ? Math.round(Number(skillAttr.value)) : null;
      const skillGroup = (skillTypeId != null ? SKILL_TYPE_TO_GROUP[skillTypeId] : null) ?? 'simple';

      const yieldsPerBatch = {};
      for (const m of mats) {
        const matType = types.get(m.materialTypeID);
        if (!matType?.name?.en) {
          throw new Error(`Unknown materialTypeID ${m.materialTypeID} for ${name} (${t._key})`);
        }
        const matName = String(matType.name.en).trim();
        yieldsPerBatch[matName] = Number(m.quantity);
        materialIdSet.add(m.materialTypeID);
      }

      const isCompressed = compressedToRaw.has(t._key) || /^Compressed\s+/i.test(name);
      const category = resolveCategory(t.groupID);
      const groupName = String(group.name?.en ?? '').trim();
      const baseName = resolveBaseName(name, groupName, t.groupID);
      const bonusPct = resolveBonusPct(name, t.groupID);

      catalogItems.push({
        name,
        baseName,
        typeId: Number(t._key),
        category,
        skillGroup,
        isCompressed,
        bonusPct,
        batchSize: Number(t.portionSize ?? 100),
        unitVolume: Number(t.volume ?? 0),
        yieldsPerBatch,
      });
    }

    // Deterministic, user-friendly ordering: category -> baseName -> bonusPct -> uncompressed before compressed -> name
    catalogItems.sort((a, b) => {
      if (CATEGORY_ORDER[a.category] !== CATEGORY_ORDER[b.category]) {
        return CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
      }
      if (a.baseName !== b.baseName) return a.baseName.localeCompare(b.baseName);
      if (a.bonusPct !== b.bonusPct) return a.bonusPct - b.bonusPct;
      if (a.isCompressed !== b.isCompressed) return a.isCompressed ? 1 : -1;
      return a.name.localeCompare(b.name);
    });

    // Build exact SDE output material definitions
    const materials = [];
    for (const matTypeId of materialIdSet) {
      const matType = types.get(matTypeId);
      const name = String(matType.name.en).trim();
      materials.push({
        id: toMaterialId(name),
        name,
        typeId: Number(matTypeId),
        volume: Number(matType.volume ?? 0.01),
        category: resolveMaterialCategory(matType.groupID),
      });
    }
    materials.sort((a, b) => {
      if (MATERIAL_CATEGORY_ORDER[a.category] !== MATERIAL_CATEGORY_ORDER[b.category]) {
        return MATERIAL_CATEGORY_ORDER[a.category] - MATERIAL_CATEGORY_ORDER[b.category];
      }
      return a.typeId - b.typeId;
    });

    // Exact bidirectional compressed <-> uncompressed typeId pairing from compressibleTypes.jsonl
    const compressedPairByTypeId = {};
    for (const [rawId, compId] of rawToCompressed.entries()) {
      if (includedTypeIds.has(rawId) && includedTypeIds.has(compId)) {
        compressedPairByTypeId[rawId] = compId;
        compressedPairByTypeId[compId] = rawId;
      }
    }

    const header = `/* eslint-disable */
/**
 * AUTO-GENERATED FROM OFFICIAL CCP EVE ONLINE SDE (JSONL).
 * DO NOT EDIT BY HAND — run \`npm run sync:sde\` to update for new EVE patches.
 *
 * Source: ${CCP_SDE_URL}
 * SDE Build: ${buildNumber}
 * Release Date: ${releaseDate}
 * Included Items: ${catalogItems.length} reprocessable Asteroid / Moon / Ice types (raw & compressed)
 * Output Materials: ${materials.length} SDE materials
 */

import type { RefineryCatalogItem, RefineryMaterialDef } from './refineryData.ts';

export const REFINERY_SDE_META = ${JSON.stringify(
      {
        buildNumber,
        releaseDate,
        itemCount: catalogItems.length,
        materialCount: materials.length,
      },
      null,
      2,
    )} as const;

export const REFINERY_SDE_MATERIALS: readonly RefineryMaterialDef[] = ${JSON.stringify(materials, null, 2)};

export const REFINERY_COMPRESSED_PAIR_BY_TYPE_ID: Readonly<Record<number, number>> = ${JSON.stringify(
      compressedPairByTypeId,
      null,
      2,
    )};

export const REFINERY_SDE_ITEMS: readonly RefineryCatalogItem[] = ${JSON.stringify(catalogItems, null, 2)};
`;

    fs.writeFileSync(REFINERY_OUTPUT_FILE, header, 'utf8');
    console.log(
      `Wrote ${REFINERY_OUTPUT_FILE} (SDE build ${buildNumber}, ${catalogItems.length} ores/ice, ${materials.length} materials).`,
    );

    // 2. Build compressed Marketplace SDE seed (market_groups, item_types + volumes, solar_systems, regions, NPC stations)
    const rawMarketGroups = readJsonl(path.join(dir, 'marketGroups.jsonl'));
    const marketGroups = rawMarketGroups
      .filter((g) => g.name?.en)
      .map((g) => [
        Number(g._key),
        g.parentGroupID != null ? Number(g.parentGroupID) : null,
        String(g.name.en).trim(),
        String(g.description?.en ?? '').trim(),
        g.hasTypes ? 1 : 0,
      ])
      .sort((a, b) => a[0] - b[0]);

    const marketGroupIdSet = new Set(marketGroups.map((g) => g[0]));
    const marketTypes = [];
    for (const t of types.values()) {
      if (!t.published || t.marketGroupID == null) continue;
      if (!marketGroupIdSet.has(Number(t.marketGroupID))) continue;
      const name = String(t.name?.en ?? '').trim();
      if (!name) continue;
      const vol = Number.isFinite(Number(t.volume)) ? Number(t.volume) : 0;
      const pkgVol =
        t.packagedVolume != null && Number.isFinite(Number(t.packagedVolume))
          ? Number(t.packagedVolume)
          : null;
      marketTypes.push([Number(t._key), name, Number(t.marketGroupID), vol, pkgVol]);
    }
    marketTypes.sort((a, b) => a[0] - b[0]);

    const rawRegions = readJsonl(path.join(dir, 'mapRegions.jsonl'));
    const regions = rawRegions
      .filter((r) => Number(r._key) >= 10000000 && Number(r._key) < 11000000 && r.name?.en)
      .map((r) => [Number(r._key), String(r.name.en).trim()])
      .sort((a, b) => a[0] - b[0]);

    const rawSystems = readJsonl(path.join(dir, 'mapSolarSystems.jsonl'));
    const systemMap = new Map(rawSystems.map((s) => [Number(s._key), s]));
    const systems = rawSystems
      .map((s) => [Number(s._key), Math.round(Number(s.securityStatus ?? 0) * 10000) / 10000])
      .sort((a, b) => a[0] - b[0]);

    // Build all ~5,200 NPC station names + reprocessing efficiency directly from SDE
    const rawStations = readJsonl(path.join(dir, 'npcStations.jsonl'));
    const stationOps = new Map(
      readJsonl(path.join(dir, 'stationOperations.jsonl')).map((o) => [Number(o._key), o]),
    );
    const npcCorps = new Map(
      readJsonl(path.join(dir, 'npcCorporations.jsonl')).map((c) => [Number(c._key), c]),
    );
    const ROMAN = [
      '', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
      'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
      'XXI', 'XXII', 'XXIII', 'XXIV', 'XXV',
    ];
    const stations = [];
    for (const st of rawStations) {
      const sysName = String(systemMap.get(Number(st.solarSystemID))?.name?.en ?? '').trim();
      const corpName = String(npcCorps.get(Number(st.ownerID))?.name?.en ?? '').trim();
      const opName = String(stationOps.get(Number(st.operationID))?.operationName?.en ?? '').trim();
      if (!sysName || !corpName) continue;
      const cel = st.celestialIndex ? ` ${ROMAN[Number(st.celestialIndex)] ?? st.celestialIndex}` : '';
      const moon = st.orbitIndex ? ` - Moon ${st.orbitIndex}` : '';
      const opPart = st.useOperationName && opName ? ` ${opName}` : '';
      const fullName = `${sysName}${cel}${moon} - ${corpName}${opPart}`.trim();
      const repro = Number.isFinite(Number(st.reprocessingEfficiency))
        ? Math.round(Number(st.reprocessingEfficiency) * 10000) / 10000
        : 0.5;
      stations.push([Number(st._key), fullName, repro]);
    }
    stations.sort((a, b) => a[0] - b[0]);

    const marketSeedPayload = {
      buildNumber,
      releaseDate,
      groups: marketGroups,
      types: marketTypes,
      regions,
      systems,
      stations,
    };

    fs.mkdirSync(path.dirname(MARKET_SEED_OUTPUT_FILE), { recursive: true });
    const gzBuffer = zlib.gzipSync(Buffer.from(JSON.stringify(marketSeedPayload), 'utf8'), { level: 9 });
    fs.writeFileSync(MARKET_SEED_OUTPUT_FILE, gzBuffer);
    console.log(
      `Wrote ${MARKET_SEED_OUTPUT_FILE} (${(gzBuffer.length / 1024).toFixed(1)} KB gz | ${marketGroups.length} groups, ${marketTypes.length} items, ${regions.length} regions, ${systems.length} systems, ${stations.length} NPC stations).`,
    );

    // 3. Build offline Stargate Graph for instant <1ms jump/route calculation
    const rawGates = readJsonl(path.join(dir, 'mapStargates.jsonl'));
    const adj = {};
    const gateSecurity = {};
    for (const g of rawGates) {
      const from = Number(g.solarSystemID);
      const to = Number(g.destination?.solarSystemID);
      if (!from || !to) continue;
      if (!adj[from]) adj[from] = [];
      if (!adj[from].includes(to)) adj[from].push(to);
      if (gateSecurity[from] === undefined) {
        gateSecurity[from] = Math.round(Number(systemMap.get(from)?.securityStatus ?? 0) * 10000) / 10000;
      }
      if (gateSecurity[to] === undefined) {
        gateSecurity[to] = Math.round(Number(systemMap.get(to)?.securityStatus ?? 0) * 10000) / 10000;
      }
    }
    const stargatePayload = {
      buildNumber,
      releaseDate,
      security: gateSecurity,
      adj,
    };
    const gateGz = zlib.gzipSync(Buffer.from(JSON.stringify(stargatePayload), 'utf8'), { level: 9 });
    fs.writeFileSync(STARGATE_GRAPH_OUTPUT_FILE, gateGz);
    console.log(
      `Wrote ${STARGATE_GRAPH_OUTPUT_FILE} (${(gateGz.length / 1024).toFixed(1)} KB gz | ${Object.keys(adj).length} systems, ${rawGates.length} stargates).`,
    );

    // 4. Build Industry (Manufacturing & Reactions) + Planetary Industry (PI) SDE catalog
    const rawBlueprints = readJsonl(path.join(dir, 'blueprints.jsonl'));
    const referencedTypeIds = new Set();
    const blueprints = [];
    for (const bp of rawBlueprints) {
      const bpType = types.get(Number(bp._key));
      if (!bpType?.published || !bpType.name?.en) continue;
      for (const act of ['manufacturing', 'reaction']) {
        const activityData = bp.activities?.[act];
        if (!activityData?.products?.length || !activityData?.materials?.length) continue;
        const prod = activityData.products[0];
        const prodType = types.get(Number(prod.typeID));
        if (!prodType?.published || !prodType.name?.en) continue;
        const prodGroup = groups.get(Number(prodType.groupID));
        const prodGroupName = String(prodGroup?.name?.en ?? '').trim();
        const matList = activityData.materials
          .map((m) => [Number(m.typeID), Number(m.quantity)])
          .filter(([tid, qty]) => tid > 0 && qty > 0 && types.has(tid));
        if (matList.length === 0) continue;

        referencedTypeIds.add(Number(prod.typeID));
        for (const [tid] of matList) referencedTypeIds.add(tid);

        blueprints.push([
          Number(bp._key),
          String(bpType.name.en).trim(),
          act === 'reaction' ? 1 : 0,
          Number(prod.typeID),
          String(prodType.name.en).trim(),
          Number(prod.quantity ?? 1),
          Number(activityData.time ?? 0),
          prodGroupName,
          matList,
        ]);
      }
    }
    blueprints.sort((a, b) => a[4].localeCompare(b[4]));

    const PI_GROUP_TO_TIER = {
      1042: 1, // Basic Commodities - Tier 1 (P1)
      1034: 2, // Refined Commodities - Tier 2 (P2)
      1040: 3, // Specialized Commodities - Tier 3 (P3)
      1041: 4, // Advanced Commodities - Tier 4 (P4)
    };
    const rawPi = readJsonl(path.join(dir, 'planetSchematics.jsonl'));
    const piSchematics = [];
    for (const sch of rawPi) {
      const schTypes = Array.isArray(sch.types) ? sch.types : [];
      const outputEntry = schTypes.find((entry) => !entry.isInput);
      const inputEntries = schTypes.filter((entry) => entry.isInput);
      if (!outputEntry || inputEntries.length === 0) continue;
      const outType = types.get(Number(outputEntry._key));
      if (!outType?.name?.en) continue;
      const tier = PI_GROUP_TO_TIER[Number(outType.groupID)] ?? 1;
      referencedTypeIds.add(Number(outputEntry._key));
      const inputs = inputEntries.map((inp) => {
        referencedTypeIds.add(Number(inp._key));
        return [Number(inp._key), Number(inp.quantity)];
      });
      piSchematics.push([
        Number(sch._key),
        String(sch.name?.en ?? outType.name.en).trim(),
        tier,
        Number(sch.cycleTime ?? 3600),
        [Number(outputEntry._key), Number(outputEntry.quantity)],
        inputs,
      ]);
    }
    piSchematics.sort((a, b) => (a[2] !== b[2] ? a[2] - b[2] : a[1].localeCompare(b[1])));

    // Compact type metadata for every product & material referenced in blueprints / PI
    const typeMeta = {};
    for (const tid of referencedTypeIds) {
      const t = types.get(tid);
      if (!t?.name?.en) continue;
      const vol = Number.isFinite(Number(t.volume)) ? Number(t.volume) : 0;
      const pkg =
        t.packagedVolume != null && Number.isFinite(Number(t.packagedVolume))
          ? Number(t.packagedVolume)
          : null;
      const tier = PI_GROUP_TO_TIER[Number(t.groupID)] ?? (Number(t.groupID) === 1035 ? 0 : null);
      typeMeta[tid] = [String(t.name.en).trim(), pkg ?? vol, tier];
    }

    const industryPayload = {
      buildNumber,
      releaseDate,
      blueprints,
      pi: piSchematics,
      typeMeta,
    };
    const indGz = zlib.gzipSync(Buffer.from(JSON.stringify(industryPayload), 'utf8'), { level: 9 });
    fs.writeFileSync(INDUSTRY_SDE_OUTPUT_FILE, indGz);
    console.log(
      `Wrote ${INDUSTRY_SDE_OUTPUT_FILE} (${(indGz.length / 1024).toFixed(1)} KB gz | ${blueprints.length} blueprints/reactions, ${piSchematics.length} PI schematics, ${Object.keys(typeMeta).length} type metas).`,
    );
  } finally {
    cleanup();
  }
}

main();
