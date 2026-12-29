/**
 * EVE Online Mining & Reprocessing Catalog (current patch incl. Equinox / Revenant).
 * - Asteroid ores (Standard, A0/Border, Abyssal, Equinox) use portion/batch size 100.
 * - Moon ores (R4–R64) use portion/batch size 100.
 * - Ice ores use portion/batch size 1.
 * - Compressed ores have identical per-unit yields and batch sizes with 1/100th volume (1/10th for ice).
 */

export type RefineryMaterialCategory = 'mineral' | 'ice' | 'moon';

export interface RefineryMaterialDef {
  id: string;
  name: string;
  typeId: number;
  volume: number;
  category: RefineryMaterialCategory;
}

export type RefineryOreCategory = 'asteroid' | 'equinox' | 'a0_abyssal' | 'moon' | 'ice';

export type RefinerySkillGroup =
  | 'simple'
  | 'coherent'
  | 'variegated'
  | 'complex'
  | 'abyssal'
  | 'mercoxit'
  | 'ice'
  | 'moon_r4'
  | 'moon_r8'
  | 'moon_r16'
  | 'moon_r32'
  | 'moon_r64';

export const SKILL_GROUP_LABELS: Record<RefinerySkillGroup, string> = {
  simple: 'Simple Ore Processing',
  coherent: 'Coherent Ore Processing',
  variegated: 'Variegated Ore Processing',
  complex: 'Complex Ore Processing',
  abyssal: 'Abyssal Ore Processing',
  mercoxit: 'Mercoxit Ore Processing',
  ice: 'Ice Processing',
  moon_r4: 'Ubiquitous Moon Ore (R4)',
  moon_r8: 'Common Moon Ore (R8)',
  moon_r16: 'Uncommon Moon Ore (R16)',
  moon_r32: 'Rare Moon Ore (R32)',
  moon_r64: 'Exceptional Moon Ore (R64)',
};

export const ORE_CATEGORY_LABELS: Record<RefineryOreCategory, string> = {
  asteroid: 'Standard-Erze',
  equinox: 'Equinox-Erze',
  a0_abyssal: 'A0- & Abyssal-Erze',
  moon: 'Moon-Ores (R4–R64)',
  ice: 'Eis',
};

export const REFINERY_MATERIALS: readonly RefineryMaterialDef[] = [
  // Minerals (0.01 m³ each)
  { id: 'tritanium', name: 'Tritanium', typeId: 34, volume: 0.01, category: 'mineral' },
  { id: 'pyerite', name: 'Pyerite', typeId: 35, volume: 0.01, category: 'mineral' },
  { id: 'mexallon', name: 'Mexallon', typeId: 36, volume: 0.01, category: 'mineral' },
  { id: 'isogen', name: 'Isogen', typeId: 37, volume: 0.01, category: 'mineral' },
  { id: 'nocxium', name: 'Nocxium', typeId: 38, volume: 0.01, category: 'mineral' },
  { id: 'zydrine', name: 'Zydrine', typeId: 39, volume: 0.01, category: 'mineral' },
  { id: 'megacyte', name: 'Megacyte', typeId: 40, volume: 0.01, category: 'mineral' },
  { id: 'morphite', name: 'Morphite', typeId: 11399, volume: 0.01, category: 'mineral' },

  // Ice Products
  { id: 'heavy_water', name: 'Heavy Water', typeId: 16272, volume: 0.4, category: 'ice' },
  { id: 'liquid_ozone', name: 'Liquid Ozone', typeId: 16273, volume: 0.4, category: 'ice' },
  { id: 'strontium_clathrates', name: 'Strontium Clathrates', typeId: 16275, volume: 3.0, category: 'ice' },
  { id: 'helium_isotopes', name: 'Helium Isotopes', typeId: 16274, volume: 0.03, category: 'ice' },
  { id: 'nitrogen_isotopes', name: 'Nitrogen Isotopes', typeId: 17888, volume: 0.03, category: 'ice' },
  { id: 'oxygen_isotopes', name: 'Oxygen Isotopes', typeId: 17887, volume: 0.03, category: 'ice' },
  { id: 'hydrogen_isotopes', name: 'Hydrogen Isotopes', typeId: 17889, volume: 0.03, category: 'ice' },

  // Moon Materials (R4–R64, 0.05 m³ each)
  { id: 'atmospheric_gases', name: 'Atmospheric Gases', typeId: 16634, volume: 0.05, category: 'moon' },
  { id: 'evaporite_deposits', name: 'Evaporite Deposits', typeId: 16635, volume: 0.05, category: 'moon' },
  { id: 'hydrocarbons', name: 'Hydrocarbons', typeId: 16633, volume: 0.05, category: 'moon' },
  { id: 'silicates', name: 'Silicates', typeId: 16636, volume: 0.05, category: 'moon' },
  { id: 'cobalt', name: 'Cobalt', typeId: 16640, volume: 0.05, category: 'moon' },
  { id: 'scandium', name: 'Scandium', typeId: 16639, volume: 0.05, category: 'moon' },
  { id: 'titanium', name: 'Titanium', typeId: 16638, volume: 0.05, category: 'moon' },
  { id: 'tungsten', name: 'Tungsten', typeId: 16637, volume: 0.05, category: 'moon' },
  { id: 'cadmium', name: 'Cadmium', typeId: 16643, volume: 0.05, category: 'moon' },
  { id: 'platinum', name: 'Platinum', typeId: 16644, volume: 0.05, category: 'moon' },
  { id: 'vanadium', name: 'Vanadium', typeId: 16642, volume: 0.05, category: 'moon' },
  { id: 'chromium', name: 'Chromium', typeId: 16641, volume: 0.05, category: 'moon' },
  { id: 'technetium', name: 'Technetium', typeId: 16649, volume: 0.05, category: 'moon' },
  { id: 'hafnium', name: 'Hafnium', typeId: 16648, volume: 0.05, category: 'moon' },
  { id: 'caesium', name: 'Caesium', typeId: 16647, volume: 0.05, category: 'moon' },
  { id: 'mercury', name: 'Mercury', typeId: 16646, volume: 0.05, category: 'moon' },
  { id: 'dysprosium', name: 'Dysprosium', typeId: 16650, volume: 0.05, category: 'moon' },
  { id: 'neodymium', name: 'Neodymium', typeId: 16651, volume: 0.05, category: 'moon' },
  { id: 'promethium', name: 'Promethium', typeId: 16652, volume: 0.05, category: 'moon' },
  { id: 'thulium', name: 'Thulium', typeId: 16653, volume: 0.05, category: 'moon' },
] as const;

export const REFINERY_MATERIALS_BY_NAME: ReadonlyMap<string, RefineryMaterialDef> = new Map(
  REFINERY_MATERIALS.map((m) => [m.name, m]),
);

interface OreVariantSpec {
  name: string;
  bonusMultiplier: number; // 1.0, 1.05, 1.10, 1.15, 2.0
  typeId?: number;
}

interface BaseOreSpec {
  baseName: string;
  category: RefineryOreCategory;
  skillGroup: RefinerySkillGroup;
  batchSize: number;
  unitVolume: number;
  compressedVolume: number;
  /** Base yields per 1 batch at 100% reprocessing efficiency (material name -> units). */
  baseYields: Record<string, number>;
  variants: OreVariantSpec[];
}

export interface RefineryCatalogItem {
  name: string;
  baseName: string;
  typeId: number | null;
  category: RefineryOreCategory;
  skillGroup: RefinerySkillGroup;
  isCompressed: boolean;
  bonusPct: number; // 0, 5, 10, 15, 100
  batchSize: number;
  unitVolume: number;
  /** Effective 100% yields per batch for this exact variant. */
  yieldsPerBatch: Record<string, number>;
}

const BASE_ORES: BaseOreSpec[] = [
  // ==================== STANDARD ASTEROID ORES ====================
  {
    baseName: 'Veldspar',
    category: 'asteroid',
    skillGroup: 'simple',
    batchSize: 100,
    unitVolume: 0.1,
    compressedVolume: 0.001,
    baseYields: { Tritanium: 400 },
    variants: [
      { name: 'Veldspar', bonusMultiplier: 1.0, typeId: 1230 },
      { name: 'Concentrated Veldspar', bonusMultiplier: 1.05, typeId: 17470 },
      { name: 'Dense Veldspar', bonusMultiplier: 1.1, typeId: 17471 },
      { name: 'Veldspar II-Grade', bonusMultiplier: 1.05 },
      { name: 'Veldspar III-Grade', bonusMultiplier: 1.1 },
      { name: 'Veldspar IV-Grade', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Scordite',
    category: 'asteroid',
    skillGroup: 'simple',
    batchSize: 100,
    unitVolume: 0.15,
    compressedVolume: 0.0015,
    baseYields: { Tritanium: 150, Pyerite: 110 },
    variants: [
      { name: 'Scordite', bonusMultiplier: 1.0, typeId: 1228 },
      { name: 'Condensed Scordite', bonusMultiplier: 1.05, typeId: 17463 },
      { name: 'Massive Scordite', bonusMultiplier: 1.1, typeId: 17464 },
      { name: 'Glossy Scordite', bonusMultiplier: 1.15, typeId: 46687 },
    ],
  },
  {
    baseName: 'Pyroxeres',
    category: 'asteroid',
    skillGroup: 'simple',
    batchSize: 100,
    unitVolume: 0.3,
    compressedVolume: 0.003,
    baseYields: { Tritanium: 90, Mexallon: 30 },
    variants: [
      { name: 'Pyroxeres', bonusMultiplier: 1.0, typeId: 1224 },
      { name: 'Solid Pyroxeres', bonusMultiplier: 1.05, typeId: 17459 },
      { name: 'Viscous Pyroxeres', bonusMultiplier: 1.1, typeId: 17460 },
      { name: 'Opulent Pyroxeres', bonusMultiplier: 1.15, typeId: 46686 },
    ],
  },
  {
    baseName: 'Plagioclase',
    category: 'asteroid',
    skillGroup: 'simple',
    batchSize: 100,
    unitVolume: 0.35,
    compressedVolume: 0.0035,
    baseYields: { Tritanium: 175, Pyerite: 70 },
    variants: [
      { name: 'Plagioclase', bonusMultiplier: 1.0, typeId: 18 },
      { name: 'Azure Plagioclase', bonusMultiplier: 1.05, typeId: 17455 },
      { name: 'Rich Plagioclase', bonusMultiplier: 1.1, typeId: 17456 },
      { name: 'Sparkling Plagioclase', bonusMultiplier: 1.15, typeId: 46685 },
    ],
  },
  {
    baseName: 'Omber',
    category: 'asteroid',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 0.6,
    compressedVolume: 0.006,
    baseYields: { Tritanium: 90, Isogen: 75 },
    variants: [
      { name: 'Omber', bonusMultiplier: 1.0, typeId: 1227 },
      { name: 'Silvery Omber', bonusMultiplier: 1.05, typeId: 17867 },
      { name: 'Golden Omber', bonusMultiplier: 1.1, typeId: 17868 },
      { name: 'Platinoid Omber', bonusMultiplier: 1.15, typeId: 46684 },
    ],
  },
  {
    baseName: 'Kernite',
    category: 'asteroid',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 1.2,
    compressedVolume: 0.012,
    baseYields: { Tritanium: 60, Mexallon: 120 },
    variants: [
      { name: 'Kernite', bonusMultiplier: 1.0, typeId: 20 },
      { name: 'Luminous Kernite', bonusMultiplier: 1.05, typeId: 17452 },
      { name: 'Fiery Kernite', bonusMultiplier: 1.1, typeId: 17453 },
      { name: 'Resplendant Kernite', bonusMultiplier: 1.15, typeId: 46682 },
    ],
  },
  {
    baseName: 'Jaspet',
    category: 'asteroid',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 2.0,
    compressedVolume: 0.02,
    baseYields: { Pyerite: 150, Mexallon: 50, Nocxium: 3 },
    variants: [
      { name: 'Jaspet', bonusMultiplier: 1.0, typeId: 1226 },
      { name: 'Pure Jaspet', bonusMultiplier: 1.05, typeId: 17448 },
      { name: 'Pristine Jaspet', bonusMultiplier: 1.1, typeId: 17449 },
      { name: 'Immaculate Jaspet', bonusMultiplier: 1.15, typeId: 46681 },
    ],
  },
  {
    baseName: 'Hemorphite',
    category: 'asteroid',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 3.0,
    compressedVolume: 0.03,
    baseYields: { Tritanium: 240, Isogen: 90, Nocxium: 15 },
    variants: [
      { name: 'Hemorphite', bonusMultiplier: 1.0, typeId: 1231 },
      { name: 'Vivid Hemorphite', bonusMultiplier: 1.05, typeId: 17444 },
      { name: 'Radiant Hemorphite', bonusMultiplier: 1.1, typeId: 17445 },
      { name: 'Scintillating Hemorphite', bonusMultiplier: 1.15, typeId: 46680 },
    ],
  },
  {
    baseName: 'Hedbergite',
    category: 'asteroid',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 3.0,
    compressedVolume: 0.03,
    baseYields: { Pyerite: 450, Isogen: 120, Zydrine: 3 },
    variants: [
      { name: 'Hedbergite', bonusMultiplier: 1.0, typeId: 21 },
      { name: 'Vitric Hedbergite', bonusMultiplier: 1.05, typeId: 17440 },
      { name: 'Glazed Hedbergite', bonusMultiplier: 1.1, typeId: 17441 },
      { name: 'Lustrous Hedbergite', bonusMultiplier: 1.15, typeId: 46679 },
    ],
  },
  {
    baseName: 'Gneiss',
    category: 'asteroid',
    skillGroup: 'variegated',
    batchSize: 100,
    unitVolume: 5.0,
    compressedVolume: 0.05,
    baseYields: { Pyerite: 2000, Mexallon: 1500, Isogen: 800 },
    variants: [
      { name: 'Gneiss', bonusMultiplier: 1.0, typeId: 1229 },
      { name: 'Iridescent Gneiss', bonusMultiplier: 1.05, typeId: 17865 },
      { name: 'Prismatic Gneiss', bonusMultiplier: 1.1, typeId: 17866 },
      { name: 'Brilliant Gneiss', bonusMultiplier: 1.15, typeId: 46678 },
    ],
  },
  {
    baseName: 'Dark Ochre',
    category: 'asteroid',
    skillGroup: 'variegated',
    batchSize: 100,
    unitVolume: 8.0,
    compressedVolume: 0.08,
    baseYields: { Tritanium: 1360, Mexallon: 1200, Nocxium: 320 },
    variants: [
      { name: 'Dark Ochre', bonusMultiplier: 1.0, typeId: 1232 },
      { name: 'Onyx Ochre', bonusMultiplier: 1.05, typeId: 17436 },
      { name: 'Obsidian Ochre', bonusMultiplier: 1.1, typeId: 17437 },
      { name: 'Jet Ochre', bonusMultiplier: 1.15, typeId: 46675 },
    ],
  },
  {
    baseName: 'Crokite',
    category: 'asteroid',
    skillGroup: 'variegated',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Tritanium: 800, Pyerite: 2000, Nocxium: 800 },
    variants: [
      { name: 'Crokite', bonusMultiplier: 1.0, typeId: 1225 },
      { name: 'Sharp Crokite', bonusMultiplier: 1.05, typeId: 17432 },
      { name: 'Crystalline Crokite', bonusMultiplier: 1.1, typeId: 17433 },
      { name: 'Pellucid Crokite', bonusMultiplier: 1.15, typeId: 46677 },
    ],
  },
  {
    baseName: 'Spodumain',
    category: 'asteroid',
    skillGroup: 'complex',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Tritanium: 48000, Pyerite: 1000, Isogen: 160, Nocxium: 80, Megacyte: 40 },
    variants: [
      { name: 'Spodumain', bonusMultiplier: 1.0, typeId: 19 },
      { name: 'Bright Spodumain', bonusMultiplier: 1.05, typeId: 17466 },
      { name: 'Gleaming Spodumain', bonusMultiplier: 1.1, typeId: 17467 },
      { name: 'Dazzling Spodumain', bonusMultiplier: 1.15, typeId: 46688 },
    ],
  },
  {
    baseName: 'Bistot',
    category: 'asteroid',
    skillGroup: 'complex',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Pyerite: 3200, Zydrine: 160, Megacyte: 120 },
    variants: [
      { name: 'Bistot', bonusMultiplier: 1.0, typeId: 1223 },
      { name: 'Triclinic Bistot', bonusMultiplier: 1.05, typeId: 17428 },
      { name: 'Monoclinic Bistot', bonusMultiplier: 1.1, typeId: 17429 },
      { name: 'Cubic Bistot', bonusMultiplier: 1.15, typeId: 46676 },
    ],
  },
  {
    baseName: 'Arkonor',
    category: 'asteroid',
    skillGroup: 'complex',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Tritanium: 3200, Mexallon: 1200, Zydrine: 120, Megacyte: 120 },
    variants: [
      { name: 'Arkonor', bonusMultiplier: 1.0, typeId: 22 },
      { name: 'Crimson Arkonor', bonusMultiplier: 1.05, typeId: 17425 },
      { name: 'Prime Arkonor', bonusMultiplier: 1.1, typeId: 17426 },
      { name: 'Flawless Arkonor', bonusMultiplier: 1.15, typeId: 46674 },
    ],
  },
  {
    baseName: 'Mercoxit',
    category: 'asteroid',
    skillGroup: 'mercoxit',
    batchSize: 100,
    unitVolume: 40.0,
    compressedVolume: 0.4,
    baseYields: { Morphite: 140 },
    variants: [
      { name: 'Mercoxit', bonusMultiplier: 1.0, typeId: 11396 },
      { name: 'Magma Mercoxit', bonusMultiplier: 1.05, typeId: 17869 },
      { name: 'Vitreous Mercoxit', bonusMultiplier: 1.1, typeId: 17870 },
    ],
  },

  // ==================== EQUINOX / REVENANT ORES ====================
  {
    baseName: 'Mordunium',
    category: 'equinox',
    skillGroup: 'simple',
    batchSize: 100,
    unitVolume: 0.1,
    compressedVolume: 0.001,
    baseYields: { Pyerite: 97 },
    variants: [
      { name: 'Mordunium', bonusMultiplier: 1.0 },
      { name: 'Plum Mordunium', bonusMultiplier: 1.05 },
      { name: 'Prize Mordunium', bonusMultiplier: 1.1 },
      { name: 'Plunder Mordunium', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Kylixium',
    category: 'equinox',
    skillGroup: 'variegated',
    batchSize: 100,
    unitVolume: 1.2,
    compressedVolume: 0.012,
    baseYields: { Tritanium: 300, Pyerite: 200, Mexallon: 550 },
    variants: [
      { name: 'Kylixium', bonusMultiplier: 1.0 },
      { name: 'Kaolin Kylixium', bonusMultiplier: 1.05 },
      { name: 'argil Kylixium', bonusMultiplier: 1.1 },
      { name: 'Argil Kylixium', bonusMultiplier: 1.1 },
      { name: 'Adobe Kylixium', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Griemeer',
    category: 'equinox',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 0.8,
    compressedVolume: 0.008,
    baseYields: { Tritanium: 288, Isogen: 92 },
    variants: [
      { name: 'Griemeer', bonusMultiplier: 1.0 },
      { name: 'Clear Griemeer', bonusMultiplier: 1.05 },
      { name: 'Inky Griemeer', bonusMultiplier: 1.1 },
      { name: 'Opaque Griemeer', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Nocxite',
    category: 'equinox',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 4.0,
    compressedVolume: 0.04,
    baseYields: { Tritanium: 900, Pyerite: 150, Nocxium: 105 },
    variants: [
      { name: 'Nocxite', bonusMultiplier: 1.0 },
      { name: 'Fringe Nocxite', bonusMultiplier: 1.05 },
      { name: 'Hint Nocxite', bonusMultiplier: 1.1 },
      { name: 'Shade Nocxite', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Hezorime',
    category: 'equinox',
    skillGroup: 'complex',
    batchSize: 100,
    unitVolume: 5.0,
    compressedVolume: 0.05,
    baseYields: { Tritanium: 2000, Isogen: 120, Zydrine: 60 },
    variants: [
      { name: 'Hezorime', bonusMultiplier: 1.0 },
      { name: 'Dull Hezorime', bonusMultiplier: 1.05 },
      { name: 'Serrated Hezorime', bonusMultiplier: 1.1 },
      { name: 'Sharp Hezorime', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Ueganite',
    category: 'equinox',
    skillGroup: 'complex',
    batchSize: 100,
    unitVolume: 5.0,
    compressedVolume: 0.05,
    baseYields: { Tritanium: 800, Megacyte: 40 },
    variants: [
      { name: 'Ueganite', bonusMultiplier: 1.0 },
      { name: 'Stormy Ueganite', bonusMultiplier: 1.05 },
      { name: 'Foggy Ueganite', bonusMultiplier: 1.1 },
      { name: 'Overcast Ueganite', bonusMultiplier: 1.15 },
    ],
  },

  // ==================== A0 / BORDER & ABYSSAL ORES ====================
  {
    baseName: 'Ytirium',
    category: 'a0_abyssal',
    skillGroup: 'coherent',
    batchSize: 100,
    unitVolume: 0.6,
    compressedVolume: 0.006,
    baseYields: { Isogen: 240 },
    variants: [
      { name: 'Ytirium', bonusMultiplier: 1.0 },
      { name: 'Bootleg Ytirium', bonusMultiplier: 1.05 },
      { name: 'Firewater Ytirium', bonusMultiplier: 1.1 },
      { name: 'Moonshine Ytirium', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Eifyrium',
    category: 'a0_abyssal',
    skillGroup: 'complex',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Zydrine: 266 },
    variants: [
      { name: 'Eifyrium', bonusMultiplier: 1.0 },
      { name: 'Doped Eifyrium', bonusMultiplier: 1.05 },
      { name: 'Boosted Eifyrium', bonusMultiplier: 1.1 },
      { name: 'Augmented Eifyrium', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Ducinium',
    category: 'a0_abyssal',
    skillGroup: 'complex',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Megacyte: 170 },
    variants: [
      { name: 'Ducinium', bonusMultiplier: 1.0 },
      { name: 'Noble Ducinium', bonusMultiplier: 1.05 },
      { name: 'Royal Ducinium', bonusMultiplier: 1.1 },
      { name: 'Imperial Ducinium', bonusMultiplier: 1.15 },
    ],
  },
  {
    baseName: 'Bezdnacine',
    category: 'a0_abyssal',
    skillGroup: 'abyssal',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Tritanium: 40000, Isogen: 4800, Megacyte: 128 },
    variants: [
      { name: 'Bezdnacine', bonusMultiplier: 1.0, typeId: 52316 },
      { name: 'Abyssal Bezdnacine', bonusMultiplier: 1.05 },
      { name: 'Hadal Bezdnacine', bonusMultiplier: 1.1 },
    ],
  },
  {
    baseName: 'Rakovene',
    category: 'a0_abyssal',
    skillGroup: 'abyssal',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Tritanium: 40000, Isogen: 3200, Zydrine: 200 },
    variants: [
      { name: 'Rakovene', bonusMultiplier: 1.0, typeId: 52315 },
      { name: 'Abyssal Rakovene', bonusMultiplier: 1.05 },
      { name: 'Hadal Rakovene', bonusMultiplier: 1.1 },
    ],
  },
  {
    baseName: 'Talassonite',
    category: 'a0_abyssal',
    skillGroup: 'abyssal',
    batchSize: 100,
    unitVolume: 16.0,
    compressedVolume: 0.16,
    baseYields: { Tritanium: 40000, Nocxium: 960, Megacyte: 32 },
    variants: [
      { name: 'Talassonite', bonusMultiplier: 1.0, typeId: 52306 },
      { name: 'Abyssal Talassonite', bonusMultiplier: 1.05 },
      { name: 'Hadal Talassonite', bonusMultiplier: 1.1 },
    ],
  },

  // ==================== MOON ORES (R4–R64) ====================
  // R4 Ubiquitous
  {
    baseName: 'Zeolites',
    category: 'moon',
    skillGroup: 'moon_r4',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Pyerite: 8000, Mexallon: 400, 'Atmospheric Gases': 65 },
    variants: [
      { name: 'Zeolites', bonusMultiplier: 1.0, typeId: 45490 },
      { name: 'Brimful Zeolites', bonusMultiplier: 1.15, typeId: 46280 },
      { name: 'Glistening Zeolites', bonusMultiplier: 2.0, typeId: 46281 },
    ],
  },
  {
    baseName: 'Sylvite',
    category: 'moon',
    skillGroup: 'moon_r4',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Pyerite: 4000, Mexallon: 400, 'Evaporite Deposits': 65 },
    variants: [
      { name: 'Sylvite', bonusMultiplier: 1.0, typeId: 45491 },
      { name: 'Brimful Sylvite', bonusMultiplier: 1.15, typeId: 46282 },
      { name: 'Glistening Sylvite', bonusMultiplier: 2.0, typeId: 46283 },
    ],
  },
  {
    baseName: 'Bitumens',
    category: 'moon',
    skillGroup: 'moon_r4',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Pyerite: 6000, Mexallon: 400, Hydrocarbons: 65 },
    variants: [
      { name: 'Bitumens', bonusMultiplier: 1.0, typeId: 45492 },
      { name: 'Brimful Bitumens', bonusMultiplier: 1.15, typeId: 46284 },
      { name: 'Glistening Bitumens', bonusMultiplier: 2.0, typeId: 46285 },
    ],
  },
  {
    baseName: 'Coesite',
    category: 'moon',
    skillGroup: 'moon_r4',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Pyerite: 2000, Mexallon: 400, Silicates: 65 },
    variants: [
      { name: 'Coesite', bonusMultiplier: 1.0, typeId: 45493 },
      { name: 'Brimful Coesite', bonusMultiplier: 1.15, typeId: 46286 },
      { name: 'Glistening Coesite', bonusMultiplier: 2.0, typeId: 46287 },
    ],
  },

  // R8 Common
  {
    baseName: 'Cobaltite',
    category: 'moon',
    skillGroup: 'moon_r8',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Cobalt: 40 },
    variants: [
      { name: 'Cobaltite', bonusMultiplier: 1.0, typeId: 45494 },
      { name: 'Copious Cobaltite', bonusMultiplier: 1.15, typeId: 46288 },
      { name: 'Twinkling Cobaltite', bonusMultiplier: 2.0, typeId: 46289 },
    ],
  },
  {
    baseName: 'Euxenite',
    category: 'moon',
    skillGroup: 'moon_r8',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Scandium: 40 },
    variants: [
      { name: 'Euxenite', bonusMultiplier: 1.0, typeId: 45495 },
      { name: 'Copious Euxenite', bonusMultiplier: 1.15, typeId: 46290 },
      { name: 'Twinkling Euxenite', bonusMultiplier: 2.0, typeId: 46291 },
    ],
  },
  {
    baseName: 'Titanite',
    category: 'moon',
    skillGroup: 'moon_r8',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Titanium: 40 },
    variants: [
      { name: 'Titanite', bonusMultiplier: 1.0, typeId: 45496 },
      { name: 'Copious Titanite', bonusMultiplier: 1.15, typeId: 46292 },
      { name: 'Twinkling Titanite', bonusMultiplier: 2.0, typeId: 46293 },
    ],
  },
  {
    baseName: 'Scheelite',
    category: 'moon',
    skillGroup: 'moon_r8',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Tungsten: 40 },
    variants: [
      { name: 'Scheelite', bonusMultiplier: 1.0, typeId: 45497 },
      { name: 'Copious Scheelite', bonusMultiplier: 1.15, typeId: 46294 },
      { name: 'Twinkling Scheelite', bonusMultiplier: 2.0, typeId: 46295 },
    ],
  },

  // R16 Uncommon
  {
    baseName: 'Otavite',
    category: 'moon',
    skillGroup: 'moon_r16',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Cadmium: 40, 'Atmospheric Gases': 10 },
    variants: [
      { name: 'Otavite', bonusMultiplier: 1.0, typeId: 45498 },
      { name: 'Lavish Otavite', bonusMultiplier: 1.15, typeId: 46296 },
      { name: 'Shimmering Otavite', bonusMultiplier: 2.0, typeId: 46297 },
    ],
  },
  {
    baseName: 'Sperrylite',
    category: 'moon',
    skillGroup: 'moon_r16',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Platinum: 40, 'Evaporite Deposits': 10 },
    variants: [
      { name: 'Sperrylite', bonusMultiplier: 1.0, typeId: 45499 },
      { name: 'Lavish Sperrylite', bonusMultiplier: 1.15, typeId: 46298 },
      { name: 'Shimmering Sperrylite', bonusMultiplier: 2.0, typeId: 46299 },
    ],
  },
  {
    baseName: 'Vanadinite',
    category: 'moon',
    skillGroup: 'moon_r16',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Vanadium: 40, Silicates: 10 },
    variants: [
      { name: 'Vanadinite', bonusMultiplier: 1.0, typeId: 45500 },
      { name: 'Lavish Vanadinite', bonusMultiplier: 1.15, typeId: 46300 },
      { name: 'Shimmering Vanadinite', bonusMultiplier: 2.0, typeId: 46301 },
    ],
  },
  {
    baseName: 'Chromite',
    category: 'moon',
    skillGroup: 'moon_r16',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Chromium: 40, Hydrocarbons: 10 },
    variants: [
      { name: 'Chromite', bonusMultiplier: 1.0, typeId: 45501 },
      { name: 'Lavish Chromite', bonusMultiplier: 1.15, typeId: 46302 },
      { name: 'Shimmering Chromite', bonusMultiplier: 2.0, typeId: 46303 },
    ],
  },

  // R32 Rare
  {
    baseName: 'Carnotite',
    category: 'moon',
    skillGroup: 'moon_r32',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Technetium: 100, Cobalt: 20, 'Atmospheric Gases': 30 },
    variants: [
      { name: 'Carnotite', bonusMultiplier: 1.0, typeId: 45502 },
      { name: 'Replete Carnotite', bonusMultiplier: 1.15, typeId: 46304 },
      { name: 'Glowing Carnotite', bonusMultiplier: 2.0, typeId: 46305 },
    ],
  },
  {
    baseName: 'Zircon',
    category: 'moon',
    skillGroup: 'moon_r32',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Hafnium: 100, Titanium: 20, Silicates: 30 },
    variants: [
      { name: 'Zircon', bonusMultiplier: 1.0, typeId: 45503 },
      { name: 'Replete Zircon', bonusMultiplier: 1.15, typeId: 46306 },
      { name: 'Glowing Zircon', bonusMultiplier: 2.0, typeId: 46307 },
    ],
  },
  {
    baseName: 'Pollucite',
    category: 'moon',
    skillGroup: 'moon_r32',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Caesium: 100, Scandium: 20, Hydrocarbons: 30 },
    variants: [
      { name: 'Pollucite', bonusMultiplier: 1.0, typeId: 45504 },
      { name: 'Replete Pollucite', bonusMultiplier: 1.15, typeId: 46308 },
      { name: 'Glowing Pollucite', bonusMultiplier: 2.0, typeId: 46309 },
    ],
  },
  {
    baseName: 'Cinnabar',
    category: 'moon',
    skillGroup: 'moon_r32',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Mercury: 100, Tungsten: 20, 'Evaporite Deposits': 30 },
    variants: [
      { name: 'Cinnabar', bonusMultiplier: 1.0, typeId: 45506 },
      { name: 'Replete Cinnabar', bonusMultiplier: 1.15, typeId: 46310 },
      { name: 'Glowing Cinnabar', bonusMultiplier: 2.0, typeId: 46311 },
    ],
  },

  // R64 Exceptional
  {
    baseName: 'Xenotime',
    category: 'moon',
    skillGroup: 'moon_r64',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Dysprosium: 22, Vanadium: 10, Cobalt: 20, 'Atmospheric Gases': 20 },
    variants: [
      { name: 'Xenotime', bonusMultiplier: 1.0, typeId: 45510 },
      { name: 'Bountiful Xenotime', bonusMultiplier: 1.15, typeId: 46312 },
      { name: 'Shining Xenotime', bonusMultiplier: 2.0, typeId: 46313 },
    ],
  },
  {
    baseName: 'Monazite',
    category: 'moon',
    skillGroup: 'moon_r64',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Neodymium: 22, Chromium: 10, Tungsten: 20, 'Evaporite Deposits': 20 },
    variants: [
      { name: 'Monazite', bonusMultiplier: 1.0, typeId: 45511 },
      { name: 'Bountiful Monazite', bonusMultiplier: 1.15, typeId: 46314 },
      { name: 'Shining Monazite', bonusMultiplier: 2.0, typeId: 46315 },
    ],
  },
  {
    baseName: 'Loparite',
    category: 'moon',
    skillGroup: 'moon_r64',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Promethium: 22, Platinum: 10, Scandium: 20, Hydrocarbons: 20 },
    variants: [
      { name: 'Loparite', bonusMultiplier: 1.0, typeId: 45512 },
      { name: 'Bountiful Loparite', bonusMultiplier: 1.15, typeId: 46316 },
      { name: 'Shining Loparite', bonusMultiplier: 2.0, typeId: 46317 },
    ],
  },
  {
    baseName: 'Ytterbite',
    category: 'moon',
    skillGroup: 'moon_r64',
    batchSize: 100,
    unitVolume: 10.0,
    compressedVolume: 0.1,
    baseYields: { Thulium: 22, Cadmium: 10, Titanium: 20, Silicates: 20 },
    variants: [
      { name: 'Ytterbite', bonusMultiplier: 1.0, typeId: 45513 },
      { name: 'Bountiful Ytterbite', bonusMultiplier: 1.15, typeId: 46318 },
      { name: 'Shining Ytterbite', bonusMultiplier: 2.0, typeId: 46319 },
    ],
  },

  // ==================== ICE ORES (batch size 1, 1000 m³ raw / 100 m³ compressed) ====================
  {
    baseName: 'Blue Ice',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 69, 'Liquid Ozone': 35, 'Strontium Clathrates': 1, 'Helium Isotopes': 414 },
    variants: [{ name: 'Blue Ice', bonusMultiplier: 1.0, typeId: 16264 }],
  },
  {
    baseName: 'Thick Blue Ice',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 104, 'Liquid Ozone': 55, 'Strontium Clathrates': 1, 'Helium Isotopes': 483 },
    variants: [{ name: 'Thick Blue Ice', bonusMultiplier: 1.0, typeId: 17975 }],
  },
  {
    baseName: 'Clear Icicle',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 69, 'Liquid Ozone': 35, 'Strontium Clathrates': 1, 'Oxygen Isotopes': 414 },
    variants: [{ name: 'Clear Icicle', bonusMultiplier: 1.0, typeId: 16262 }],
  },
  {
    baseName: 'Enriched Clear Icicle',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 104, 'Liquid Ozone': 55, 'Strontium Clathrates': 1, 'Oxygen Isotopes': 483 },
    variants: [{ name: 'Enriched Clear Icicle', bonusMultiplier: 1.0, typeId: 17978 }],
  },
  {
    baseName: 'Glacial Mass',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 69, 'Liquid Ozone': 35, 'Strontium Clathrates': 1, 'Hydrogen Isotopes': 414 },
    variants: [{ name: 'Glacial Mass', bonusMultiplier: 1.0, typeId: 16263 }],
  },
  {
    baseName: 'Smooth Glacial Mass',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 104, 'Liquid Ozone': 55, 'Strontium Clathrates': 1, 'Hydrogen Isotopes': 483 },
    variants: [{ name: 'Smooth Glacial Mass', bonusMultiplier: 1.0, typeId: 17977 }],
  },
  {
    baseName: 'White Glaze',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 69, 'Liquid Ozone': 35, 'Strontium Clathrates': 1, 'Nitrogen Isotopes': 414 },
    variants: [{ name: 'White Glaze', bonusMultiplier: 1.0, typeId: 16265 }],
  },
  {
    baseName: 'Pristine White Glaze',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 104, 'Liquid Ozone': 55, 'Strontium Clathrates': 1, 'Nitrogen Isotopes': 483 },
    variants: [{ name: 'Pristine White Glaze', bonusMultiplier: 1.0, typeId: 17976 }],
  },
  {
    baseName: 'Glare Crust',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 1381, 'Liquid Ozone': 691, 'Strontium Clathrates': 35 },
    variants: [{ name: 'Glare Crust', bonusMultiplier: 1.0, typeId: 16266 }],
  },
  {
    baseName: 'Dark Glitter',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 691, 'Liquid Ozone': 1381, 'Strontium Clathrates': 69 },
    variants: [{ name: 'Dark Glitter', bonusMultiplier: 1.0, typeId: 16267 }],
  },
  {
    baseName: 'Gelidus',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 345, 'Liquid Ozone': 691, 'Strontium Clathrates': 104 },
    variants: [{ name: 'Gelidus', bonusMultiplier: 1.0, typeId: 16268 }],
  },
  {
    baseName: 'Krystallos',
    category: 'ice',
    skillGroup: 'ice',
    batchSize: 1,
    unitVolume: 1000,
    compressedVolume: 100,
    baseYields: { 'Heavy Water': 173, 'Liquid Ozone': 691, 'Strontium Clathrates': 173 },
    variants: [{ name: 'Krystallos', bonusMultiplier: 1.0, typeId: 16269 }],
  },
];

function buildCatalog(): {
  items: RefineryCatalogItem[];
  byLowerName: Map<string, RefineryCatalogItem>;
} {
  const items: RefineryCatalogItem[] = [];
  const byLowerName = new Map<string, RefineryCatalogItem>();

  for (const spec of BASE_ORES) {
    for (const variant of spec.variants) {
      const bonusPct = Math.round((variant.bonusMultiplier - 1) * 100);
      const yieldsPerBatch: Record<string, number> = {};
      for (const [mat, qty] of Object.entries(spec.baseYields)) {
        yieldsPerBatch[mat] = Math.round(qty * variant.bonusMultiplier);
      }

      const rawKey = variant.name.toLowerCase();
      if (!byLowerName.has(rawKey)) {
        const rawItem: RefineryCatalogItem = {
          name: variant.name,
          baseName: spec.baseName,
          typeId: variant.typeId ?? null,
          category: spec.category,
          skillGroup: spec.skillGroup,
          isCompressed: false,
          bonusPct,
          batchSize: spec.batchSize,
          unitVolume: spec.unitVolume,
          yieldsPerBatch,
        };
        items.push(rawItem);
        byLowerName.set(rawKey, rawItem);
      }

      const compName = `Compressed ${variant.name}`;
      const compKey = compName.toLowerCase();
      if (!byLowerName.has(compKey)) {
        const compItem: RefineryCatalogItem = {
          name: compName,
          baseName: spec.baseName,
          typeId: null, // Resolved via ESI / DB (exact compressed typeId)
          category: spec.category,
          skillGroup: spec.skillGroup,
          isCompressed: true,
          bonusPct,
          batchSize: spec.batchSize,
          unitVolume: spec.compressedVolume,
          yieldsPerBatch,
        };
        items.push(compItem);
        byLowerName.set(compKey, compItem);
      }
    }
  }

  return { items, byLowerName };
}

const built = buildCatalog();

export const REFINERY_CATALOG: readonly RefineryCatalogItem[] = built.items;
export const REFINERY_CATALOG_BY_NAME: ReadonlyMap<string, RefineryCatalogItem> = built.byLowerName;

/**
 * Looks up a mining ore/ice item (raw or compressed) by EVE item name,
 * ignoring leading/trailing whitespace and case differences.
 */
export function findRefineryItemByName(rawName: string): RefineryCatalogItem | null {
  const cleaned = rawName.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const direct = REFINERY_CATALOG_BY_NAME.get(cleaned.toLowerCase());
  if (direct) return direct;
  // Support "Batch Compressed ..." fallback
  if (cleaned.toLowerCase().startsWith('batch compressed ')) {
    const alt = `Compressed ${cleaned.slice('batch compressed '.length).trim()}`;
    return REFINERY_CATALOG_BY_NAME.get(alt.toLowerCase()) ?? null;
  }
  return null;
}

/**
 * Returns the Compressed counterpart of an uncompressed ore/ice item (or vice versa).
 */
export function toggleCompressedCatalogItem(item: RefineryCatalogItem): RefineryCatalogItem {
  const targetName = item.isCompressed
    ? item.name.replace(/^Compressed\s+/i, '')
    : `Compressed ${item.name}`;
  return findRefineryItemByName(targetName) ?? item;
}
