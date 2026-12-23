import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ImageDown,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { FleetSession, RegionInfo, SessionDetail } from '../../shared/types.ts';
import {
  canUseCompressedPrice,
  computeFleetPayouts,
  exportCsv,
  formatDateTime,
  formatIsk,
  formatNumber,
  getInitials,
  getPilotItemKey,
  pickLatestLootEntries,
} from '../lib/format.ts';
import { exportPayoutReportImage } from '../lib/exportImage.ts';

type FleetSubView = 'payout' | 'matrix' | 'raw';

interface FleetViewProps {
  detail: SessionDetail | null;
  regions: RegionInfo[];
  syncRunning: boolean;
  onUpdateSession: (
    id: string,
    patch: Partial<Pick<FleetSession, 'name' | 'payoutRate' | 'priceRegionId' | 'status' | 'notes' | 'compressedItems'>>,
  ) => void;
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
  const [exportingImage, setExportingImage] = useState(false);
  const [excludedPilots, setExcludedPilots] = useState<Set<string>>(() => new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hubRegions = useMemo(() => regions.filter((r) => r.isHub), [regions]);
  const sessionId = detail?.session.id ?? null;

  useEffect(() => {
    setExcludedPilots(new Set());
  }, [sessionId]);

  const computed = useMemo(() => {
    if (!detail) return null;
    return computeFleetPayouts(
      detail.entries,
      detail.prices,
      detail.session.payoutRate,
      detail.compressedPrices ?? {},
      detail.session.compressedItems ?? [],
    );
  }, [detail]);

  const exportComputed = useMemo(() => {
    if (!detail) return null;
    if (excludedPilots.size === 0) return computed;
    const selectedEntries = detail.entries.filter((e) => !excludedPilots.has(e.characterName));
    return computeFleetPayouts(
      selectedEntries,
      detail.prices,
      detail.session.payoutRate,
      detail.compressedPrices ?? {},
      detail.session.compressedItems ?? [],
    );
  }, [detail, computed, excludedPilots]);

  const allPilotNames = useMemo(
    () => computed?.pilots.map((p) => p.characterName) ?? [],
    [computed],
  );
  const selectedPilotCount = useMemo(
    () => allPilotNames.filter((n) => !excludedPilots.has(n)).length,
    [allPilotNames, excludedPilots],
  );
  const allSelected = allPilotNames.length > 0 && selectedPilotCount === allPilotNames.length;
  const hasPartialSelection = selectedPilotCount > 0 && selectedPilotCount < allPilotNames.length;

  const togglePilot = (name: string) => {
    setExcludedPilots((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  const selectAllPilots = () => setExcludedPilots(new Set());
  const selectNoPilots = () => setExcludedPilots(new Set(allPilotNames));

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

  const handleExportCsv = () => {
    if (!exportComputed || selectedPilotCount === 0) return;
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
        .filter((r) => !excludedPilots.has(r.pilot))
        .map((r) => [
          r.pilot,
          ...matrixData.ores.map((o) => r.totals[o] ?? 0),
          r.sum,
        ]);
      exportCsv(`${session.name}${suffix}_matrix.csv`, ['Pilot', ...matrixData.ores, 'Gesamtmenge'], rows);
    } else {
      const rows = filteredRaw
        .filter((e) => !excludedPilots.has(e.characterName))
        .map((e) => [e.timestamp, e.characterName, e.itemName, e.quantity, e.itemGroup, e.sourceFile]);
      exportCsv(`${session.name}${suffix}_log.csv`, ['Zeit', 'Pilot', 'Item', 'Menge', 'Gruppe', 'Datei'], rows);
    }
  };

  const handleExportImage = async () => {
    if (!exportComputed || selectedPilotCount === 0) return;
    setExportingImage(true);
    try {
      await exportPayoutReportImage({
        session,
        fileCount: detail.sourceFiles.length,
        pilots: exportComputed.pilots,
        summary: exportComputed.summary,
        grandTotal: exportComputed.grandTotal,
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
                className="mt-1 rounded-lg border border-[#c4b5fd] bg-[#12151b] px-2.5 py-0.5 text-3xl font-bold tracking-tight text-[#f3f5f8] focus:outline-none"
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
                  className="w-20 rounded-lg border border-[#c4b5fd] bg-[#12151b] px-2 py-0.5 text-right font-mono text-2xl font-bold text-[#f3f5f8] tabular-nums focus:outline-none"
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
                className="mt-1 font-mono text-3xl font-bold tracking-tight text-[#f3f5f8] tabular-nums transition-colors hover:text-[#c4b5fd]"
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
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    subView === key ? 'bg-[#1e2430] text-[#f3f5f8]' : 'text-[#98a2b3] hover:text-[#f3f5f8]'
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
              className="rounded-lg border border-white/[0.08] bg-[#171b22] px-3 py-1.5 text-xs text-[#f3f5f8] transition-colors focus:border-[#c4b5fd]/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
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
                className="w-48 rounded-lg border border-white/[0.08] bg-[#171b22] py-1.5 pr-3 pl-8 text-xs text-[#f3f5f8] placeholder-[#667085] transition-colors focus:border-[#93c5fd]/70 focus:outline-none"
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
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#c4b5fd] hover:border-[#c4b5fd]/60 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncRunning ? 'animate-spin' : ''}`} />
              <span>ESI-Preise & Porträts laden</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={detail.entries.length === 0 || selectedPilotCount === 0}
              title={selectedPilotCount === 0 ? 'Mindestens einen Pilot auswählen' : `CSV für ${selectedPilotCount} von ${allPilotNames.length} Pilot(en) exportieren`}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#f3f5f8] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV{hasPartialSelection ? ` (${selectedPilotCount})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportImage()}
              disabled={detail.entries.length === 0 || exportingImage || selectedPilotCount === 0}
              title={selectedPilotCount === 0 ? 'Mindestens einen Pilot auswählen' : `PNG-Report für ${selectedPilotCount} von ${allPilotNames.length} Pilot(en) exportieren`}
              className="btn-modern flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#f3f5f8] disabled:opacity-40 whitespace-nowrap"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>{exportingImage ? 'Erstelle…' : `PNG${hasPartialSelection ? ` (${selectedPilotCount})` : ''}`}</span>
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

        {/* Frozen historical price banner */}
        {isFrozen && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-sky-500/[0.06] px-4 py-2.5 text-xs text-sky-200">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-sky-300" />
              <span>
                <strong className="font-semibold text-sky-100">Session abgeschlossen – Preise eingefroren</strong>
                {session.frozenAt ? ` (Stand: ${formatDateTime(session.frozenAt)})` : ''}.
                {' '}Neue Markt-Abrufe verändern diese Abrechnung nicht mehr.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSession(session.id, { status: 'active' })}
              className="flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-200 transition-colors hover:border-sky-300/60 hover:bg-sky-500/20 hover:text-white whitespace-nowrap"
            >
              <Unlock className="h-3 w-3" />
              <span>Entsperren & live berechnen</span>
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
                className="rounded-lg bg-[#c4b5fd] px-4 py-2 text-xs font-semibold text-[#131022] shadow-[0_0_20px_-6px_rgba(196,181,253,0.4)] transition-colors hover:bg-[#ddd6fe]"
              >
                Datei auswählen
              </button>
            </div>
          </div>
        ) : subView === 'payout' ? (
          <>
            {/* Pilot selection bar */}
            {allPilotNames.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#12151b]/70 px-4 py-2 text-xs">
                <span className="font-mono text-[11px] tracking-[0.06em] text-[#98a2b3] tabular-nums">
                  Export-Auswahl:{' '}
                  <span className={selectedPilotCount > 0 ? 'font-semibold text-[#f3f5f8]' : 'font-semibold text-[#fcd34d]'}>
                    {selectedPilotCount} / {allPilotNames.length}
                  </span>{' '}
                  Piloten
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={selectAllPilots}
                    disabled={allSelected}
                    className="font-medium text-[#93c5fd] transition-colors hover:text-[#bfdbfe] disabled:cursor-default disabled:text-[#667085]"
                  >
                    Alle
                  </button>
                  <button
                    type="button"
                    onClick={selectNoPilots}
                    disabled={selectedPilotCount === 0}
                    className="font-medium text-[#98a2b3] transition-colors hover:text-[#f3f5f8] disabled:cursor-default disabled:text-[#667085]"
                  >
                    Keine
                  </button>
                </div>
              </div>
            )}

            {/* 2-Column Pilot Payout Cards Grid */}
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
              {filteredPilots.map((pilot) => {
                const isSelected = !excludedPilots.has(pilot.characterName);
                return (
                <article
                  key={pilot.characterName}
                  className={`panel-modern flex flex-col p-5 transition-all duration-150 ${
                    isSelected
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
                      <label
                        className="flex cursor-pointer items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] text-[#98a2b3] uppercase select-none hover:text-[#f3f5f8]"
                        title={isSelected ? `${pilot.characterName} vom Export ausschließen` : `${pilot.characterName} für Export auswählen`}
                      >
                        <span>Export</span>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => togglePilot(pilot.characterName)}
                          aria-label={`${pilot.characterName} für Export auswählen`}
                          className="h-3.5 w-3.5 cursor-pointer accent-[#93c5fd]"
                        />
                      </label>
                      <div className="font-mono text-[11px] tracking-[0.1em] text-[#98a2b3] uppercase tabular-nums whitespace-nowrap">
                        {String(pilot.items.length).padStart(2, '0')} Items
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex-1">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.07] font-mono text-[10px] tracking-[0.14em] text-[#667085] uppercase">
                          <th className="pb-2 text-left font-medium">Erz / Item</th>
                          <th className="w-12 pb-2 text-center font-medium" title="Compressed-Preis verwenden">Comp.</th>
                          <th className="pb-2 text-right font-medium">Menge</th>
                          <th className="pb-2 text-right font-medium">Wert</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pilot.items.map((item) => {
                          const canComp = canUseCompressedPrice(item.itemName);
                          const compKey = getPilotItemKey(pilot.characterName, item.itemName);
                          return (
                            <tr key={item.itemName} className="border-b border-white/[0.05] text-[13px] last:border-b-0">
                              <td className="py-2.5 pr-3 text-[#d5d9e0]">
                                <div className="flex items-center gap-2.5">
                                  <OreIcon typeId={item.typeId} name={item.priceItemName} />
                                  <span className="truncate">{item.itemName}</span>
                                </div>
                              </td>
                              <td className="py-2.5 text-center">
                                {canComp ? (
                                  <input
                                    type="checkbox"
                                    checked={item.isCompressed}
                                    disabled={isFrozen}
                                    onChange={() => {
                                      const current = new Set(session.compressedItems ?? []);
                                      if (current.has(compKey)) current.delete(compKey);
                                      else current.add(compKey);
                                      onUpdateSession(session.id, { compressedItems: Array.from(current) });
                                    }}
                                    title={
                                      isFrozen
                                        ? 'Session ist eingefroren – erst entsperren'
                                        : `Für ${pilot.characterName} den Preis von "Compressed ${item.itemName}" nutzen (ignoriert Batch Compressed)`
                                    }
                                    aria-label={`${pilot.characterName} ${item.itemName} als Compressed bewerten`}
                                    className="h-3.5 w-3.5 cursor-pointer accent-[#c4b5fd] disabled:cursor-not-allowed disabled:opacity-50"
                                  />
                                ) : (
                                  <span className="font-mono text-[10px] text-[#667085]">—</span>
                                )}
                              </td>
                              <td className="py-2.5 text-right font-mono text-[#d5d9e0] tabular-nums whitespace-nowrap">
                                {formatNumber(item.quantity)}
                              </td>
                              <td className="py-2.5 text-right font-mono text-[#f3f5f8] tabular-nums whitespace-nowrap">
                                {formatIsk(item.totalPayout)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3.5">
                    <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-[#d5d9e0] uppercase">
                      Auszahlung
                    </span>
                    <span className="font-mono text-lg font-bold tracking-tight text-[#86efac] tabular-nums">
                      {pilot.hasMissingPrice && pilot.totalPayout === 0 ? '—' : formatIsk(pilot.totalPayout)}
                    </span>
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
                    <span className="font-mono text-[11px] tracking-[0.08em] text-[#c4b5fd] uppercase tabular-nums">
                      Auswahl ({selectedPilotCount}/{allPilotNames.length})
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
                          Keine Piloten für den Export ausgewählt.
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

              <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-4">
                <span className="font-mono text-xs font-semibold tracking-[0.12em] text-[#d5d9e0] uppercase">
                  Gesamtauszahlung
                </span>
                <span className="font-mono text-xl font-bold tracking-tight text-[#86efac] tabular-nums">
                  {formatIsk((exportComputed ?? computed).grandTotal)}
                </span>
              </div>
            </section>
          </>
        ) : subView === 'matrix' ? (
          <section className="panel-modern mt-7 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] bg-[#161a22] font-mono text-[11px] text-[#98a2b3] uppercase">
                  <th className="sticky left-0 w-10 bg-[#161a22] px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => (allSelected ? selectNoPilots() : selectAllPilots())}
                      title={allSelected ? 'Alle abwählen' : 'Alle auswählen'}
                      aria-label="Alle Piloten für Export auswählen"
                      className="h-3.5 w-3.5 cursor-pointer accent-[#93c5fd]"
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
                  const isSelected = !excludedPilots.has(row.pilot);
                  return (
                    <tr
                      key={row.pilot}
                      className={`border-b border-white/[0.05] transition-colors last:border-b-0 hover:bg-white/[0.03] ${
                        isSelected ? '' : 'opacity-45'
                      }`}
                    >
                      <td className="sticky left-0 bg-[#12151b] px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => togglePilot(row.pilot)}
                          aria-label={`${row.pilot} für Export auswählen`}
                          className="h-3.5 w-3.5 cursor-pointer accent-[#93c5fd]"
                        />
                      </td>
                      <td className="sticky left-10 bg-[#12151b] px-4 py-2.5 font-medium text-[#f3f5f8] whitespace-nowrap">
                        {row.pilot}
                      </td>
                      {matrixData.ores.map((ore) => (
                        <td key={ore} className="px-4 py-2.5 text-right font-mono text-[#d5d9e0] tabular-nums whitespace-nowrap">
                          {row.totals[ore] ? formatNumber(row.totals[ore]) : '—'}
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#86efac] tabular-nums whitespace-nowrap">
                        {formatNumber(row.sum)}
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
