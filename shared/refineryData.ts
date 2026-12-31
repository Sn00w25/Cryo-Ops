/**
 * EVE Online Mining & Reprocessing Catalog — sourced directly from CCP's official
 * Tranquility Static Data Export (JSONL SDE).
 *
 * All ore/ice/moon types, typeIDs, batch (portion) sizes, volumes, compressed pairings,
 * reprocessing skill groups, and per-batch material outputs are generated verbatim from
 * CCP's SDE tables (`types.jsonl`, `groups.jsonl`, `typeMaterials.jsonl`, `typeDogma.jsonl`,
 * `compressibleTypes.jsonl`) via `npm run sync:sde`.
 */

import {
  REFINERY_COMPRESSED_PAIR_BY_TYPE_ID,
  REFINERY_SDE_ITEMS,
  REFINERY_SDE_MATERIALS,
  REFINERY_SDE_META,
} from './refinerySdeCatalog.ts';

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

export interface RefineryCatalogItem {
  name: string;
  baseName: string;
  typeId: number | null;
  category: RefineryOreCategory;
  skillGroup: RefinerySkillGroup;
  isCompressed: boolean;
  bonusPct: number; // -50, 0, 5, 10, 15, 100
  batchSize: number;
  unitVolume: number;
  /** Exact CCP SDE yields per batch at 100% reprocessing efficiency (material name -> units). */
  yieldsPerBatch: Record<string, number>;
}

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
  a0_abyssal: 'A0-, Abyssal- & Spezial-Erze',
  moon: 'Moon-Ores (R4–R64)',
  ice: 'Eis',
};

export { REFINERY_SDE_META };

export const REFINERY_MATERIALS: readonly RefineryMaterialDef[] = REFINERY_SDE_MATERIALS;

export const REFINERY_MATERIALS_BY_NAME: ReadonlyMap<string, RefineryMaterialDef> = new Map(
  REFINERY_MATERIALS.map((m) => [m.name, m]),
);

export const REFINERY_CATALOG: readonly RefineryCatalogItem[] = REFINERY_SDE_ITEMS;

export const REFINERY_CATALOG_BY_NAME: ReadonlyMap<string, RefineryCatalogItem> = new Map(
  REFINERY_CATALOG.map((item) => [item.name.toLowerCase(), item]),
);

export const REFINERY_CATALOG_BY_TYPE_ID: ReadonlyMap<number, RefineryCatalogItem> = new Map(
  REFINERY_CATALOG.filter((item): item is RefineryCatalogItem & { typeId: number } => item.typeId != null).map(
    (item) => [item.typeId, item],
  ),
);

/**
 * Legacy pre-Grade EVE ore/ice variant names -> current official CCP SDE item names.
 * Ensures older mining logs and pasted inventories still resolve to exact SDE entries.
 */
const LEGACY_ORE_ALIASES: Readonly<Record<string, string>> = {
  // Veldspar
  'concentrated veldspar': 'Veldspar II-Grade',
  'dense veldspar': 'Veldspar III-Grade',
  'stable veldspar': 'Veldspar IV-Grade',
  // Scordite
  'condensed scordite': 'Scordite II-Grade',
  'massive scordite': 'Scordite III-Grade',
  'glossy scordite': 'Scordite IV-Grade',
  // Pyroxeres
  'solid pyroxeres': 'Pyroxeres II-Grade',
  'viscous pyroxeres': 'Pyroxeres III-Grade',
  'opulent pyroxeres': 'Pyroxeres IV-Grade',
  // Plagioclase
  'azure plagioclase': 'Plagioclase II-Grade',
  'rich plagioclase': 'Plagioclase III-Grade',
  'sparkling plagioclase': 'Plagioclase IV-Grade',
  // Omber
  'silvery omber': 'Omber II-Grade',
  'golden omber': 'Omber III-Grade',
  'platinoid omber': 'Omber IV-Grade',
  // Kernite
  'luminous kernite': 'Kernite II-Grade',
  'fiery kernite': 'Kernite III-Grade',
  'resplendant kernite': 'Kernite IV-Grade',
  'resplendent kernite': 'Kernite IV-Grade',
  // Jaspet
  'pure jaspet': 'Jaspet II-Grade',
  'pristine jaspet': 'Jaspet III-Grade',
  'immaculate jaspet': 'Jaspet IV-Grade',
  // Hemorphite
  'vivid hemorphite': 'Hemorphite II-Grade',
  'radiant hemorphite': 'Hemorphite III-Grade',
  'scintillating hemorphite': 'Hemorphite IV-Grade',
  // Hedbergite
  'vitric hedbergite': 'Hedbergite II-Grade',
  'glazed hedbergite': 'Hedbergite III-Grade',
  'lustrous hedbergite': 'Hedbergite IV-Grade',
  // Gneiss
  'iridescent gneiss': 'Gneiss II-Grade',
  'prismatic gneiss': 'Gneiss III-Grade',
  'brilliant gneiss': 'Gneiss IV-Grade',
  // Dark Ochre
  'onyx ochre': 'Dark Ochre II-Grade',
  'obsidian ochre': 'Dark Ochre III-Grade',
  'jet ochre': 'Dark Ochre IV-Grade',
  // Crokite
  'sharp crokite': 'Crokite II-Grade',
  'crystalline crokite': 'Crokite III-Grade',
  'pellucid crokite': 'Crokite IV-Grade',
  // Bistot
  'triclinic bistot': 'Bistot II-Grade',
  'monoclinic bistot': 'Bistot III-Grade',
  'cubic bistot': 'Bistot IV-Grade',
  // Arkonor
  'crimson arkonor': 'Arkonor II-Grade',
  'prime arkonor': 'Arkonor III-Grade',
  'flawless arkonor': 'Arkonor IV-Grade',
  // Spodumain
  'bright spodumain': 'Spodumain II-Grade',
  'gleaming spodumain': 'Spodumain III-Grade',
  'dazzling spodumain': 'Spodumain IV-Grade',
  // Mercoxit
  'magma mercoxit': 'Mercoxit II-Grade',
  'vitreous mercoxit': 'Mercoxit III-Grade',
  // Abyssal
  'abyssal talassonite': 'Talassonite II-Grade',
  'hadal talassonite': 'Talassonite III-Grade',
  'abyssal rakovene': 'Rakovene II-Grade',
  'hadal rakovene': 'Rakovene III-Grade',
  'abyssal bezdnacine': 'Bezdnacine II-Grade',
  'hadal bezdnacine': 'Bezdnacine III-Grade',
  // A0 / Border
  'plum mordunium': 'Mordunium II-Grade',
  'prize mordunium': 'Mordunium III-Grade',
  'plunder mordunium': 'Mordunium IV-Grade',
  'booty ytirium': 'Ytirium II-Grade',
  'jet ytirium': 'Ytirium III-Grade',
  'bounty ytirium': 'Ytirium IV-Grade',
  'augmented eifyrium': 'Eifyrium II-Grade',
  'boosted eifyrium': 'Eifyrium III-Grade',
  'doping eifyrium': 'Eifyrium IV-Grade',
  'noble ducinium': 'Ducinium II-Grade',
  'royal ducinium': 'Ducinium III-Grade',
  'imperial ducinium': 'Ducinium IV-Grade',
  // Equinox
  'kaolin kylixium': 'Kylixium II-Grade',
  'argil kylixium': 'Kylixium III-Grade',
  'marl kylixium': 'Kylixium IV-Grade',
  'fringe nocxite': 'Nocxite II-Grade',
  'halo nocxite': 'Nocxite III-Grade',
  'corona nocxite': 'Nocxite IV-Grade',
  'overgrown ueganite': 'Ueganite II-Grade',
  'stormy ueganite': 'Ueganite III-Grade',
  'tempestuous ueganite': 'Ueganite IV-Grade',
  'dull hezorime': 'Hezorime II-Grade',
  'sullen hezorime': 'Hezorime III-Grade',
  'gloomy hezorime': 'Hezorime IV-Grade',
  'clear griemeer': 'Griemeer II-Grade',
  'insipid griemeer': 'Griemeer III-Grade',
  'limpid griemeer': 'Griemeer IV-Grade',
  // Ice
  'thick blue ice': 'Blue Ice IV-Grade',
  'enriched clear icicle': 'Clear Icicle IV-Grade',
  'smooth glacial mass': 'Glacial Mass IV-Grade',
  'pristine white glaze': 'White Glaze IV-Grade',
};

/**
 * Looks up a mining ore/ice/moon item (raw or compressed) by EVE item name,
 * ignoring leading/trailing whitespace and case differences, and resolving
 * legacy pre-Grade names to their exact official CCP SDE counterparts.
 */
export function findRefineryItemByName(rawName: string): RefineryCatalogItem | null {
  const cleaned = rawName.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  const direct = REFINERY_CATALOG_BY_NAME.get(lower);
  if (direct) return direct;

  // Support "Batch Compressed ..." fallback
  if (lower.startsWith('batch compressed ')) {
    const rest = cleaned.slice('batch compressed '.length).trim();
    return findRefineryItemByName(`Compressed ${rest}`);
  }

  // Legacy pre-Grade alias fallback (both raw and Compressed)
  const isCompressed = lower.startsWith('compressed ');
  const baseLookup = isCompressed ? lower.slice('compressed '.length).trim() : lower;
  const mapped = LEGACY_ORE_ALIASES[baseLookup];
  if (mapped) {
    const canonicalName = isCompressed ? `Compressed ${mapped}` : mapped;
    return REFINERY_CATALOG_BY_NAME.get(canonicalName.toLowerCase()) ?? null;
  }

  return null;
}

/**
 * Returns the Compressed counterpart of an uncompressed ore/ice item (or vice versa),
 * using CCP's official SDE `compressibleTypes` pairing first with name fallback.
 */
export function toggleCompressedCatalogItem(item: RefineryCatalogItem): RefineryCatalogItem {
  if (item.typeId != null) {
    const pairedId = REFINERY_COMPRESSED_PAIR_BY_TYPE_ID[item.typeId];
    if (pairedId != null) {
      const paired = REFINERY_CATALOG_BY_TYPE_ID.get(pairedId);
      if (paired) return paired;
    }
  }
  const targetName = item.isCompressed
    ? item.name.replace(/^Compressed\s+/i, '')
    : `Compressed ${item.name}`;
  return findRefineryItemByName(targetName) ?? item;
}
