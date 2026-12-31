import fs from 'node:fs';
import zlib from 'node:zlib';
import type {
  ExcludeFlags,
  IndustryActivity,
  IndustryBlueprintEvaluation,
  IndustryBlueprintSummary,
  IndustryMaterialLine,
  MarketItem,
  PiSchematicEvaluation,
  PiSchematicMaterialLine,
} from '../shared/types.ts';
import { getMarketPricesByTypeIds } from './db.ts';
import { resolveSdeDataFile } from './sdePaths.ts';

export type IndustryPriceMetric = 'sellMin' | 'buyMax' | 'avg30d';

type RawBlueprintTuple = [
  blueprintTypeId: number,
  blueprintName: string,
  activityCode: 0 | 1,
  productTypeId: number,
  productName: string,
  productQty: number,
  baseTimeSec: number,
  groupName: string,
  materials: Array<[typeId: number, qty: number]>,
];

type RawPiTuple = [
  schematicId: number,
  name: string,
  tier: number,
  cycleTimeSec: number,
  output: [typeId: number, qty: number],
  inputs: Array<[typeId: number, qty: number]>,
];

interface RawIndustrySdePayload {
  buildNumber: number;
  releaseDate: string;
  blueprints: RawBlueprintTuple[];
  pi: RawPiTuple[];
  typeMeta: Record<string, [name: string, volumeM3: number, piTier: number | null]>;
}

interface IndexedBlueprint {
  summary: IndustryBlueprintSummary;
  materials: Array<{ typeId: number; qty: number }>;
  searchLower: string;
}

interface IndexedPiSchematic {
  schematicId: number;
  name: string;
  tier: number;
  cycleTimeSec: number;
  outputTypeId: number;
  outputQty: number;
  inputs: Array<{ typeId: number; qty: number }>;
}

interface IndustryDataset {
  buildNumber: number;
  releaseDate: string;
  blueprints: IndexedBlueprint[];
  blueprintByKey: Map<string, IndexedBlueprint>;
  blueprintById: Map<number, IndexedBlueprint>;
  piSchematics: IndexedPiSchematic[];
  typeMeta: Map<number, { name: string; volumeM3: number; piTier: number | null }>;
}

/** Official EVE Online POCO customs base values per unit by Planetary Industry tier. */
const PI_POCO_BASE_VALUE: Record<number, number> = {
  0: 5,
  1: 400,
  2: 7_200,
  3: 60_000,
  4: 1_200_000,
};

let cachedDataset: IndustryDataset | null = null;
let loadAttempted = false;

function loadIndustryDataset(): IndustryDataset | null {
  if (loadAttempted) return cachedDataset;
  loadAttempted = true;

  const filePath = resolveSdeDataFile('industry-sde.json.gz');
  if (!filePath) return null;

  try {
    const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(filePath)).toString('utf8')) as RawIndustrySdePayload;

    const typeMeta = new Map<number, { name: string; volumeM3: number; piTier: number | null }>();
    for (const [k, v] of Object.entries(raw.typeMeta ?? {})) {
      const id = Number(k);
      if (!Number.isInteger(id) || id <= 0) continue;
      typeMeta.set(id, {
        name: v[0],
        volumeM3: typeof v[1] === 'number' && Number.isFinite(v[1]) ? v[1] : 0,
        piTier: typeof v[2] === 'number' ? v[2] : null,
      });
    }

    const blueprints: IndexedBlueprint[] = [];
    const blueprintByKey = new Map<string, IndexedBlueprint>();
    const blueprintById = new Map<number, IndexedBlueprint>();

    for (const bp of raw.blueprints ?? []) {
      const activity: IndustryActivity = bp[2] === 1 ? 'reaction' : 'manufacturing';
      const materials = (bp[8] ?? []).map(([typeId, qty]) => ({ typeId, qty }));
      const summary: IndustryBlueprintSummary = {
        blueprintTypeId: bp[0],
        blueprintName: bp[1],
        activity,
        productTypeId: bp[3],
        productName: bp[4],
        productQty: bp[5],
        baseTimeSec: bp[6],
        groupName: bp[7] || '',
        materialCount: materials.length,
      };
      const entry: IndexedBlueprint = {
        summary,
        materials,
        searchLower: `${summary.productName} ${summary.blueprintName} ${summary.groupName}`.toLowerCase(),
      };
      blueprints.push(entry);
      blueprintByKey.set(`${summary.blueprintTypeId}:${activity}`, entry);
      if (!blueprintById.has(summary.blueprintTypeId)) {
        blueprintById.set(summary.blueprintTypeId, entry);
      }
    }

    blueprints.sort((a, b) => a.summary.productName.localeCompare(b.summary.productName, 'en'));

    const piSchematics: IndexedPiSchematic[] = (raw.pi ?? [])
      .map((s) => ({
        schematicId: s[0],
        name: s[1],
        tier: s[2],
        cycleTimeSec: s[3],
        outputTypeId: s[4][0],
        outputQty: s[4][1],
        inputs: (s[5] ?? []).map(([typeId, qty]) => ({ typeId, qty })),
      }))
      .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : a.name.localeCompare(b.name, 'en')));

    cachedDataset = {
      buildNumber: raw.buildNumber,
      releaseDate: raw.releaseDate,
      blueprints,
      blueprintByKey,
      blueprintById,
      piSchematics,
      typeMeta,
    };
    return cachedDataset;
  } catch (err) {
    console.warn('[CryoOps] Konnte industry-sde.json.gz nicht laden:', err);
    return null;
  }
}

export function getIndustrySdeStats(): {
  loaded: boolean;
  buildNumber: number | null;
  releaseDate: string | null;
  blueprintCount: number;
  piSchematicCount: number;
} {
  const ds = loadIndustryDataset();
  if (!ds) {
    return {
      loaded: false,
      buildNumber: null,
      releaseDate: null,
      blueprintCount: 0,
      piSchematicCount: 0,
    };
  }
  return {
    loaded: true,
    buildNumber: ds.buildNumber,
    releaseDate: ds.releaseDate,
    blueprintCount: ds.blueprints.length,
    piSchematicCount: ds.piSchematics.length,
  };
}

export function searchIndustryBlueprints(params: {
  query?: string;
  activity?: 'all' | IndustryActivity;
  limit?: number;
}): IndustryBlueprintSummary[] {
  const ds = loadIndustryDataset();
  if (!ds) return [];

  const activity = params.activity ?? 'all';
  const limit = Math.max(1, Math.min(200, Math.round(params.limit ?? 50)));
  const q = (params.query ?? '').trim().toLowerCase();

  if (!q) {
    const out: IndustryBlueprintSummary[] = [];
    for (const bp of ds.blueprints) {
      if (activity !== 'all' && bp.summary.activity !== activity) continue;
      out.push(bp.summary);
      if (out.length >= limit) break;
    }
    return out;
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ score: number; summary: IndustryBlueprintSummary }> = [];

  for (const bp of ds.blueprints) {
    if (activity !== 'all' && bp.summary.activity !== activity) continue;
    let matched = true;
    for (const term of terms) {
      if (!bp.searchLower.includes(term)) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    const prodLower = bp.summary.productName.toLowerCase();
    let score = 3;
    if (prodLower === q) score = 0;
    else if (prodLower.startsWith(q)) score = 1;
    else if (prodLower.includes(q)) score = 2;

    scored.push({ score, summary: bp.summary });
  }

  scored.sort((a, b) =>
    a.score !== b.score
      ? a.score - b.score
      : a.summary.productName.localeCompare(b.summary.productName, 'en'),
  );
  return scored.slice(0, limit).map((s) => s.summary);
}

function pickMarketMetricPrice(item: MarketItem | undefined, metric: IndustryPriceMetric): number | null {
  if (!item) return null;
  const order: Array<number | null | undefined> =
    metric === 'buyMax'
      ? [item.buyMax, item.avg30d, item.latestAvg, item.sellMin]
      : metric === 'avg30d'
        ? [item.avg30d, item.latestAvg, item.sellMin, item.buyMax]
        : [item.sellMin, item.avg30d, item.latestAvg, item.buyMax];
  for (const val of order) {
    if (val != null && Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function evaluateIndustryBlueprint(params: {
  blueprintTypeId: number;
  activity?: IndustryActivity;
  regionId: number;
  excludeFlags: ExcludeFlags;
  runs?: number;
  meLevel?: number;
  teLevel?: number;
  facilityMaterialBonusPct?: number;
  facilityTimeBonusPct?: number;
  systemCostIndexPct?: number;
  facilityTaxPct?: number;
  salesTaxPct?: number;
  inputPriceMetric?: IndustryPriceMetric;
  outputPriceMetric?: IndustryPriceMetric;
  priceOverrides?: Record<number, number>;
}): IndustryBlueprintEvaluation | null {
  const ds = loadIndustryDataset();
  if (!ds) return null;

  const entry =
    (params.activity
      ? ds.blueprintByKey.get(`${params.blueprintTypeId}:${params.activity}`)
      : undefined) ?? ds.blueprintById.get(params.blueprintTypeId);
  if (!entry) return null;

  const isReaction = entry.summary.activity === 'reaction';
  const runs = Math.max(1, Math.min(100_000, Math.round(params.runs ?? 1)));
  const meLevel = isReaction ? 0 : Math.round(clamp(params.meLevel ?? 10, 0, 10));
  const teLevel = isReaction ? 0 : Math.round(clamp(params.teLevel ?? 20, 0, 20));
  const facilityMaterialBonusPct = clamp(params.facilityMaterialBonusPct ?? 0, 0, 60);
  const facilityTimeBonusPct = clamp(params.facilityTimeBonusPct ?? 0, 0, 80);
  const systemCostIndexPct = clamp(params.systemCostIndexPct ?? 3.0, 0, 50);
  const facilityTaxPct = clamp(params.facilityTaxPct ?? 0.25, 0, 50);
  const salesTaxPct = clamp(params.salesTaxPct ?? 3.6, 0, 30);
  const inputPriceMetric: IndustryPriceMetric = params.inputPriceMetric ?? 'sellMin';
  const outputPriceMetric: IndustryPriceMetric = params.outputPriceMetric ?? 'sellMin';
  const overrides = params.priceOverrides ?? {};

  const allTypeIds = [entry.summary.productTypeId, ...entry.materials.map((m) => m.typeId)];
  const marketMap = getMarketPricesByTypeIds({
    typeIds: allTypeIds,
    regionId: params.regionId,
    excludeFlags: params.excludeFlags,
  });

  const missingSet = new Set<number>();

  const getOverride = (typeId: number): number | null => {
    const ov = overrides[typeId];
    return typeof ov === 'number' && Number.isFinite(ov) && ov >= 0 ? ov : null;
  };

  let totalMaterialCost = 0;
  let allMaterialsPriced = true;
  let estimatedItemValue = 0;

  const materials: IndustryMaterialLine[] = entry.materials.map((m) => {
    // Official EVE Online ME & structure bonus formula:
    // max(runs, ceil(runs * baseQty * (1 - ME/100) * (1 - facilityBonus/100)))
    const adjustedQty = Math.max(
      runs,
      Math.ceil(
        runs * m.qty * (1 - meLevel / 100) * (1 - facilityMaterialBonusPct / 100),
      ),
    );
    const meta = ds.typeMeta.get(m.typeId);
    const mkt = marketMap.get(m.typeId);
    const unitVolumeM3 = mkt?.packagedVolume ?? mkt?.volume ?? meta?.volumeM3 ?? 0;
    const overridePrice = getOverride(m.typeId);
    const unitPrice = overridePrice ?? pickMarketMetricPrice(mkt, inputPriceMetric);
    const totalCost = unitPrice != null ? unitPrice * adjustedQty : null;

    if (totalCost != null) {
      totalMaterialCost += totalCost;
    } else {
      allMaterialsPriced = false;
      missingSet.add(m.typeId);
    }

    const eivUnit = overridePrice ?? mkt?.avg30d ?? mkt?.latestAvg ?? unitPrice ?? 0;
    estimatedItemValue += runs * m.qty * eivUnit;

    return {
      typeId: m.typeId,
      name: meta?.name ?? mkt?.name ?? `Type #${m.typeId}`,
      baseQtyPerRun: m.qty,
      adjustedQty,
      unitVolumeM3,
      totalVolumeM3: unitVolumeM3 * adjustedQty,
      unitPrice,
      totalCost,
      buyMax: mkt?.buyMax ?? null,
      sellMin: mkt?.sellMin ?? null,
      avg30d: mkt?.avg30d ?? null,
    };
  });

  const prodMeta = ds.typeMeta.get(entry.summary.productTypeId);
  const prodMkt = marketMap.get(entry.summary.productTypeId);
  const totalOutputQty = entry.summary.productQty * runs;
  const productUnitVolumeM3 =
    prodMkt?.packagedVolume ?? prodMkt?.volume ?? prodMeta?.volumeM3 ?? 0;
  const productTotalVolumeM3 = productUnitVolumeM3 * totalOutputQty;
  const prodOverride = getOverride(entry.summary.productTypeId);
  const productUnitPrice = prodOverride ?? pickMarketMetricPrice(prodMkt, outputPriceMetric);
  if (productUnitPrice == null) {
    missingSet.add(entry.summary.productTypeId);
  }

  const totalTimeSec = Math.max(
    1,
    Math.ceil(
      entry.summary.baseTimeSec *
        runs *
        (1 - teLevel / 100) *
        (1 - facilityTimeBonusPct / 100),
    ),
  );

  // Official CCP job install fee: EIV * (System Cost Index + Facility Tax)
  const jobInstallCost =
    estimatedItemValue * ((systemCostIndexPct + facilityTaxPct) / 100);

  const grossRevenue =
    productUnitPrice != null ? productUnitPrice * totalOutputQty : null;
  const salesTaxCost = grossRevenue != null ? grossRevenue * (salesTaxPct / 100) : 0;
  const netRevenue = grossRevenue != null ? grossRevenue - salesTaxCost : null;
  const finalMaterialCost = allMaterialsPriced ? totalMaterialCost : null;
  const totalCost = finalMaterialCost != null ? finalMaterialCost + jobInstallCost : null;
  const netProfit =
    netRevenue != null && totalCost != null ? netRevenue - totalCost : null;
  const marginPct =
    netProfit != null && totalCost != null && totalCost > 0
      ? (netProfit / totalCost) * 100
      : null;
  const iskPerHour =
    netProfit != null && totalTimeSec > 0 ? (netProfit / totalTimeSec) * 3600 : null;

  return {
    blueprint: entry.summary,
    runs,
    meLevel,
    teLevel,
    facilityMaterialBonusPct,
    facilityTimeBonusPct,
    systemCostIndexPct,
    facilityTaxPct,
    salesTaxPct,
    totalOutputQty,
    totalTimeSec,
    productUnitVolumeM3,
    productTotalVolumeM3,
    productUnitPrice,
    productBuyMax: prodMkt?.buyMax ?? null,
    productSellMin: prodMkt?.sellMin ?? null,
    productAvg30d: prodMkt?.avg30d ?? null,
    grossRevenue,
    salesTaxCost,
    netRevenue,
    totalMaterialCost: finalMaterialCost,
    jobInstallCost,
    totalCost,
    netProfit,
    marginPct,
    iskPerHour,
    materials,
    missingPriceTypeIds: Array.from(missingSet),
  };
}

export function getBlueprintRelatedTypeIds(
  blueprintTypeId: number,
  activity?: IndustryActivity,
): number[] {
  const ds = loadIndustryDataset();
  if (!ds) return [];
  const entry =
    (activity ? ds.blueprintByKey.get(`${blueprintTypeId}:${activity}`) : undefined) ??
    ds.blueprintById.get(blueprintTypeId);
  if (!entry) return [];
  return Array.from(
    new Set([entry.summary.productTypeId, ...entry.materials.map((m) => m.typeId)]),
  );
}

export function getPiRelatedTypeIds(tier?: number | null): number[] {
  const ds = loadIndustryDataset();
  if (!ds) return [];
  const ids = new Set<number>();
  for (const s of ds.piSchematics) {
    if (tier != null && tier > 0 && s.tier !== tier) continue;
    ids.add(s.outputTypeId);
    for (const inp of s.inputs) ids.add(inp.typeId);
  }
  return Array.from(ids);
}

export function evaluatePiSchematics(params: {
  regionId: number;
  excludeFlags: ExcludeFlags;
  tier?: number | null;
  pocoTaxPct?: number;
  salesTaxPct?: number;
  includeImportTax?: boolean;
  inputPriceMetric?: IndustryPriceMetric;
  outputPriceMetric?: IndustryPriceMetric;
}): PiSchematicEvaluation[] {
  const ds = loadIndustryDataset();
  if (!ds) return [];

  const tierFilter =
    params.tier != null && Number.isInteger(params.tier) && params.tier >= 1 && params.tier <= 4
      ? params.tier
      : null;
  const pocoTaxRate = clamp(params.pocoTaxPct ?? 10, 0, 50) / 100;
  const salesTaxRate = clamp(params.salesTaxPct ?? 3.6, 0, 30) / 100;
  const includeImportTax = params.includeImportTax !== false;
  const inputPriceMetric: IndustryPriceMetric = params.inputPriceMetric ?? 'sellMin';
  const outputPriceMetric: IndustryPriceMetric = params.outputPriceMetric ?? 'sellMin';

  const targetSchematics = tierFilter
    ? ds.piSchematics.filter((s) => s.tier === tierFilter)
    : ds.piSchematics;

  const allTypeIds = new Set<number>();
  for (const s of targetSchematics) {
    allTypeIds.add(s.outputTypeId);
    for (const inp of s.inputs) allTypeIds.add(inp.typeId);
  }

  const marketMap = getMarketPricesByTypeIds({
    typeIds: Array.from(allTypeIds),
    regionId: params.regionId,
    excludeFlags: params.excludeFlags,
  });

  return targetSchematics.map((s) => {
    const cyclesPerHour = s.cycleTimeSec > 0 ? 3600 / s.cycleTimeSec : 1;
    const missingSet = new Set<number>();

    let inputCycleCost = 0;
    let allInputsPriced = true;
    let importTaxPerCycle = 0;
    let inputVolumePerCycle = 0;

    const inputs: PiSchematicMaterialLine[] = s.inputs.map((inp) => {
      const meta = ds.typeMeta.get(inp.typeId);
      const mkt = marketMap.get(inp.typeId);
      const inpTier = meta?.piTier ?? Math.max(0, s.tier - 1);
      const unitVolumeM3 = mkt?.packagedVolume ?? mkt?.volume ?? meta?.volumeM3 ?? 0;
      const unitPrice = pickMarketMetricPrice(mkt, inputPriceMetric);
      const cycleCost = unitPrice != null ? unitPrice * inp.qty : null;

      if (cycleCost != null) {
        inputCycleCost += cycleCost;
      } else {
        allInputsPriced = false;
        missingSet.add(inp.typeId);
      }

      // Official EVE POCO import tax = 50% of export tax rate * base value * qty
      const baseVal = PI_POCO_BASE_VALUE[inpTier] ?? 0;
      const lineImportTax = includeImportTax ? baseVal * inp.qty * pocoTaxRate * 0.5 : 0;
      importTaxPerCycle += lineImportTax;
      inputVolumePerCycle += unitVolumeM3 * inp.qty;

      return {
        typeId: inp.typeId,
        name: meta?.name ?? mkt?.name ?? `Type #${inp.typeId}`,
        tier: inpTier,
        qtyPerCycle: inp.qty,
        unitVolumeM3,
        unitPrice,
        cycleCost,
        importTaxPerCycle: lineImportTax,
      };
    });

    const outMeta = ds.typeMeta.get(s.outputTypeId);
    const outMkt = marketMap.get(s.outputTypeId);
    const outputUnitVolumeM3 =
      outMkt?.packagedVolume ?? outMkt?.volume ?? outMeta?.volumeM3 ?? 0;
    const outputUnitPrice = pickMarketMetricPrice(outMkt, outputPriceMetric);
    if (outputUnitPrice == null) {
      missingSet.add(s.outputTypeId);
    }

    const grossCycleRevenue =
      outputUnitPrice != null ? outputUnitPrice * s.outputQty : null;
    const outputCycleRevenue =
      grossCycleRevenue != null ? grossCycleRevenue * (1 - salesTaxRate) : null;

    const exportBaseVal = PI_POCO_BASE_VALUE[s.tier] ?? 0;
    const exportTaxPerCycle = exportBaseVal * s.outputQty * pocoTaxRate;
    const totalPocoTaxPerCycle = exportTaxPerCycle + importTaxPerCycle;

    const finalInputCost = allInputsPriced ? inputCycleCost : null;
    const totalCycleCost =
      finalInputCost != null ? finalInputCost + totalPocoTaxPerCycle : null;
    const netProfitPerCycle =
      outputCycleRevenue != null && totalCycleCost != null
        ? outputCycleRevenue - totalCycleCost
        : null;
    const netProfitPerHour =
      netProfitPerCycle != null ? netProfitPerCycle * cyclesPerHour : null;
    const marginPct =
      netProfitPerCycle != null && totalCycleCost != null && totalCycleCost > 0
        ? (netProfitPerCycle / totalCycleCost) * 100
        : null;

    return {
      schematicId: s.schematicId,
      name: s.name,
      tier: s.tier,
      cycleTimeSec: s.cycleTimeSec,
      cyclesPerHour,
      outputTypeId: s.outputTypeId,
      outputName: outMeta?.name ?? outMkt?.name ?? s.name,
      outputQtyPerCycle: s.outputQty,
      outputUnitVolumeM3,
      outputUnitPrice,
      outputCycleRevenue,
      exportTaxPerCycle,
      importTaxPerCycle,
      totalPocoTaxPerCycle,
      inputCycleCost: finalInputCost,
      netProfitPerCycle,
      netProfitPerHour,
      marginPct,
      inputVolumePerHour: inputVolumePerCycle * cyclesPerHour,
      outputVolumePerHour: outputUnitVolumeM3 * s.outputQty * cyclesPerHour,
      inputs,
      missingPriceTypeIds: Array.from(missingSet),
    };
  });
}
