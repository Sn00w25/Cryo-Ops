import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Download,
  ImageDown,
  Lock,
  Percent,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { FleetSession, RegionInfo, SessionDetail } from '../../shared/types.ts';
import {
  computeFleetPayouts,
  exportCsv,
  formatDateTime,
  formatIsk,
  formatIskCompactWithUnit,
  formatNumber,
  getInitials,
  getPilotItemKey,
  pickLatestLootEntries,
} from '../lib/format.ts';
import { exportPayoutReportImage } from '../lib/exportImage.ts';
import { CryoCheckbox, CryoToggle } from './ModernControls.tsx';

type FleetSubView = 'payout' | 'matrix' | 'raw';

export type FleetSessionPatch = Partial<
  Pick<
    FleetSession,
    | 'name'
    | 'payoutRate'
    | 'orcaTaxRate'
    | 'orcaTaxExcludedPilots'
    | 'orcaTaxPaidPilots'
    | 'priceRegionId'
    | 'status'
    | 'notes'
    | 'compressedItems'
    | 'autoCompress'
  >
> & { useLivePrices?: boolean };

interface FleetViewProps {
  detail: SessionDetail | null;
  regions: RegionInfo[];
  syncRunning: boolean;
  onUpdateSession: (id: string, patch: FleetSessionPatch) => void;
  onRequestDelete: (session: FleetSession) => void;
  onResolveAndFetchPrices: (session: FleetSession) => void;
  onUploadFile: (sessionId: string, fileName: string, content: string) => void;
}

function PilotAvatar({ characterId, name }: { characterId: number | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (characterId && !failed) {
    return (
      <img
        src={`https://images.evetech.net/characters/${characterId}/portrait?size=128`}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-14 w-14 shrink-0 rounded-xl border border-white/[0.09] bg-[#0a0c10] object-cover"
      />
    );
  }
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-[#1a1f28] font-mono text-sm font-semibold text-[#98a2b3]">
      {getInitials(name) || '?'}
    </div>
  );
}

function OreIcon({ typeId, name }: { typeId: number | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (typeId && !failed) {
    return (
      <img
        src={`https://images.evetech.net/types/${typeId}/icon?size=32`}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-4 w-4 shrink-0 object-contain"
      />
    );
  }
  return (
    <span
      className="inline-block h-2.5 w-2.5 shrink-0 rotate-45 border border-[#6b7280] bg-[#26292e]"
      aria-hidden="true"
    />
  );
}

let measureCtxCache: CanvasRenderingContext2D | null = null;
function measureTextPx(text: string, font: string): number {
  if (typeof document === 'undefined') return text.length * 8;
  if (!measureCtxCache) {
    measureCtxCache = document.createElement('canvas').getContext('2d');
  }
  if (!measureCtxCache) return text.length * 8;
  measureCtxCache.font = font;
  return measureCtxCache.measureText(text).width;
}

const PILOT_MONO_FONT = '400 13px "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace';
const PILOT_TOTAL_FONT = '700 18px "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace';
const PILOT_SANS_FONT = '400 13px "Manrope", system-ui, -apple-system, sans-serif';

export function FleetView({
  detail,
  regions,
  syncRunning,
  onUpdateSession,
  onRequestDelete,
  onResolveAndFetchPrices,
  onUploadFile,
}: FleetViewProps) {
  const [subView, setSubView] = useState<FleetSubView>('payout');
  const [search, setSearch] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingRate, setEditingRate] = useState(false);
  const [rateDraft, setRateDraft] = useState('');
  const [orcaTaxDraft, setOrcaTaxDraft] = useState<number>(detail?.session.orcaTaxRate ?? 10);
  const [showOrcaTaxBar, setShowOrcaTaxBar] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cryo_fleet_show_orca_tax_bar') === '1';
    } catch {
      return false;
    }
  });
  const orcaDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [exportingImage, setExportingImage] = useState(false);
  const [excludedPilotItems, setExcludedPilotItems] = useState<Set<string>>(() => new Set());
  const [pilotCardInnerWidth, setPilotCardInnerWidth] = useState<number>(520);
  const pilotGridRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleOrcaTaxBar = () => {
    setShowOrcaTaxBar((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cryo_fleet_show_orca_tax_bar', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const hubRegions = useMemo(() => regions.filter((r) => r.isHub), [regions]);
  const sessionId = detail?.session.id ?? null;
  const sessionOrcaTaxRate = detail?.session.orcaTaxRate ?? 10;

  useEffect(() => {
    setExcludedPilotItems(new Set());
  }, [sessionId]);

  useEffect(() => {
    setOrcaTaxDraft(sessionOrcaTaxRate);
  }, [sessionId, sessionOrcaTaxRate]);

  useEffect(() => {
    return () => {
      if (orcaDebounceRef.current) clearTimeout(orcaDebounceRef.current);
    };
  }, []);

  // Track actual pilot card inner width so ISK values only compact to K/M/B when needed to prevent collision with Menge
  useEffect(() => {
    const gridEl = pilotGridRef.current;
    if (!gridEl) return;
    const updateWidth = () => {
      const firstCard = gridEl.querySelector('article');
      if (firstCard) {
        // Subtract card horizontal padding (p-5 => 40px)
        const inner = Math.max(240, firstCard.clientWidth - 40);
        setPilotCardInnerWidth(inner);
      }
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(gridEl);
    return () => ro.disconnect();
  }, [subView, detail?.entries.length]);

  const effectiveOrcaTaxRate = Math.max(0, Math.min(10, Number.isFinite(orcaTaxDraft) ? orcaTaxDraft : 0));

  const computed = useMemo(() => {
    if (!detail) return null;
    return computeFleetPayouts(
      detail.entries,
      detail.prices,
      detail.session.payoutRate,
      detail.compressedPrices ?? {},
      detail.session.compressedItems ?? [],
      Boolean(detail.session.autoCompress),
      effectiveOrcaTaxRate,
      detail.session.orcaTaxExcludedPilots ?? [],
    );
  }, [detail, effectiveOrcaTaxRate]);

  const exportComputed = useMemo(() => {
    if (!detail) return null;
    if (excludedPilotItems.size === 0) return computed;
    const selectedEntries = detail.entries.filter(
      (e) => !excludedPilotItems.has(getPilotItemKey(e.characterName, e.itemName)),
    );
    return computeFleetPayouts(
      selectedEntries,
      detail.prices,
      detail.session.payoutRate,
      detail.compressedPrices ?? {},
      detail.session.compressedItems ?? [],
      Boolean(detail.session.autoCompress),
      effectiveOrcaTaxRate,
      detail.session.orcaTaxExcludedPilots ?? [],
    );
  }, [detail, computed, excludedPilotItems, effectiveOrcaTaxRate]);

  const allItemKeys = useMemo(() => {
    if (!computed) return [] as string[];
    const keys: string[] = [];
    for (const p of computed.pilots) {
      for (const item of p.items) {
        keys.push(getPilotItemKey(p.characterName, item.itemName));
      }
    }
    return keys;
  }, [computed]);

  const pilotItemKeysMap = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!computed) return map;
    for (const p of computed.pilots) {
      map.set(
        p.characterName,
        p.items.map((item) => getPilotItemKey(p.characterName, item.itemName)),
      );
    }
    return map;
  }, [computed]);

  const allPilotNames = useMemo(
    () => computed?.pilots.map((p) => p.characterName) ?? [],
    [computed],
  );
  const selectedItemCount = useMemo(
    () => allItemKeys.filter((k) => !excludedPilotItems.has(k)).length,
    [allItemKeys, excludedPilotItems],
  );
  const selectedPilotCount = useMemo(
    () =>
      allPilotNames.filter((name) => {
        const keys = pilotItemKeysMap.get(name) ?? [];
        return keys.some((k) => !excludedPilotItems.has(k));
      }).length,
    [allPilotNames, pilotItemKeysMap, excludedPilotItems],
  );
  const allSelected = allItemKeys.length > 0 && selectedItemCount === allItemKeys.length;
  const hasPartialSelection = selectedItemCount > 0 && selectedItemCount < allItemKeys.length;

  const compressedItemTypeCount = useMemo(() => {
    if (!computed) return 0;
    return computed.summary.filter((r) => r.isCompressed).length;
  }, [computed]);

  const togglePilot = (name: string) => {
    const keys = pilotItemKeysMap.get(name) ?? [];
    if (keys.length === 0) return;
    setExcludedPilotItems((prev) => {
      const next = new Set(prev);
      const anySelected = keys.some((k) => !next.has(k));
      if (anySelected) {
        for (const k of keys) next.add(k);
      } else {
        for (const k of keys) next.delete(k);
      }
      return next;
    });
  };

  const togglePilotItem = (characterName: string, itemName: string) => {
    const key = getPilotItemKey(characterName, itemName);
    setExcludedPilotItems((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllItems = () => setExcludedPilotItems(new Set());
  const selectNoItems = () => setExcludedPilotItems(new Set(allItemKeys));

  const filteredPilots = useMemo(() => {
    if (!computed) return [];
    const q = search.trim().toLowerCase();
    if (!q) return computed.pilots;
    return computed.pilots.filter(
      (p) =>
        p.characterName.toLowerCase().includes(q) ||
        p.items.some((i) => i.itemName.toLowerCase().includes(q)),
    );
  }, [computed, search]);

  const matrixData = useMemo(() => {
    if (!detail) return { ores: [] as string[], rows: [] as Array<{ pilot: string; totals: Record<string, number>; sum: number }> };
    const oreSet = new Set<string>();
    const map = new Map<string, Record<string, number>>();
    const q = search.trim().toLowerCase();
    for (const e of pickLatestLootEntries(detail.entries)) {
      if (q && !e.characterName.toLowerCase().includes(q) && !e.itemName.toLowerCase().includes(q)) continue;
      oreSet.add(e.itemName);
      const rec = map.get(e.characterName) ?? {};
      rec[e.itemName] = e.quantity;
      map.set(e.characterName, rec);
    }
    const ores = Array.from(oreSet).sort((a, b) => a.localeCompare(b, 'de'));
    const rows = Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'de'))
      .map(([pilot, totals]) => ({
        pilot,
        totals,
        sum: Object.values(totals).reduce((a, b) => a + b, 0),
      }));
    return { ores, rows };
  }, [detail, search]);

  const filteredRaw = useMemo(() => {
    if (!detail) return [];
    const q = search.trim().toLowerCase();
    if (!q) return detail.entries;
    return detail.entries.filter(
      (e) =>
        e.characterName.toLowerCase().includes(q) ||
        e.itemName.toLowerCase().includes(q) ||
        e.sourceFile.toLowerCase().includes(q),
    );
  }, [detail, search]);

  if (!detail || !computed) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
        <p className="text-sm text-[#98a2b3]">Keine Fleet-Session ausgewählt.</p>
        <p className="mt-1 text-xs text-[#667085]">Erstelle links eine neue Session oder wähle eine vorhandene aus.</p>
      </div>
    );
  }

  const { session } = detail;
  const isFrozen = session.status === 'archived';
  const orcaExcludedSet = new Set(session.orcaTaxExcludedPilots ?? []);
  const orcaPaidSet = new Set(session.orcaTaxPaidPilots ?? []);
  const activeComputed = exportComputed ?? computed;
  const orcaTaxablePilots = activeComputed.pilots.filter((p) => p.orcaTaxEnabled && p.orcaTaxAmount > 0);
  const orcaPaidPilotsCount = orcaTaxablePilots.filter((p) => orcaPaidSet.has(p.characterName)).length;
  const orcaPaidIskTotal = orcaTaxablePilots.reduce(
    (sum, p) => (orcaPaidSet.has(p.characterName) ? sum + p.orcaTaxAmount : sum),
    0,
  );
  const formattedOrcaRate = Number.isInteger(effectiveOrcaTaxRate)
    ? String(effectiveOrcaTaxRate)
    : effectiveOrcaTaxRate.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const handleOrcaTaxSliderChange = (nextRate: number) => {
    const clamped = Math.max(0, Math.min(10, Math.round(nextRate * 2) / 2));
    setOrcaTaxDraft(clamped);
    if (orcaDebounceRef.current) clearTimeout(orcaDebounceRef.current);
    orcaDebounceRef.current = setTimeout(() => {
      onUpdateSession(session.id, { orcaTaxRate: clamped });
    }, 180);
  };

  const togglePilotOrcaTax = (characterName: string) => {
    if (isFrozen) return;
    const next = new Set(session.orcaTaxExcludedPilots ?? []);
    if (next.has(characterName)) next.delete(characterName);
    else next.add(characterName);
    onUpdateSession(session.id, { orcaTaxExcludedPilots: Array.from(next) });
  };

  const togglePilotOrcaTaxPaid = (characterName: string) => {
    const next = new Set(session.orcaTaxPaidPilots ?? []);
    if (next.has(characterName)) next.delete(characterName);
    else next.add(characterName);
    onUpdateSession(session.id, { orcaTaxPaidPilots: Array.from(next) });
  };

  const handleExportCsv = () => {
    if (!exportComputed || selectedItemCount === 0) return;
    const suffix = hasPartialSelection ? '_auswahl' : '';
    if (subView === 'payout') {
      const rows = exportComputed.summary.map((r) => [
        r.itemName,
        r.quantity,
        r.unitPayoutPrice != null ? r.unitPayoutPrice.toFixed(2) : '',
        r.totalPayout != null ? Math.round(r.totalPayout) : '',
      ]);
      exportCsv(`${session.name}${suffix}_payout.csv`, ['Erz / Item', 'Menge', 'Auszahlung pro Stück', 'Auszahlung ISK'], rows);
    } else if (subView === 'matrix') {
      const rows = matrixData.rows
        .map((r) => {
          const selectedTotals = matrixData.ores.map((o) =>
            excludedPilotItems.has(getPilotItemKey(r.pilot, o)) ? 0 : (r.totals[o] ?? 0),
          );
          const sum = selectedTotals.reduce((a, b) => a + b, 0);
          return { pilot: r.pilot, selectedTotals, sum };
        })
        .filter((r) => r.sum > 0)
        .map((r) => [r.pilot, ...r.selectedTotals, r.sum]);
      exportCsv(`${session.name}${suffix}_matrix.csv`, ['Pilot', ...matrixData.ores, 'Gesamtmenge'], rows);
    } else {
      const rows = filteredRaw
        .filter((e) => !excludedPilotItems.has(getPilotItemKey(e.characterName, e.itemName)))
        .map((e) => [e.timestamp, e.characterName, e.itemName, e.quantity, e.itemGroup, e.sourceFile]);
      exportCsv(`${session.name}${suffix}_log.csv`, ['Zeit', 'Pilot', 'Item', 'Menge', 'Gruppe', 'Datei'], rows);
    }
  };

  const handleExportImage = async () => {
    if (!exportComputed || selectedItemCount === 0) return;
    setExportingImage(true);
    try {
      const cleanPilots = exportComputed.pilots.map((p) => ({
        ...p,
        orcaTaxEnabled: false,
        orcaTaxAmount: 0,
        totalPayout: p.grossPayout,
      }));
      await exportPayoutReportImage({
        session,
        fileCount: detail.sourceFiles.length,
        pilots: cleanPilots,
        summary: exportComputed.summary,
        grandTotal: exportComputed.grossGrandTotal,
      });
    } finally {
      setExportingImage(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onUploadFile(session.id, file.name, text);
    e.target.value = '';
  };

  const commitTitle = () => {
    const t = titleDraft.trim();
    if (t && t !== session.name) onUpdateSession(session.id, { name: t });
    setEditingTitle(false);
  };

  const commitRate = () => {
    const num = Number(rateDraft.replace(',', '.'));
    if (!Number.isNaN(num) && num >= 0 && num <= 200) {
      onUpdateSession(session.id, { payoutRate: num });
    }
    setEditingRate(false);
  };

  return (
    <div className="flex-1 overflow-y-auto px-8 py-7 lg:px-12">
      <div className="mx-auto max-w-[1360px]">
        {/* Header matching reference image */}
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-white/[0.07] pb-6">
          <div>
            <div className="font-mono text-[11px] font-medium tracking-[0.16em] text-[#98a2b3] uppercase">
              EVE Online / Fleet Operations
            </div>
            {editingTitle ? (
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
                autoFocus
                className="mt-1 rounded-lg border border-[#38bdf8]/60 bg-[#0f172a] px-2.5 py-0.5 text-3xl font-bold tracking-tight text-[#f3f5f8] shadow-[0_0_16px_-5px_rgba(56,189,248,0.45)] focus:outline-none"
              />
            ) : (
              <h1
                onClick={() => {
                  setTitleDraft(session.name);
                  setEditingTitle(true);
                }}
                title="Klicken zum Umbenennen"
                className="mt-1 cursor-pointer text-3xl font-bold tracking-tight text-[#f3f5f8] transition-colors hover:text-white"
              >
                {session.name}
              </h1>
            )}
            <div className="mt-2 font-mono text-[11px] tracking-[0.1em] text-[#667085] uppercase tabular-nums">
              Fleet Payout Report / {formatDateTime(session.createdAt)} · {detail.sourceFiles.length} Logs archiviert
            </div>
          </div>

          <div className="text-right">
            <div className="font-mono text-[11px] font-medium tracking-[0.16em] text-[#98a2b3] uppercase">
              Payout Rate
            </div>
            {editingRate ? (
              <div className="mt-1 flex items-center justify-end gap-1">
                <input
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={rateDraft}
                  onChange={(e) => setRateDraft(e.target.value)}
                  onBlur={commitRate}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRate();
                    if (e.key === 'Escape') setEditingRate(false);
                  }}
                  autoFocus
                  className="w-20 rounded-lg border border-[#38bdf8]/60 bg-[#0f172a] px-2 py-0.5 text-right font-mono text-2xl font-bold text-[#f3f5f8] tabular-nums shadow-[0_0_16px_-5px_rgba(56,189,248,0.45)] focus:outline-none"
                />
                <span className="font-mono text-2xl font-bold text-[#f3f5f8]">%</span>
              </div>
            ) : isFrozen ? (
              <div
                title="Session ist abgeschlossen – entsperre sie unten, um die Payout-Rate zu ändern"
                className="mt-1 font-mono text-3xl font-bold tracking-tight text-[#98a2b3] tabular-nums"
              >
                {session.payoutRate} %
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setRateDraft(String(session.payoutRate));
                  setEditingRate(true);
                }}
                title="Klicken zum Ändern der Payout-Rate"
                className="mt-1 font-mono text-3xl font-bold tracking-tight text-[#f3f5f8] tabular-nums transition-colors hover:text-[#7dd3fc]"
              >
                {session.payoutRate} %
              </button>
            )}
          </div>
        </header>

        {/* Action & Filter Toolbar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* View switcher */}
            <div className="flex rounded-lg border border-white/[0.08] bg-[#0e1116] p-0.5">
              {(
                [
                  ['payout', 'Payout-Report'],
                  ['matrix', 'Spreadsheet'],
                  ['raw', 'Roh-Log'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSubView(key)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                    subView === key
                      ? 'border-[#38bdf8]/35 bg-[#172554]/85 text-[#e0f2fe] shadow-[0_0_14px_-4px_rgba(56,189,248,0.4)]'
                      : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Region selector for payout pricing (trade hubs only) */}
            <select
              value={session.priceRegionId}
              disabled={isFrozen}
              onChange={(e) => onUpdateSession(session.id, { priceRegionId: Number(e.target.value) })}
              className="rounded-lg border border-white/[0.08] bg-[#171b22] px-3 py-1.5 text-xs text-[#f3f5f8] transition-colors focus:border-[#38bdf8]/65 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              title={isFrozen ? 'Region gesperrt – Session ist eingefroren' : 'Handelshub für Buy-Order-Live-Preise'}
            >
              {hubRegions.map((r) => (
                <option key={r.regionId} value={r.regionId}>
                  {r.hubName ? `${r.hubName} (${r.name})` : r.name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pilot oder Erz filtern…"
                className="w-48 rounded-lg border border-white/[0.08] bg-[#171b22] py-1.5 pr-3 pl-8 text-xs text-[#f3f5f8] placeholder-[#667085] transition-colors focus:border-[#38bdf8]/65 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.tsv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isFrozen}
              title={isFrozen ? 'Session ist abgeschlossen – erst entsperren' : 'EVE-Loot-History-.txt importieren'}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#f3f5f8] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Log importieren</span>
            </button>
            <button
              type="button"
              onClick={() => onResolveAndFetchPrices(session)}
              disabled={isFrozen || syncRunning || detail.entries.length === 0}
              title={isFrozen ? 'Preise sind eingefroren – erst entsperren' : 'Live-Buy-Order-Preise & Porträts aktualisieren'}
              className="flex items-center gap-1.5 rounded-lg border border-[#38bdf8]/40 bg-[#172554] px-3 py-1.5 text-xs font-medium text-[#dbeafe] shadow-[0_0_18px_-4px_rgba(56,189,248,0.45)] transition-all hover:border-[#38bdf8]/65 hover:bg-[#1e3a8a] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncRunning ? 'animate-spin' : ''}`} />
              <span>ESI-Preise & Porträts laden</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={detail.entries.length === 0 || selectedItemCount === 0}
              title={selectedItemCount === 0 ? 'Mindestens ein Item auswählen' : `CSV für ${selectedItemCount} von ${allItemKeys.length} Item(s) (${selectedPilotCount} Pilot(en)) exportieren`}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#f3f5f8] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV{hasPartialSelection ? ` (${selectedItemCount})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportImage()}
              disabled={detail.entries.length === 0 || exportingImage || selectedItemCount === 0}
              title={selectedItemCount === 0 ? 'Mindestens ein Item auswählen' : `PNG-Report für ${selectedItemCount} von ${allItemKeys.length} Item(s) (${selectedPilotCount} Pilot(en)) exportieren`}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#f3f5f8] disabled:opacity-40 whitespace-nowrap"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>{exportingImage ? 'Erstelle…' : `PNG${hasPartialSelection ? ` (${selectedItemCount})` : ''}`}</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestDelete(session)}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#98a2b3] hover:border-[#fda4af]/50 hover:text-[#fda4af] whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Löschen</span>
            </button>
          </div>
        </div>

        {/* Frozen historical price banner (archived / locked) */}
        {isFrozen && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#38bdf8]/35 bg-[#172554]/45 px-4 py-2.5 text-xs text-[#dbeafe] shadow-[0_0_20px_-8px_rgba(56,189,248,0.4)]">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#7dd3fc]" />
              <span>
                <strong className="font-semibold text-[#e0f2fe]">Session abgeschlossen – Preise eingefroren</strong>
                {session.frozenAt ? ` (Stand: ${formatDateTime(session.frozenAt)})` : ''}.
                {' '}Neue Markt-Abrufe verändern diese Abrechnung nicht mehr.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSession(session.id, { status: 'active' })}
              title="Session entsperren – eingefrorene Preise bleiben erhalten, bis du Preise manuell über den Button neu abrufst"
              className="flex items-center gap-1.5 rounded-lg border border-[#38bdf8]/40 bg-[#172554] px-2.5 py-1 text-[11px] font-semibold text-[#dbeafe] shadow-[0_0_14px_-4px_rgba(56,189,248,0.45)] transition-all hover:border-[#38bdf8]/65 hover:bg-[#1e3a8a] hover:text-white whitespace-nowrap"
            >
              <Unlock className="h-3 w-3" />
              <span>Entsperren (Preise behalten)</span>
            </button>
          </div>
        )}

        {/* Unlocked session still using frozen snapshot prices until user explicitly requests live prices */}
        {!isFrozen && session.hasFrozenPrices && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fbbf24]/35 bg-[#451a03]/35 px-4 py-2.5 text-xs text-[#fef3c7]">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#fbbf24]" />
              <span>
                <strong className="font-semibold text-[#fef3c7]">Eingefrorene Preise aktiv</strong>
                {session.frozenAt ? ` (Stand: ${formatDateTime(session.frozenAt)})` : ''}.
                {' '}Aktuelle Marktpreise werden erst geladen, wenn du sie über den Button anfragst.
              </span>
            </div>
            <button
              type="button"
              disabled={syncRunning}
              onClick={() => onResolveAndFetchPrices(session)}
              className="flex items-center gap-1.5 rounded-lg border border-[#fbbf24]/45 bg-[#451a03]/90 px-2.5 py-1 text-[11px] font-semibold text-[#fef3c7] transition-all hover:bg-[#78350f]/90 disabled:opacity-45 whitespace-nowrap"
            >
              <RefreshCw className={`h-3 w-3 ${syncRunning ? 'animate-spin' : ''}`} />
              <span>Aktuelle ESI-Preise anfragen</span>
            </button>
          </div>
        )}

        {/* Missing price info bar */}
        {!isFrozen && detail.entries.length > 0 && computed.missingPriceItems.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-2.5 text-xs text-amber-200">
            <span>
              Für {computed.missingPriceItems.length} Item(s) liegen lokal noch keine Buy-Order-Live-Preise vor ({computed.missingPriceItems.slice(0, 4).join(', ')}
              {computed.missingPriceItems.length > 4 ? '…' : ''}).
            </span>
            <button
              type="button"
              onClick={() => onResolveAndFetchPrices(session)}
              disabled={syncRunning}
              className="font-semibold text-amber-300 underline hover:text-amber-200 disabled:opacity-50 whitespace-nowrap"
            >
              Jetzt manuell abrufen
            </button>
          </div>
        )}

        {/* Empty state */}
        {detail.entries.length === 0 ? (
          <div className="panel-modern mt-8 px-6 py-16 text-center">
            <h2 className="text-base font-semibold text-[#f3f5f8]">Noch keine Loot-Logs in dieser Session</h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#98a2b3]">
              Lege eine exportierte EVE-Loot-History-`.txt` in den überwachten Ordner — sie wird automatisch eingelesen und in <span className="font-mono text-[#f3f5f8]">imported-logs/{session.id}/</span> verschoben.
            </p>
            <div className="mt-6 flex items-center justify-center">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-[#38bdf8]/40 bg-[#172554] px-4 py-2 text-xs font-semibold text-[#dbeafe] shadow-[0_0_20px_-4px_rgba(56,189,248,0.45)] transition-all hover:bg-[#1e3a8a]"
              >
                Datei auswählen
              </button>
            </div>
          </div>
        ) : subView === 'payout' ? (
          <>
            {/* Settings & Export Selection Bar above Pilots */}
            {allPilotNames.length > 0 && (
              <div className="mt-6 flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-[#12151b]/70 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-mono text-[11px] tracking-[0.06em] text-[#98a2b3] tabular-nums">
                      Export-Auswahl:{' '}
                      <span className={selectedItemCount > 0 ? 'font-semibold text-[#f3f5f8]' : 'font-semibold text-[#fcd34d]'}>
                        {selectedPilotCount} / {allPilotNames.length}
                      </span>{' '}
                      Piloten ·{' '}
                      <span className={selectedItemCount > 0 ? 'font-semibold text-[#f3f5f8]' : 'font-semibold text-[#fcd34d]'}>
                        {selectedItemCount} / {allItemKeys.length}
                      </span>{' '}
                      Items
                    </span>
                    <div className="flex items-center gap-3 border-l border-white/[0.08] pl-4">
                      <button
                        type="button"
                        onClick={selectAllItems}
                        disabled={allSelected}
                        className="font-medium text-[#93c5fd] transition-colors hover:text-[#bfdbfe] disabled:cursor-default disabled:text-[#667085]"
                      >
                        Alle
                      </button>
                      <button
                        type="button"
                        onClick={selectNoItems}
                        disabled={selectedItemCount === 0}
                        className="font-medium text-[#98a2b3] transition-colors hover:text-[#f3f5f8] disabled:cursor-default disabled:text-[#667085]"
                      >
                        Keine
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div
                      className={`flex items-center gap-2.5 select-none ${
                        isFrozen ? 'cursor-not-allowed opacity-50' : ''
                      }`}
                      title={
                        isFrozen
                          ? 'Session ist eingefroren – erst entsperren'
                          : 'Verwendet automatisch den Compressed-Preis für alle Items, die in EVE komprimiert werden können (ignoriert Batch Compressed)'
                      }
                    >
                      <CryoToggle
                        checked={Boolean(session.autoCompress)}
                        disabled={isFrozen}
                        tone="glow"
                        onChange={() =>
                          onUpdateSession(session.id, { autoCompress: !session.autoCompress })
                        }
                        ariaLabel="Compressed-Preise für alle komprimierbaren Items umschalten"
                      />
                      <button
                        type="button"
                        disabled={isFrozen}
                        onClick={() =>
                          onUpdateSession(session.id, { autoCompress: !session.autoCompress })
                        }
                        className={`flex items-center gap-1.5 text-left transition-colors ${
                          isFrozen
                            ? 'cursor-not-allowed text-[#98a2b3]'
                            : session.autoCompress
                              ? 'cursor-pointer font-medium text-[#e0f2fe] drop-shadow-[0_0_8px_rgba(125,211,252,0.35)]'
                              : 'cursor-pointer font-medium text-[#d5d9e0] hover:text-white'
                        }`}
                      >
                        <span>Compressed (alle komprimierbaren Items)</span>
                        {session.autoCompress && compressedItemTypeCount > 0 && (
                          <span className="font-mono text-[10px] text-[#7dd3fc] tabular-nums">
                            ({compressedItemTypeCount} aktiv)
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="border-l border-white/[0.08] pl-4">
                      <button
                        type="button"
                        onClick={toggleOrcaTaxBar}
                        aria-expanded={showOrcaTaxBar}
                        title={
                          showOrcaTaxBar
                            ? 'Orca-Tax-Regler & Boost-Info ausblenden'
                            : 'Orca-Tax-Regler & Boost-Info einblenden'
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                          showOrcaTaxBar
                            ? 'border-[#38bdf8]/45 bg-[#172554]/85 text-[#dbeafe] shadow-[0_0_14px_-4px_rgba(56,189,248,0.45)]'
                            : 'border-white/[0.08] bg-[#0e1116] text-[#98a2b3] hover:border-[#38bdf8]/40 hover:text-[#e0f2fe]'
                        }`}
                      >
                        <Percent className="h-3.5 w-3.5 text-[#38bdf8]" />
                        <span>Orca-Tax</span>
                        {effectiveOrcaTaxRate > 0 && (
                          <span className="font-mono text-[11px] text-[#7dd3fc] tabular-nums">
                            {formattedOrcaRate} %
                          </span>
                        )}
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform duration-150 ${
                            showOrcaTaxBar ? 'rotate-180 text-[#7dd3fc]' : 'text-[#667085]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Collapsible Orca Boost Tax Slider & Automatic Boost Earnings */}
                {showOrcaTaxBar && (
                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-2.5">
                    <div
                      className={`flex flex-wrap items-center gap-3 ${isFrozen ? 'opacity-55' : ''}`}
                      title={
                        isFrozen
                          ? 'Session ist eingefroren – erst entsperren'
                          : 'Interne Berechnung: zieht den eingestellten Orca-Tax-Prozentsatz (0–10 %) von der Auszahlungssumme aktiver Piloten als Boost-Anteil ab (nicht im Export enthalten)'
                      }
                    >
                      <span className="flex items-center gap-1.5 font-medium text-[#dbeafe]">
                        <Percent className="h-3.5 w-3.5 text-[#38bdf8]" />
                        <span>Orca-Tax (Boost):</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        step={0.5}
                        disabled={isFrozen}
                        value={Math.min(10, effectiveOrcaTaxRate)}
                        onChange={(e) => handleOrcaTaxSliderChange(Number(e.target.value))}
                        aria-label="Orca-Tax Prozentsatz"
                        className="h-1.5 w-36 cursor-pointer accent-[#38bdf8] disabled:cursor-not-allowed"
                      />
                      <span className="min-w-[48px] rounded-md border border-[#38bdf8]/40 bg-[#172554]/80 px-2 py-0.5 text-center font-mono text-xs font-semibold text-[#e0f2fe] tabular-nums shadow-[0_0_12px_-4px_rgba(56,189,248,0.4)]">
                        {formattedOrcaRate} %
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
                      <div className="flex items-center gap-2">
                        <span className="text-[#98a2b3]">Dein Orca-Boost-Anteil:</span>
                        <span
                          className={`font-semibold ${
                            activeComputed.totalOrcaTax > 0 ? 'text-[#7dd3fc]' : 'text-[#667085]'
                          }`}
                        >
                          +{formatIsk(activeComputed.totalOrcaTax)}
                        </span>
                      </div>
                      {effectiveOrcaTaxRate > 0 && orcaTaxablePilots.length > 0 && (
                        <div className="flex items-center gap-2 border-l border-white/[0.08] pl-3">
                          <span className="text-[#98a2b3]">Bezahlt:</span>
                          <span
                            className={`font-semibold ${
                              orcaPaidPilotsCount === orcaTaxablePilots.length
                                ? 'text-[#86efac]'
                                : orcaPaidPilotsCount > 0
                                  ? 'text-[#7dd3fc]'
                                  : 'text-[#667085]'
                            }`}
                          >
                            {orcaPaidPilotsCount}/{orcaTaxablePilots.length}
                          </span>
                          {orcaPaidIskTotal > 0 && (
                            <span className="text-[11px] text-[#86efac]/90">
                              ({formatIsk(orcaPaidIskTotal)})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2-Column Pilot Payout Cards Grid */}
            <div ref={pilotGridRef} className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
              {filteredPilots.map((pilot) => {
                const pilotKeys = pilotItemKeysMap.get(pilot.characterName) ?? [];
                const pilotSelectedCount = pilotKeys.filter((k) => !excludedPilotItems.has(k)).length;
                const isAllPilotSelected = pilotKeys.length > 0 && pilotSelectedCount === pilotKeys.length;
                const isPartialPilotSelected = pilotSelectedCount > 0 && pilotSelectedCount < pilotKeys.length;
                const isPilotActive = pilotSelectedCount > 0;

                // Compute pilot's displayed payout from checked items only
                let selectedPilotGross = 0;
                let selectedHasMissingPrice = false;
                for (const item of pilot.items) {
                  const key = getPilotItemKey(pilot.characterName, item.itemName);
                  if (excludedPilotItems.has(key)) continue;
                  if (item.totalPayout != null) selectedPilotGross += item.totalPayout;
                  else selectedHasMissingPrice = true;
                }
                const pilotOrcaTaxOn = !orcaExcludedSet.has(pilot.characterName);
                const showPilotOrcaInfo = pilotOrcaTaxOn && effectiveOrcaTaxRate > 0;
                const isPilotOrcaPaid = orcaPaidSet.has(pilot.characterName);
                const selectedPilotOrcaTax = showPilotOrcaInfo
                  ? selectedPilotGross * (effectiveOrcaTaxRate / 100)
                  : 0;
                const selectedPilotPayout = selectedPilotGross - selectedPilotOrcaTax;

                // Determine column widths for this pilot card so Wert only abbreviates to K/M/B when it would otherwise collide with Menge
                const maxQtyWidth = pilot.items.reduce(
                  (max, item) => Math.max(max, measureTextPx(formatNumber(item.quantity), PILOT_MONO_FONT)),
                  48,
                );
                const minItemColWidth = Math.min(
                  pilotCardInnerWidth * 0.46,
                  Math.max(
                    130,
                    pilot.items.reduce((max, item) => {
                      const labelW = measureTextPx(item.itemName, PILOT_SANS_FONT) + (item.isCompressed ? 28 : 0) + 28;
                      return Math.max(max, Math.min(labelW, 210));
                    }, 130),
                  ),
                );
                const availableValWidth = Math.max(76, pilotCardInnerWidth - 36 - minItemColWidth - maxQtyWidth - 32);

                const fullPilotTotalText =
                  !isPilotActive
                    ? formatIsk(0)
                    : selectedHasMissingPrice && selectedPilotGross === 0
                      ? '—'
                      : formatIsk(selectedPilotPayout);
                const shouldCompactPilotTotal =
                  isPilotActive &&
                  !(selectedHasMissingPrice && selectedPilotGross === 0) &&
                  measureTextPx(fullPilotTotalText, PILOT_TOTAL_FONT) > pilotCardInnerWidth - 130;
                const displayedPilotTotal = shouldCompactPilotTotal
                  ? formatIskCompactWithUnit(selectedPilotPayout)
                  : fullPilotTotalText;

                return (
                <article
                  key={pilot.characterName}
                  className={`panel-modern flex flex-col p-5 transition-all duration-150 ${
                    isPilotActive
                      ? 'hover:border-white/[0.12]'
                      : 'opacity-50 border-white/[0.04] hover:opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <PilotAvatar characterId={pilot.characterId} name={pilot.characterName} />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[10px] font-medium tracking-[0.14em] text-[#98a2b3] uppercase">
                        Fleet Pilot
                      </div>
                      <h2 className="mt-0.5 truncate text-lg font-bold tracking-tight text-[#f3f5f8]">
                        {pilot.characterName}
                      </h2>
                    </div>
                    <div className="flex flex-col items-end justify-between self-stretch gap-2">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={isFrozen}
                          onClick={() => togglePilotOrcaTax(pilot.characterName)}
                          title={
                            isFrozen
                              ? 'Session ist eingefroren – erst entsperren'
                              : pilotOrcaTaxOn
                                ? `Orca-Tax (${formattedOrcaRate} %) bei ${pilot.characterName} ausschalten & Info ausblenden`
                                : `Orca-Tax (${formattedOrcaRate} %) bei ${pilot.characterName} einschalten & Info anzeigen`
                          }
                          className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.06em] uppercase transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                            pilotOrcaTaxOn && effectiveOrcaTaxRate > 0
                              ? 'border-[#38bdf8]/45 bg-[#172554]/85 text-[#dbeafe] shadow-[0_0_10px_-3px_rgba(56,189,248,0.45)] hover:border-[#38bdf8]/70 hover:bg-[#1e3a8a]'
                              : 'border-white/[0.1] bg-[#0e1116] text-[#667085] hover:border-white/[0.2] hover:text-[#98a2b3]'
                          }`}
                        >
                          <Percent className="h-2.5 w-2.5" />
                          <span>
                            Orca-Tax {pilotOrcaTaxOn && effectiveOrcaTaxRate > 0 ? `${formattedOrcaRate}%` : 'Aus'}
                          </span>
                        </button>
                        <label
                          className="flex cursor-pointer items-center gap-2 font-mono text-[10px] tracking-[0.1em] text-[#98a2b3] uppercase select-none transition-colors hover:text-[#f3f5f8]"
                          title={isPilotActive ? `Alle Items von ${pilot.characterName} abwählen` : `Alle Items von ${pilot.characterName} auswählen`}
                        >
                          <span>Export</span>
                          <CryoCheckbox
                            checked={isAllPilotSelected}
                            indeterminate={isPartialPilotSelected}
                            onChange={() => togglePilot(pilot.characterName)}
                            ariaLabel={`Alle Items von ${pilot.characterName} für Export auswählen`}
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-2.5">
                        {showPilotOrcaInfo && (
                          <button
                            type="button"
                            onClick={() => togglePilotOrcaTaxPaid(pilot.characterName)}
                            aria-pressed={isPilotOrcaPaid}
                            title={
                              isPilotOrcaPaid
                                ? `${pilot.characterName} als noch nicht bezahlt markieren`
                                : `Orca-Tax von ${pilot.characterName} als bezahlt markieren`
                            }
                            className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.06em] uppercase transition-all whitespace-nowrap ${
                              isPilotOrcaPaid
                                ? 'border-[#4ade80]/45 bg-[#065f46]/80 text-[#dcfce7] shadow-[0_0_10px_-3px_rgba(74,222,128,0.45)] hover:border-[#4ade80]/70 hover:bg-[#047857]'
                                : 'border-white/[0.12] bg-[#0e1116] text-[#98a2b3] hover:border-[#38bdf8]/50 hover:text-[#dbeafe]'
                            }`}
                          >
                            {isPilotOrcaPaid ? (
                              <Check className="h-2.5 w-2.5 text-[#86efac]" />
                            ) : (
                              <Clock className="h-2.5 w-2.5 text-[#7dd3fc]" />
                            )}
                            <span>{isPilotOrcaPaid ? 'Tax bezahlt' : 'Tax offen'}</span>
                          </button>
                        )}
                        <div className="font-mono text-[11px] tracking-[0.1em] text-[#98a2b3] uppercase tabular-nums whitespace-nowrap">
                          {isPartialPilotSelected
                            ? `${String(pilotSelectedCount).padStart(2, '0')} / ${String(pilot.items.length).padStart(2, '0')} Items`
                            : `${String(pilot.items.length).padStart(2, '0')} Items`}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex-1 overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.07] font-mono text-[10px] tracking-[0.14em] text-[#667085] uppercase">
                          <th className="w-8 pb-2 text-center font-medium" title="Item zum Export hinzuzählen">
                            Exp.
                          </th>
                          <th className="pb-2 text-left font-medium">Erz / Item</th>
                          <th className="pb-2 pl-3 text-right font-medium">Menge</th>
                          <th className="pb-2 pl-4 text-right font-medium">Wert</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pilot.items.map((item) => {
                          const itemKey = getPilotItemKey(pilot.characterName, item.itemName);
                          const isItemSelected = !excludedPilotItems.has(itemKey);
                          const fullValText = formatIsk(item.totalPayout);
                          const needsCompact =
                            item.totalPayout != null &&
                            Math.abs(item.totalPayout) >= 1000 &&
                            measureTextPx(fullValText, PILOT_MONO_FONT) > availableValWidth;
                          const displayValText = needsCompact
                            ? formatIskCompactWithUnit(item.totalPayout)
                            : fullValText;
                          return (
                            <tr
                              key={item.itemName}
                              className={`border-b border-white/[0.05] text-[13px] transition-opacity last:border-b-0 ${
                                isItemSelected ? '' : 'opacity-45'
                              }`}
                            >
                              <td className="py-2.5 pr-2 text-center">
                                <CryoCheckbox
                                  checked={isItemSelected}
                                  onChange={() => togglePilotItem(pilot.characterName, item.itemName)}
                                  title={
                                    isItemSelected
                                      ? `${item.itemName} bei ${pilot.characterName} vom Export ausschließen`
                                      : `${item.itemName} bei ${pilot.characterName} zum Export hinzuzählen`
                                  }
                                  ariaLabel={`${item.itemName} von ${pilot.characterName} für Export auswählen`}
                                />
                              </td>
                              <td className="w-full max-w-0 py-2.5 pr-3 text-[#d5d9e0]">
                                <div className="flex items-center gap-2.5">
                                  <OreIcon typeId={item.typeId} name={item.priceItemName} />
                                  <span
                                    title={item.itemName}
                                    className={`truncate ${isItemSelected ? '' : 'line-through text-[#667085]'}`}
                                  >
                                    {item.itemName}
                                  </span>
                                  {item.isCompressed && (
                                    <span
                                      className="shrink-0 font-mono text-[10px] font-semibold text-[#7dd3fc] drop-shadow-[0_0_6px_rgba(125,211,252,0.45)]"
                                      title={`Bewertet als ${item.priceItemName}`}
                                    >
                                      [C]
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="w-px py-2.5 pl-3 text-right font-mono text-[#d5d9e0] tabular-nums whitespace-nowrap">
                                {formatNumber(item.quantity)}
                              </td>
                              <td
                                title={needsCompact ? fullValText : undefined}
                                className={`w-px py-2.5 pl-4 text-right font-mono tabular-nums whitespace-nowrap ${
                                  isItemSelected ? 'text-[#f3f5f8]' : 'text-[#667085] line-through'
                                }`}
                              >
                                {displayValText}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 space-y-1.5 border-t border-white/[0.07] pt-3.5">
                    {showPilotOrcaInfo && isPilotActive && selectedPilotGross > 0 && (
                      <>
                        <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-[#98a2b3] tabular-nums">
                          <span>Zwischensumme</span>
                          <span>{formatIsk(selectedPilotGross)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-[#7dd3fc] tabular-nums">
                          <span className="flex items-center gap-1.5">
                            <span>Orca-Tax (−{formattedOrcaRate} %)</span>
                            <span
                              className={`text-[10px] font-semibold uppercase tracking-[0.06em] ${
                                isPilotOrcaPaid ? 'text-[#86efac]' : 'text-[#98a2b3]'
                              }`}
                            >
                              · {isPilotOrcaPaid ? 'Bezahlt' : 'Offen'}
                            </span>
                          </span>
                          <span>−{formatIsk(selectedPilotOrcaTax)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-[#d5d9e0] uppercase">
                        Auszahlung
                      </span>
                      <span
                        title={shouldCompactPilotTotal ? fullPilotTotalText : undefined}
                        className={`font-mono text-lg font-bold tracking-tight tabular-nums whitespace-nowrap ${
                          isPilotActive ? 'text-[#86efac]' : 'text-[#667085]'
                        }`}
                      >
                        {displayedPilotTotal}
                      </span>
                    </div>
                  </div>
                </article>
                );
              })}
            </div>

            {/* Full-Width Summary Card */}
            <section className="panel-modern mt-7 p-6">
              <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.07] pb-4">
                <div className="flex items-baseline gap-3">
                  <h2 className="text-xl font-bold tracking-tight text-[#f3f5f8] uppercase">Summary</h2>
                  {hasPartialSelection && (
                    <span className="font-mono text-[11px] tracking-[0.08em] text-[#7dd3fc] uppercase tabular-nums">
                      Auswahl ({selectedItemCount}/{allItemKeys.length} Items)
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] tracking-[0.12em] text-[#98a2b3] uppercase tabular-nums">
                  {String((exportComputed ?? computed).summary.length).padStart(2, '0')} Ore / Item Types
                </span>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.07] font-mono text-[10px] tracking-[0.14em] text-[#667085] uppercase">
                      <th className="py-2.5 text-left font-medium">Erz / Item</th>
                      <th className="py-2.5 text-right font-medium">Menge</th>
                      <th className="py-2.5 text-right font-medium">Auszahlung / Stück</th>
                      <th className="py-2.5 text-right font-medium">Auszahlung</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(exportComputed ?? computed).summary.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-xs text-[#667085]">
                          Keine Items für den Export ausgewählt.
                        </td>
                      </tr>
                    ) : (
                      (exportComputed ?? computed).summary.map((row) => (
                        <tr key={row.itemName} className="border-b border-white/[0.05] text-[13px] last:border-b-0">
                          <td className="py-3 pr-4 text-[#d5d9e0]">
                            <div className="flex items-center gap-2.5">
                              <OreIcon typeId={row.typeId} name={row.priceItemName} />
                              <span>{row.itemName}</span>
                            </div>
                          </td>
                          <td className="py-3 text-right font-mono text-[#d5d9e0] tabular-nums whitespace-nowrap">
                            {formatNumber(row.quantity)}
                          </td>
                          <td className="py-3 text-right font-mono text-[#d5d9e0] tabular-nums whitespace-nowrap">
                            {row.unitPayoutPrice != null ? formatIsk(row.unitPayoutPrice, true) : '—'}
                          </td>
                          <td className="py-3 text-right font-mono text-[#f3f5f8] tabular-nums whitespace-nowrap">
                            {formatIsk(row.totalPayout)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-4">
                {effectiveOrcaTaxRate > 0 && (exportComputed ?? computed).totalOrcaTax > 0 && (
                  <>
                    <div className="flex items-center justify-between text-xs text-[#98a2b3]">
                      <span className="font-mono uppercase tracking-[0.1em]">Zwischensumme (Loot)</span>
                      <span className="font-mono tabular-nums text-[#d5d9e0]">
                        {formatIsk((exportComputed ?? computed).grossGrandTotal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#bae6fd]">
                      <span className="font-mono uppercase tracking-[0.1em]">
                        Orca-Tax Boost-Anteil ({formattedOrcaRate} % · {orcaTaxablePilots.length}/
                        {activeComputed.pilots.length} Piloten ·{' '}
                        <span
                          className={
                            orcaPaidPilotsCount === orcaTaxablePilots.length && orcaTaxablePilots.length > 0
                              ? 'text-[#86efac]'
                              : 'text-[#7dd3fc]'
                          }
                        >
                          Bezahlt: {orcaPaidPilotsCount}/{orcaTaxablePilots.length}
                        </span>
                        )
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#7dd3fc]">
                        +{formatIsk(activeComputed.totalOrcaTax)}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-xs font-semibold tracking-[0.12em] text-[#d5d9e0] uppercase">
                    {effectiveOrcaTaxRate > 0 && (exportComputed ?? computed).totalOrcaTax > 0
                      ? 'Gesamtauszahlung (Piloten)'
                      : 'Gesamtauszahlung'}
                  </span>
                  <span className="font-mono text-xl font-bold tracking-tight text-[#86efac] tabular-nums">
                    {formatIsk((exportComputed ?? computed).grandTotal)}
                  </span>
                </div>
              </div>
            </section>
          </>
        ) : subView === 'matrix' ? (
          <section className="panel-modern mt-7 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] bg-[#161a22] font-mono text-[11px] text-[#98a2b3] uppercase">
                  <th className="sticky left-0 w-10 bg-[#161a22] px-3 py-3 text-center">
                    <CryoCheckbox
                      checked={allSelected}
                      indeterminate={hasPartialSelection}
                      onChange={() => (allSelected ? selectNoItems() : selectAllItems())}
                      title={allSelected ? 'Alle abwählen' : 'Alle auswählen'}
                      ariaLabel="Alle Items für Export auswählen"
                    />
                  </th>
                  <th className="sticky left-10 bg-[#161a22] px-4 py-3 text-left font-medium">Pilot</th>
                  {matrixData.ores.map((ore) => (
                    <th key={ore} className="px-4 py-3 text-right font-medium whitespace-nowrap">
                      {ore}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right font-semibold text-[#86efac] whitespace-nowrap">Gesamt</th>
                </tr>
              </thead>
              <tbody>
                {matrixData.rows.map((row) => {
                  const pKeys = pilotItemKeysMap.get(row.pilot) ?? [];
                  const pSelCount = pKeys.filter((k) => !excludedPilotItems.has(k)).length;
                  const isAllSel = pKeys.length > 0 && pSelCount === pKeys.length;
                  const isPartSel = pSelCount > 0 && pSelCount < pKeys.length;
                  const isActive = pSelCount > 0;
                  const selectedSum = matrixData.ores.reduce(
                    (acc, ore) => acc + (excludedPilotItems.has(getPilotItemKey(row.pilot, ore)) ? 0 : (row.totals[ore] ?? 0)),
                    0,
                  );
                  return (
                    <tr
                      key={row.pilot}
                      className={`border-b border-white/[0.05] transition-colors last:border-b-0 hover:bg-white/[0.03] ${
                        isActive ? '' : 'opacity-45'
                      }`}
                    >
                      <td className="sticky left-0 bg-[#12151b] px-3 py-2.5 text-center">
                        <CryoCheckbox
                          checked={isAllSel}
                          indeterminate={isPartSel}
                          onChange={() => togglePilot(row.pilot)}
                          ariaLabel={`${row.pilot} für Export auswählen`}
                        />
                      </td>
                      <td className="sticky left-10 bg-[#12151b] px-4 py-2.5 font-medium text-[#f3f5f8] whitespace-nowrap">
                        {row.pilot}
                      </td>
                      {matrixData.ores.map((ore) => {
                        const excluded = excludedPilotItems.has(getPilotItemKey(row.pilot, ore));
                        return (
                          <td
                            key={ore}
                            className={`px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                              excluded ? 'text-[#667085] line-through opacity-50' : 'text-[#d5d9e0]'
                            }`}
                          >
                            {row.totals[ore] ? formatNumber(row.totals[ore]) : '—'}
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#86efac] tabular-nums whitespace-nowrap">
                        {formatNumber(selectedSum)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ) : (
          <section className="mt-7 space-y-5">
            {/* Archived files list */}
            {detail.sourceFiles.length > 0 && (
              <div className="panel-modern p-4">
                <div className="font-mono text-[10px] tracking-[0.14em] text-[#667085] uppercase">
                  Archivierte Export-Dateien (ausgeschnitten & verschoben)
                </div>
                <ul className="mt-2 space-y-1.5 font-mono text-xs text-[#98a2b3]">
                  {detail.sourceFiles.map((f) => (
                    <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] pb-1.5 last:border-b-0 last:pb-0">
                      <span className="text-[#f3f5f8]">{f.originalName}</span>
                      <span className="truncate text-[11px] text-[#667085]">{f.storedPath}</span>
                      <span className="text-[11px] tabular-nums">{f.entryCount} Zeilen</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="panel-modern overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#161a22] font-mono text-[11px] text-[#98a2b3] uppercase">
                    <th className="px-4 py-2.5 text-left font-medium">Zeit</th>
                    <th className="px-4 py-2.5 text-left font-medium">Pilot</th>
                    <th className="px-4 py-2.5 text-left font-medium">Item / Erz</th>
                    <th className="px-4 py-2.5 text-left font-medium">Gruppe</th>
                    <th className="px-4 py-2.5 text-right font-medium">Menge</th>
                    <th className="px-4 py-2.5 text-left font-medium">Quelle</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRaw.map((e) => (
                    <tr key={e.id} className="border-b border-white/[0.05] transition-colors last:border-b-0 hover:bg-white/[0.03]">
                      <td className="px-4 py-2 font-mono text-[#98a2b3] tabular-nums whitespace-nowrap">{e.timestamp}</td>
                      <td className="px-4 py-2 text-[#f3f5f8] whitespace-nowrap">{e.characterName}</td>
                      <td className="px-4 py-2 text-[#d5d9e0] whitespace-nowrap">{e.itemName}</td>
                      <td className="px-4 py-2 text-[#667085] whitespace-nowrap">{e.itemGroup || '—'}</td>
                      <td className="px-4 py-2 text-right font-mono text-[#f3f5f8] tabular-nums whitespace-nowrap">
                        {formatNumber(e.quantity)}
                      </td>
                      <td className="px-4 py-2 font-mono text-[11px] text-[#667085] whitespace-nowrap">{e.sourceFile}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
