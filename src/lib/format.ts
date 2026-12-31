import type { LootEntry, SessionItemPrice } from '../../shared/types.ts';

const nfInt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nfDec2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatNumber(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return nfInt.format(Math.round(value));
}

export function formatIsk(value: number | null | undefined, withDecimals = false): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${withDecimals ? nfDec2.format(value) : nfInt.format(Math.round(value))} ISK`;
}

export function formatIskCompact(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${nfDec2.format(value / 1_000_000_000)} B`;
  if (abs >= 1_000_000) return `${nfDec2.format(value / 1_000_000)} M`;
  if (abs >= 1_000) return `${nfDec2.format(value / 1_000)} K`;
  return nfDec2.format(value);
}

export function formatIskCompactWithUnit(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${nfDec2.format(value / 1_000_000_000)} B ISK`;
  if (abs >= 1_000_000) return `${nfDec2.format(value / 1_000_000)} M ISK`;
  if (abs >= 1_000) return `${nfDec2.format(value / 1_000)} K ISK`;
  return `${nfInt.format(Math.round(value))} ISK`;
}

export const formatIskShort = formatIskCompact;

export function formatVolumeM3(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) return `${nfInt.format(Math.round(value))} m³`;
  if (abs >= 10) return `${value.toLocaleString('de-DE', { maximumFractionDigits: 1 })} m³`;
  if (abs >= 0.01) return `${nfDec2.format(value)} m³`;
  if (abs === 0) return '0 m³';
  return `${value.toLocaleString('de-DE', { maximumFractionDigits: 4 })} m³`;
}

export function formatDurationSeconds(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || !Number.isFinite(totalSeconds) || totalSeconds < 0) return '—';
  const sec = Math.round(totalSeconds);
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  return `${secs}s`;
}

export function formatPct(value: number | null | undefined, signed = false): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = signed && value > 0.05 ? '+' : '';
  return `${sign}${value.toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} %`;
}

export function formatRatio(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value >= 100) return `${Math.round(value).toLocaleString('de-DE')}×`;
  if (value >= 10) return `${value.toLocaleString('de-DE', { maximumFractionDigits: 1 })}×`;
  return `${value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`;
}

export function formatTurnoverDays(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value < 0.1) return '< 0,1 Tage';
  if (value >= 100) return `${Math.round(value).toLocaleString('de-DE')} Tage`;
  return `${value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Tage`;
}

const STATION_ABBR: Array<[RegExp, string]> = [
  [/\bAssembly Plant\b/gi, 'AP'],
  [/\bBureau\b/gi, 'Bur.'],
  [/\bBusiness Tribunal\b/gi, 'Trib.'],
  [/\bAcademy\b/gi, 'Acad.'],
  [/\bRepository\b/gi, 'Repo.'],
  [/\bRefinery\b/gi, 'Ref.'],
  [/\bFoundry\b/gi, 'Fnd.'],
  [/\bLogistics Support\b/gi, 'Log.'],
  [/\bTrading Post\b/gi, 'TP'],
  [/\bWarehouse\b/gi, 'WH'],
  [/\bFactory\b/gi, 'Fact.'],
  [/\bTesting Facilities\b/gi, 'Test'],
  [/\bStorage\b/gi, 'Stor.'],
  [/\bBiotech Research Center\b/gi, 'BRC'],
  [/\bLaw School\b/gi, 'Law'],
  [/\bDevelopment Studio\b/gi, 'Dev.'],
  [/\bTreasury\b/gi, 'Treas.'],
  [/\bAdministrative\b/gi, 'Admin'],
  [/\bInformation Center\b/gi, 'Info'],
  [/\bDistribution Center\b/gi, 'DC'],
];

export function shortenStationName(name: string): string {
  const playerMatch = name.match(/^Player Structure #(\d+)$/i);
  if (playerMatch) {
    const id = playerMatch[1];
    return `Struktur #${id.slice(-4)}`;
  }
  const stationIdMatch = name.match(/^Station #(\d+)$/i);
  if (stationIdMatch) {
    const id = stationIdMatch[1];
    return `Station #${id.slice(-4)}`;
  }

  // Collapse "System IV - Moon 4 - Corp Station Name" -> "System IV-4 · Corp Station"
  let short = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const moonMatch = short.match(/^(.+?)\s*-\s*Moon\s+(\d+)\s*-\s*(.+)$/i);
  if (moonMatch) {
    short = `${moonMatch[1].trim()}-${moonMatch[2]} · ${moonMatch[3].trim()}`;
  } else {
    short = short.replace(/\s+-\s+/, ' · ');
  }

  for (const [pattern, replacement] of STATION_ABBR) {
    short = short.replace(pattern, replacement);
  }
  return short.replace(/\s{2,}/g, ' ').trim();
}

// Standard EVE Online security status color scale (rounded to 1 decimal place)
export function getEveSecColorClass(sec: number | null): string {
  if (sec == null || Number.isNaN(sec)) return 'text-[#6b7280]';
  const rounded = Math.round(sec * 10) / 10;
  if (rounded >= 1.0) return 'text-[#2FEFEF]';
  if (rounded >= 0.9) return 'text-[#48F0C0]';
  if (rounded >= 0.8) return 'text-[#00EF47]';
  if (rounded >= 0.7) return 'text-[#00F000]';
  if (rounded >= 0.6) return 'text-[#8FEF2F]';
  if (rounded >= 0.5) return 'text-[#EFEF00]';
  if (rounded >= 0.4) return 'text-[#D77700]';
  if (rounded >= 0.3) return 'text-[#F06000]';
  if (rounded >= 0.2) return 'text-[#F04800]';
  if (rounded >= 0.1) return 'text-[#D73000]';
  return 'text-[#F00000]';
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.`;
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export interface PilotOreLine {
  itemName: string;
  typeId: number | null;
  quantity: number;
  unitBasePrice: number | null;
  unitPayoutPrice: number | null;
  totalPayout: number | null;
  priceSource: SessionItemPrice['source'];
  isCompressed: boolean;
  priceItemName: string;
}

export interface PilotPayoutCard {
  characterName: string;
  characterId: number | null;
  items: PilotOreLine[];
  grossPayout: number;
  orcaTaxEnabled: boolean;
  orcaTaxAmount: number;
  totalPayout: number;
  hasMissingPrice: boolean;
}

export interface SummaryOreRow {
  itemName: string;
  typeId: number | null;
  itemGroup: string;
  quantity: number;
  unitBasePrice: number | null;
  unitPayoutPrice: number | null;
  totalPayout: number | null;
  priceSource: SessionItemPrice['source'];
  isCompressed: boolean;
  canCompress: boolean;
  priceItemName: string;
}

export function canUseCompressedPrice(itemName: string): boolean {
  const trimmed = itemName.trim();
  if (!trimmed) return false;
  if (/^batch compressed\b/i.test(trimmed)) return false;
  if (/^compressed\b/i.test(trimmed)) return false;
  return true;
}

export function getPilotItemKey(characterName: string, itemName: string): string {
  return `${characterName}||${itemName}`;
}

export function extractCompressedBaseItem(entry: string): string {
  const idx = entry.indexOf('||');
  return idx >= 0 ? entry.slice(idx + 2) : entry;
}

/**
 * EVE Fleet Loot History exports contain cumulative absolute totals per
 * (Character, Item Type) at the moment of export rather than deltas.
 * Keep only the newest snapshot per pair (higher quantity breaks same-minute ties)
 * while preserving fallback metadata (characterId, typeId, itemGroup).
 */
export function pickLatestLootEntries(entries: LootEntry[]): LootEntry[] {
  const byPilot = new Map<string, Map<string, LootEntry>>();

  for (const e of entries) {
    let items = byPilot.get(e.characterName);
    if (!items) {
      items = new Map();
      byPilot.set(e.characterName, items);
    }

    const prev = items.get(e.itemName);
    if (!prev) {
      items.set(e.itemName, { ...e });
      continue;
    }

    const curTs = (e.timestamp ?? '').trim();
    const prevTs = (prev.timestamp ?? '').trim();
    const isNewer = curTs > prevTs || (curTs === prevTs && e.quantity > prev.quantity);

    if (isNewer) {
      items.set(e.itemName, {
        ...e,
        characterId: e.characterId ?? prev.characterId,
        typeId: e.typeId ?? prev.typeId,
        itemGroup: e.itemGroup || prev.itemGroup,
      });
    } else {
      if (!prev.characterId && e.characterId) prev.characterId = e.characterId;
      if (!prev.typeId && e.typeId) prev.typeId = e.typeId;
      if (!prev.itemGroup && e.itemGroup) prev.itemGroup = e.itemGroup;
    }
  }

  const latest: LootEntry[] = [];
  for (const items of byPilot.values()) {
    for (const entry of items.values()) {
      latest.push(entry);
    }
  }
  return latest;
}

export function computeFleetPayouts(
  entries: LootEntry[],
  prices: Record<string, SessionItemPrice>,
  payoutRate: number,
  compressedPrices: Record<string, SessionItemPrice> = {},
  _compressedItems: string[] = [],
  autoCompress = false,
  orcaTaxRate = 0,
  orcaTaxExcludedPilots: string[] = [],
): {
  pilots: PilotPayoutCard[];
  summary: SummaryOreRow[];
  grossGrandTotal: number;
  totalOrcaTax: number;
  grandTotal: number;
  missingPriceItems: string[];
} {
  const factor = payoutRate / 100;
  const clampedOrcaRate = Math.max(0, Math.min(10, Number.isFinite(orcaTaxRate) ? orcaTaxRate : 0));
  const orcaFactor = clampedOrcaRate / 100;
  const orcaExcludedSet = new Set(orcaTaxExcludedPilots);

  const pickPrice = (_characterName: string, itemName: string) => {
    const canComp = canUseCompressedPrice(itemName);
    const compInfo = compressedPrices[itemName];
    const hasCompressedVariant = Boolean(compInfo && (compInfo.typeId != null || compInfo.unitPrice != null));
    const useComp = autoCompress && canComp && hasCompressedVariant;
    if (useComp) {
      return {
        isCompressed: true,
        canCompress: true,
        priceItemName: `Compressed ${itemName}`,
        info: compInfo,
      };
    }
    return {
      isCompressed: false,
      canCompress: canComp && hasCompressedVariant,
      priceItemName: itemName,
      info: prices[itemName],
    };
  };

  const pilotMap = new Map<
    string,
    { characterId: number | null; items: Map<string, { quantity: number; typeId: number | null; itemGroup: string }> }
  >();

  for (const e of pickLatestLootEntries(entries)) {
    let p = pilotMap.get(e.characterName);
    if (!p) {
      p = { characterId: e.characterId, items: new Map() };
      pilotMap.set(e.characterName, p);
    }
    if (!p.characterId && e.characterId) p.characterId = e.characterId;

    p.items.set(e.itemName, { quantity: e.quantity, typeId: e.typeId, itemGroup: e.itemGroup });
  }

  const missingSet = new Set<string>();
  const summaryAcc = new Map<
    string,
    {
      itemName: string;
      typeId: number | null;
      itemGroup: string;
      quantity: number;
      unitBasePrice: number | null;
      unitPayoutPrice: number | null;
      totalPayout: number | null;
      priceSource: SessionItemPrice['source'];
      isCompressed: boolean;
      canCompress: boolean;
      priceItemName: string;
    }
  >();

  const pilots: PilotPayoutCard[] = Array.from(pilotMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'de'))
    .map(([characterName, data]) => {
      let totalPayout = 0;
      let hasMissingPrice = false;
      const items: PilotOreLine[] = Array.from(data.items.entries())
        .sort((a, b) => a[0].localeCompare(b[0], 'de'))
        .map(([itemName, info]) => {
          const picked = pickPrice(characterName, itemName);
          const pInfo = picked.info;
          const unitBase = pInfo?.unitPrice ?? null;
          const unitPayout = unitBase != null ? unitBase * factor : null;
          const rowTotal = unitPayout != null ? unitPayout * info.quantity : null;
          const resolvedTypeId = (picked.isCompressed ? pInfo?.typeId : info.typeId ?? pInfo?.typeId) ?? null;

          if (rowTotal != null) {
            totalPayout += rowTotal;
          } else {
            hasMissingPrice = true;
            missingSet.add(picked.priceItemName);
          }

          const existingSum = summaryAcc.get(picked.priceItemName);
          if (existingSum) {
            existingSum.quantity += info.quantity;
            if (rowTotal != null) {
              existingSum.totalPayout = (existingSum.totalPayout ?? 0) + rowTotal;
            }
          } else {
            summaryAcc.set(picked.priceItemName, {
              itemName: picked.priceItemName,
              typeId: resolvedTypeId,
              itemGroup: info.itemGroup,
              quantity: info.quantity,
              unitBasePrice: unitBase,
              unitPayoutPrice: unitPayout,
              totalPayout: rowTotal,
              priceSource: pInfo?.source ?? 'none',
              isCompressed: picked.isCompressed,
              canCompress: picked.canCompress,
              priceItemName: picked.priceItemName,
            });
          }

          return {
            itemName,
            typeId: resolvedTypeId,
            quantity: info.quantity,
            unitBasePrice: unitBase,
            unitPayoutPrice: unitPayout,
            totalPayout: rowTotal,
            priceSource: pInfo?.source ?? 'none',
            isCompressed: picked.isCompressed,
            priceItemName: picked.priceItemName,
          };
        });
      const grossPayout = totalPayout;
      const orcaTaxEnabled = !orcaExcludedSet.has(characterName);
      const orcaTaxAmount = orcaTaxEnabled && orcaFactor > 0 ? grossPayout * orcaFactor : 0;
      const netPayout = grossPayout - orcaTaxAmount;
      return {
        characterName,
        characterId: data.characterId,
        items,
        grossPayout,
        orcaTaxEnabled,
        orcaTaxAmount,
        totalPayout: netPayout,
        hasMissingPrice,
      };
    });

  const summary: SummaryOreRow[] = Array.from(summaryAcc.values()).sort((a, b) =>
    a.itemName.localeCompare(b.itemName, 'de'),
  );

  const grossGrandTotal = pilots.reduce((acc, p) => acc + p.grossPayout, 0);
  const totalOrcaTax = pilots.reduce((acc, p) => acc + p.orcaTaxAmount, 0);
  const grandTotal = grossGrandTotal - totalOrcaTax;
  return {
    pilots,
    summary,
    grossGrandTotal,
    totalOrcaTax,
    grandTotal,
    missingPriceItems: Array.from(missingSet),
  };
}

const CSV_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Escapes a single CSV cell for semicolon-delimited UTF-8 spreadsheets and
 * neutralizes spreadsheet formula prefixes on string cells.
 */
export function escapeCsvCell(value: string | number): string {
  let s = String(value);
  if (typeof value === 'string' && CSV_FORMULA_PREFIX_RE.test(s.trimStart())) {
    s = `'${s}`;
  }
  if (/[;"\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const csv =
    '\uFEFF' +
    [headers.map(escapeCsvCell).join(';'), ...rows.map((r) => r.map(escapeCsvCell).join(';'))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
