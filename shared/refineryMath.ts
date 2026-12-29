import {
  REFINERY_MATERIALS_BY_NAME,
  findRefineryItemByName,
  type RefineryCatalogItem,
  type RefineryMaterialCategory,
  type RefinerySkillGroup,
} from './refineryData.ts';

export type RefineryFacility = 'npc' | 'athanor' | 'tatara';
export type RefineryRig = 'none' | 't1' | 't2';
export type RefinerySecurity = 'highsec' | 'lowsec' | 'nullsec';
export type RefineryImplant = 'none' | 'rx801' | 'rx802' | 'rx804';

export type RefineryPriceMetric = 'buyMax' | 'sellMin' | 'avg5d' | 'avg30d' | 'latestAvg';

export const PRICE_METRIC_LABELS: Record<RefineryPriceMetric, string> = {
  buyMax: 'Buy Max (Sofort)',
  sellMin: 'Sell Min (Verkauf)',
  avg5d: '5T-Durchschnitt',
  avg30d: '30T-Durchschnitt',
  latestAvg: 'Letzter Tages-Ø',
};

export interface RefineryConfig {
  facility: RefineryFacility;
  rig: RefineryRig;
  security: RefinerySecurity;
  /** Upwell structure tax in percent (0–100). */
  structureTaxPct: number;
  /** Effective NPC corp standing (0–10). NPC tax is max(0, 5 - 0.75 * standing)%. */
  npcStanding: number;
  /** Reprocessing skill level (0–5, +3% per level). */
  reprocessingLevel: number;
  /** Reprocessing Efficiency skill level (0–5, +2% per level). */
  efficiencyLevel: number;
  /** Default Ore/Ice/Moon Processing specialization skill level (0–5, +2% per level). */
  specializationLevel: number;
  /** Optional per-skillGroup specialization overrides (0–5). */
  skillOverrides?: Partial<Record<RefinerySkillGroup, number>>;
  /** Slot 6 reprocessing hardwiring implant. */
  implant: RefineryImplant;
}

export const DEFAULT_REFINERY_CONFIG: RefineryConfig = {
  facility: 'tatara',
  rig: 't2',
  security: 'nullsec',
  structureTaxPct: 1.0,
  npcStanding: 0,
  reprocessingLevel: 5,
  efficiencyLevel: 5,
  specializationLevel: 5,
  implant: 'rx804',
};

export interface RefineryMarketQuote {
  name: string;
  typeId: number | null;
  buyMax: number | null;
  sellMin: number | null;
  avg5d: number | null;
  avg30d: number | null;
  latestAvg: number | null;
  lastSnapshotAt?: string | null;
  lastHistoryDate?: string | null;
}

export interface RefineryInputEntry {
  item: RefineryCatalogItem;
  quantity: number;
}

export interface ParsedOreInput {
  entries: RefineryInputEntry[];
  unrecognizedLines: string[];
}

export interface RefineryYieldBreakdown {
  baseStationPct: number;
  rigBonusPct: number;
  structureMultiplier: number;
  securityMultiplier: number;
  reprocessingMultiplier: number;
  efficiencyMultiplier: number;
  specializationMultiplier: number;
  implantMultiplier: number;
  /** Effective yield as ratio (0..1), e.g. 0.9063 for 90.63%. */
  effectiveYield: number;
  /** Effective yield as percentage (0..100). */
  effectiveYieldPct: number;
  /** Effective facility tax percentage (0..100). */
  facilityTaxPct: number;
}

export interface RefineryOreReportRow {
  item: RefineryCatalogItem;
  typeId: number | null;
  quantity: number;
  batches: number;
  reprocessedQty: number;
  leftoverQty: number;
  yieldPct: number;
  inputVolumeM3: number;
  outputVolumeM3: number;
  marketUnitPrice: number | null;
  effectiveUnitPrice: number | null;
  isManualPrice: boolean;
  /** Input value of the reprocessed portion (excluding unrefinable leftovers). */
  inputValue: number | null;
  /** Total value of all input units (including leftovers). */
  totalInputValue: number | null;
  /** Gross refined mineral value (before refinery tax). */
  grossRefinedValue: number | null;
  /** Refinery tax charged on this ore's refined output. */
  taxCost: number;
  /** Net refined value after refinery tax. */
  netRefinedValue: number | null;
  /** Net difference: netRefinedValue - inputValue. */
  deltaIsk: number | null;
  deltaPct: number | null;
  verdict: 'refine' | 'sell_raw' | 'even' | 'no_price';
  missingMaterialPrices: string[];
  materials: Record<string, number>;
}

export interface RefineryMaterialOutputRow {
  materialName: string;
  typeId: number;
  category: RefineryMaterialCategory;
  quantity: number;
  unitVolume: number;
  totalVolumeM3: number;
  marketUnitPrice: number | null;
  effectiveUnitPrice: number | null;
  isManualPrice: boolean;
  totalValue: number | null;
  sharePct: number | null;
}

export interface RefineryCalculationResult {
  defaultYield: RefineryYieldBreakdown;
  facilityTaxPct: number;
  oreRows: RefineryOreReportRow[];
  materialRows: RefineryMaterialOutputRow[];
  totalInputUnits: number;
  totalReprocessedUnits: number;
  totalLeftoverUnits: number;
  totalInputVolumeM3: number;
  totalOutputVolumeM3: number;
  /** Total input value for reprocessed quantities (apple-to-apple comparison). */
  totalInputValue: number;
  /** Total input value including leftovers. */
  totalInputValueWithLeftovers: number;
  totalGrossRefinedValue: number;
  totalTaxCost: number;
  totalNetRefinedValue: number;
  netDeltaIsk: number;
  netDeltaPct: number | null;
  verdict: 'refine' | 'sell_raw' | 'even' | 'no_price';
  missingOrePriceNames: string[];
  missingMaterialPriceNames: string[];
  manualOverrideCount: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function getImplantBonus(implant: RefineryImplant): number {
  switch (implant) {
    case 'rx801':
      return 0.01;
    case 'rx802':
      return 0.02;
    case 'rx804':
      return 0.04;
    default:
      return 0;
  }
}

export function computeFacilityTaxPct(config: RefineryConfig): number {
  if (config.facility === 'npc') {
    const standing = clamp(config.npcStanding, 0, 10);
    return Math.max(0, Number((5 - 0.75 * standing).toFixed(2)));
  }
  return clamp(config.structureTaxPct, 0, 100);
}

/**
 * Computes exact EVE Online Reprocessing Yield using the current Upwell/NPC formula:
 * - NPC Station: 0.50 * (1 + R*0.03) * (1 + Re*0.02) * (1 + Spec*0.02) * (1 + Im)
 * - Upwell Structure: ((50 + RigAdd)/100) * (1 + StructBonus) * SecMult * Skills * Implant
 *   Note: Security multiplier (1.00 HS / 1.06 LS / 1.12 NS+WH) only applies when a rig is fitted!
 */
export function computeEffectiveYield(
  config: RefineryConfig,
  skillGroup?: RefinerySkillGroup,
): RefineryYieldBreakdown {
  const repLvl = Math.round(clamp(config.reprocessingLevel, 0, 5));
  const effLvl = Math.round(clamp(config.efficiencyLevel, 0, 5));
  const overrideSpec = skillGroup != null ? config.skillOverrides?.[skillGroup] : undefined;
  const specLvl = Math.round(
    clamp(overrideSpec != null ? overrideSpec : config.specializationLevel, 0, 5),
  );

  const baseStationPct = 50;
  const rigBonusPct =
    config.facility === 'npc'
      ? 0
      : config.rig === 't2'
        ? 3
        : config.rig === 't1'
          ? 1
          : 0;

  const structureMultiplier =
    config.facility === 'tatara' ? 1.055 : config.facility === 'athanor' ? 1.02 : 1.0;

  const hasRig = config.facility !== 'npc' && config.rig !== 'none';
  const securityMultiplier = !hasRig
    ? 1.0
    : config.security === 'nullsec'
      ? 1.12
      : config.security === 'lowsec'
        ? 1.06
        : 1.0;

  const reprocessingMultiplier = 1 + repLvl * 0.03;
  const efficiencyMultiplier = 1 + effLvl * 0.02;
  const specializationMultiplier = 1 + specLvl * 0.02;
  const implantMultiplier = 1 + getImplantBonus(config.implant);

  const rawYield =
    ((baseStationPct + rigBonusPct) / 100) *
    structureMultiplier *
    securityMultiplier *
    reprocessingMultiplier *
    efficiencyMultiplier *
    specializationMultiplier *
    implantMultiplier;

  const effectiveYield = clamp(rawYield, 0, 1);

  return {
    baseStationPct,
    rigBonusPct,
    structureMultiplier,
    securityMultiplier,
    reprocessingMultiplier,
    efficiencyMultiplier,
    specializationMultiplier,
    implantMultiplier,
    effectiveYield,
    effectiveYieldPct: effectiveYield * 100,
    facilityTaxPct: computeFacilityTaxPct(config),
  };
}

/**
 * Resolves a single numeric price from a RefineryMarketQuote according to the chosen metric.
 */
export function pickQuotePrice(
  quote: RefineryMarketQuote | undefined | null,
  metric: RefineryPriceMetric,
): number | null {
  if (!quote) return null;
  const primary = quote[metric];
  if (primary != null && Number.isFinite(primary) && primary > 0) return primary;
  return null;
}

/**
 * Parses numeric quantities from EVE copy/paste formats (handles commas, dots, spaces, NBSP).
 */
function parseEveQuantity(raw: string): number | null {
  const cleaned = raw.replace(/[\u00a0\u202f\s]/g, '').replace(/^x/i, '').replace(/x$/i, '');
  if (!cleaned || !/^\d[\d.,]*$/.test(cleaned)) return null;
  // Strip thousand separators (.,) — EVE quantities are integers
  const digitsOnly = cleaned.replace(/[.,]/g, '');
  const n = Number.parseInt(digitsOnly, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Parses pasted EVE Inventory / Mining Ledger / Cargo Scan / plain list text into recognized mining items.
 * Supported formats:
 * - "Compressed Veldspar\t45,200\tVeldspar\t45.2 m3" (EVE Inventory Copy)
 * - "Compressed Veldspar   45.200" (space-separated)
 * - "45,200 Compressed Veldspar" or "45200x Compressed Veldspar"
 * - "Compressed Veldspar x 45,200"
 * - "2026.03.10 19:22:11\tPilot\tVeldspar\t12,500\t..." (EVE Loot/Mining Log)
 */
export function parseOreInputText(text: string): ParsedOreInput {
  const totals = new Map<string, { item: RefineryCatalogItem; quantity: number }>();
  const unrecognizedLines: string[] = [];

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Skip obvious header rows
    if (/^(item|name|erz|time|zeit)\b/i.test(line) && /\t/.test(line)) continue;

    let matchedItem: RefineryCatalogItem | null = null;
    let qty: number | null = null;

    // 1. Tab-separated (EVE Inventory, Ledger, Contracts, Mining Logs)
    if (line.includes('\t')) {
      const cols = line.split('\t').map((c) => c.trim()).filter(Boolean);
      for (let i = 0; i < cols.length; i++) {
        const candidate = findRefineryItemByName(cols[i]);
        if (candidate) {
          matchedItem = candidate;
          // Prefer the column right after item name for quantity, otherwise search nearby columns
          if (i + 1 < cols.length) {
            qty = parseEveQuantity(cols[i + 1]);
          }
          if (qty == null && i > 0) {
            qty = parseEveQuantity(cols[i - 1]);
          }
          if (qty == null) {
            for (let j = 0; j < cols.length; j++) {
              if (j === i) continue;
              const q = parseEveQuantity(cols[j]);
              if (q != null) {
                qty = q;
                break;
              }
            }
          }
          break;
        }
      }
    }

    // 2. "Name x 12,345" or "Name 12,345"
    if (!matchedItem) {
      const trailingMatch = line.match(/^(.+?)(?:\s+[x×]\s*|\s+)([\d.,\u00a0\u202f]+)(?:\s*(?:stk|units?)?)?$/i);
      if (trailingMatch) {
        const cand = findRefineryItemByName(trailingMatch[1]);
        const q = parseEveQuantity(trailingMatch[2]);
        if (cand && q != null) {
          matchedItem = cand;
          qty = q;
        }
      }
    }

    // 3. "12,345 x Name" or "12,345 Name"
    if (!matchedItem) {
      const leadingMatch = line.match(/^([\d.,\u00a0\u202f]+)\s*(?:[x×]\s*)?(.+)$/i);
      if (leadingMatch) {
        const cand = findRefineryItemByName(leadingMatch[2]);
        const q = parseEveQuantity(leadingMatch[1]);
        if (cand && q != null) {
          matchedItem = cand;
          qty = q;
        }
      }
    }

    // 4. Bare item name without quantity -> default to 1 batch (100 for ore, 1 for ice)
    if (!matchedItem) {
      const bare = findRefineryItemByName(line);
      if (bare) {
        matchedItem = bare;
        qty = bare.batchSize;
      }
    }

    if (matchedItem && qty != null && qty > 0) {
      const key = matchedItem.name.toLowerCase();
      const prev = totals.get(key);
      if (prev) {
        prev.quantity += qty;
      } else {
        totals.set(key, { item: matchedItem, quantity: qty });
      }
    } else {
      unrecognizedLines.push(line);
    }
  }

  return {
    entries: Array.from(totals.values()),
    unrecognizedLines,
  };
}

export interface ComputeRefineryParams {
  entries: RefineryInputEntry[];
  config: RefineryConfig;
  quotesByLowerName: ReadonlyMap<string, RefineryMarketQuote>;
  orePriceMetric: RefineryPriceMetric;
  materialPriceMetric: RefineryPriceMetric;
  /** Manual price overrides keyed by lowercased item name (for off-market offers / custom prices). */
  customOrePrices?: Record<string, number>;
  /** Manual price overrides keyed by lowercased material name. */
  customMaterialPrices?: Record<string, number>;
}

/**
 * Full deterministic EVE Online Reprocessing & Market Profit Comparison calculation.
 */
export function computeRefineryReport(params: ComputeRefineryParams): RefineryCalculationResult {
  const {
    entries,
    config,
    quotesByLowerName,
    orePriceMetric,
    materialPriceMetric,
    customOrePrices = {},
    customMaterialPrices = {},
  } = params;

  const defaultYield = computeEffectiveYield(config);
  const facilityTaxPct = computeFacilityTaxPct(config);
  const taxRatio = facilityTaxPct / 100;

  const materialTotals = new Map<string, number>();
  const missingOreSet = new Set<string>();
  const missingMaterialSet = new Set<string>();
  const activeCustomKeys = new Set<string>();

  const oreRows: RefineryOreReportRow[] = [];

  let totalInputUnits = 0;
  let totalReprocessedUnits = 0;
  let totalLeftoverUnits = 0;
  let totalInputVolumeM3 = 0;
  let totalInputValue = 0;
  let totalInputValueWithLeftovers = 0;
  let totalGrossRefinedValue = 0;
  let totalTaxCost = 0;
  let hasAnyInputPrice = false;
  let hasAnyOutputPrice = false;

  const resolveMaterialPrice = (
    materialName: string,
  ): { marketPrice: number | null; effectivePrice: number | null; isManual: boolean } => {
    const key = materialName.toLowerCase();
    const quote = quotesByLowerName.get(key);
    const marketPrice = pickQuotePrice(quote, materialPriceMetric);
    const manual = customMaterialPrices[key];
    const hasManual = typeof manual === 'number' && Number.isFinite(manual) && manual >= 0;
    if (hasManual) activeCustomKeys.add(`mat:${key}`);
    return {
      marketPrice,
      effectivePrice: hasManual ? manual : marketPrice,
      isManual: hasManual,
    };
  };

  for (const entry of entries) {
    const qty = Math.max(0, Math.floor(entry.quantity));
    if (qty <= 0) continue;

    const { item } = entry;
    const yieldInfo = computeEffectiveYield(config, item.skillGroup);
    const batches = Math.floor(qty / item.batchSize);
    const reprocessedQty = batches * item.batchSize;
    const leftoverQty = qty - reprocessedQty;

    const inputVolumeM3 = qty * item.unitVolume;
    let outputVolumeM3 = 0;

    const oreKey = item.name.toLowerCase();
    const oreQuote = quotesByLowerName.get(oreKey);
    const marketUnitPrice = pickQuotePrice(oreQuote, orePriceMetric);
    const manualOrePrice = customOrePrices[oreKey];
    const isManualPrice =
      typeof manualOrePrice === 'number' && Number.isFinite(manualOrePrice) && manualOrePrice >= 0;
    if (isManualPrice) activeCustomKeys.add(`ore:${oreKey}`);

    const effectiveUnitPrice = isManualPrice ? manualOrePrice : marketUnitPrice;
    if (effectiveUnitPrice == null) {
      missingOreSet.add(item.name);
    } else {
      hasAnyInputPrice = true;
    }

    const inputValue = effectiveUnitPrice != null ? reprocessedQty * effectiveUnitPrice : null;
    const totalEntryInputValue = effectiveUnitPrice != null ? qty * effectiveUnitPrice : null;

    const materials: Record<string, number> = {};
    let grossRefinedValue = 0;
    let oreHasAnyMatPrice = false;
    const missingMaterialPrices: string[] = [];

    if (batches > 0) {
      for (const [matName, basePerBatch] of Object.entries(item.yieldsPerBatch)) {
        // EVE rounds each reprocessed material output down to an integer
        const produced = Math.floor(batches * basePerBatch * yieldInfo.effectiveYield);
        if (produced <= 0) continue;
        materials[matName] = produced;
        materialTotals.set(matName, (materialTotals.get(matName) ?? 0) + produced);

        const matDef = REFINERY_MATERIALS_BY_NAME.get(matName);
        if (matDef) {
          outputVolumeM3 += produced * matDef.volume;
        }

        const { effectivePrice } = resolveMaterialPrice(matName);
        if (effectivePrice != null) {
          grossRefinedValue += produced * effectivePrice;
          oreHasAnyMatPrice = true;
          hasAnyOutputPrice = true;
        } else {
          missingMaterialPrices.push(matName);
          missingMaterialSet.add(matName);
        }
      }
    }

    const hasCompleteOutputValue = batches > 0 && oreHasAnyMatPrice;
    const taxCost = hasCompleteOutputValue ? grossRefinedValue * taxRatio : 0;
    const netRefinedValue = hasCompleteOutputValue ? grossRefinedValue - taxCost : null;

    let deltaIsk: number | null = null;
    let deltaPct: number | null = null;
    let verdict: RefineryOreReportRow['verdict'] = 'no_price';

    if (inputValue != null && netRefinedValue != null && reprocessedQty > 0) {
      deltaIsk = netRefinedValue - inputValue;
      deltaPct = inputValue > 0 ? (deltaIsk / inputValue) * 100 : null;
      if (Math.abs(deltaIsk) < 1) verdict = 'even';
      else verdict = deltaIsk > 0 ? 'refine' : 'sell_raw';
    }

    totalInputUnits += qty;
    totalReprocessedUnits += reprocessedQty;
    totalLeftoverUnits += leftoverQty;
    totalInputVolumeM3 += inputVolumeM3;
    if (inputValue != null) totalInputValue += inputValue;
    if (totalEntryInputValue != null) totalInputValueWithLeftovers += totalEntryInputValue;
    if (hasCompleteOutputValue) {
      totalGrossRefinedValue += grossRefinedValue;
      totalTaxCost += taxCost;
    }

    oreRows.push({
      item,
      typeId: oreQuote?.typeId ?? item.typeId,
      quantity: qty,
      batches,
      reprocessedQty,
      leftoverQty,
      yieldPct: yieldInfo.effectiveYieldPct,
      inputVolumeM3,
      outputVolumeM3,
      marketUnitPrice,
      effectiveUnitPrice,
      isManualPrice,
      inputValue,
      totalInputValue: totalEntryInputValue,
      grossRefinedValue: hasCompleteOutputValue ? grossRefinedValue : null,
      taxCost,
      netRefinedValue,
      deltaIsk,
      deltaPct,
      verdict,
      missingMaterialPrices,
      materials,
    });
  }

  // Build aggregated material output rows
  let totalOutputVolumeM3 = 0;
  const materialRows: RefineryMaterialOutputRow[] = [];

  for (const [matName, producedQty] of materialTotals.entries()) {
    const matDef = REFINERY_MATERIALS_BY_NAME.get(matName);
    if (!matDef) continue;
    const { marketPrice, effectivePrice, isManual } = resolveMaterialPrice(matName);
    const totalVolumeM3 = producedQty * matDef.volume;
    totalOutputVolumeM3 += totalVolumeM3;
    const totalValue = effectivePrice != null ? producedQty * effectivePrice : null;

    materialRows.push({
      materialName: matName,
      typeId: matDef.typeId,
      category: matDef.category,
      quantity: producedQty,
      unitVolume: matDef.volume,
      totalVolumeM3,
      marketUnitPrice: marketPrice,
      effectiveUnitPrice: effectivePrice,
      isManualPrice: isManual,
      totalValue,
      sharePct:
        totalValue != null && totalGrossRefinedValue > 0
          ? (totalValue / totalGrossRefinedValue) * 100
          : null,
    });
  }

  materialRows.sort((a, b) => {
    const av = a.totalValue ?? -1;
    const bv = b.totalValue ?? -1;
    if (bv !== av) return bv - av;
    return b.quantity - a.quantity;
  });

  const totalNetRefinedValue = totalGrossRefinedValue - totalTaxCost;
  const netDeltaIsk = totalNetRefinedValue - totalInputValue;
  const netDeltaPct =
    hasAnyInputPrice && hasAnyOutputPrice && totalInputValue > 0
      ? (netDeltaIsk / totalInputValue) * 100
      : null;

  let verdict: RefineryCalculationResult['verdict'] = 'no_price';
  if (hasAnyInputPrice && hasAnyOutputPrice && totalReprocessedUnits > 0) {
    if (Math.abs(netDeltaIsk) < 1) verdict = 'even';
    else verdict = netDeltaIsk > 0 ? 'refine' : 'sell_raw';
  }

  return {
    defaultYield,
    facilityTaxPct,
    oreRows,
    materialRows,
    totalInputUnits,
    totalReprocessedUnits,
    totalLeftoverUnits,
    totalInputVolumeM3,
    totalOutputVolumeM3,
    totalInputValue,
    totalInputValueWithLeftovers,
    totalGrossRefinedValue,
    totalTaxCost,
    totalNetRefinedValue,
    netDeltaIsk,
    netDeltaPct,
    verdict,
    missingOrePriceNames: Array.from(missingOreSet),
    missingMaterialPriceNames: Array.from(missingMaterialSet),
    manualOverrideCount: activeCustomKeys.size,
  };
}
