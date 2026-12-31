import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Factory,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { FleetSession, RegionInfo, SessionDetail, SyncJobStatus } from '../../shared/types.ts';
import {
  ORE_CATEGORY_LABELS,
  REFINERY_CATALOG,
  REFINERY_MATERIALS_BY_NAME,
  findRefineryItemByName,
  toggleCompressedCatalogItem,
  type RefineryCatalogItem,
  type RefineryOreCategory,
} from '../../shared/refineryData.ts';
import {
  DEFAULT_REFINERY_CONFIG,
  PRICE_METRIC_LABELS,
  computeRefineryReport,
  parseOreInputText,
  type RefineryConfig,
  type RefineryFacility,
  type RefineryImplant,
  type RefineryInputEntry,
  type RefineryMarketQuote,
  type RefineryPriceMetric,
  type RefineryRig,
  type RefinerySecurity,
} from '../../shared/refineryMath.ts';
import {
  exportCsv,
  formatIsk,
  formatIskCompactWithUnit,
  formatNumber,
  pickLatestLootEntries,
} from '../lib/format.ts';
import { CryoCheckbox } from './ModernControls.tsx';

type InputMode = 'paste' | 'fleet' | 'manual';

interface RefineryViewProps {
  regions: RegionInfo[];
  defaultRegionId: number;
  sessions: FleetSession[];
  activeSessionId: string | null;
  syncStatus: SyncJobStatus;
  onNotify: (level: 'info' | 'success' | 'warn' | 'error', message: string) => void;
}

interface StoredRefineryState {
  config: RefineryConfig;
  regionId: number;
  orePriceMetric: RefineryPriceMetric;
  materialPriceMetric: RefineryPriceMetric;
  inputMode: InputMode;
  pasteText: string;
  entries: Array<{ name: string; quantity: number }>;
  customOrePrices: Record<string, number>;
  customMaterialPrices: Record<string, number>;
}

const STORAGE_KEY = 'cryo_ops_refinery_state_v1';

const SAMPLE_PASTE_TEXT = [
  'Compressed Veldspar\t45.200',
  'Compressed Scordite\t18.500',
  'Compressed Mordunium\t12.000',
  'Compressed Kernite\t6.400',
].join('\n');

function readStoredState(defaultRegionId: number): StoredRefineryState {
  const fallback: StoredRefineryState = {
    config: DEFAULT_REFINERY_CONFIG,
    regionId: defaultRegionId,
    orePriceMetric: 'buyMax',
    materialPriceMetric: 'sellMin',
    inputMode: 'paste',
    pasteText: '',
    entries: [],
    customOrePrices: {},
    customMaterialPrices: {},
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredRefineryState>;
    const cfg = parsed.config ?? DEFAULT_REFINERY_CONFIG;
    return {
      config: {
        ...DEFAULT_REFINERY_CONFIG,
        ...cfg,
        facility:
          cfg.facility === 'npc' || cfg.facility === 'athanor' || cfg.facility === 'tatara'
            ? cfg.facility
            : DEFAULT_REFINERY_CONFIG.facility,
        rig: cfg.rig === 'none' || cfg.rig === 't1' || cfg.rig === 't2' ? cfg.rig : DEFAULT_REFINERY_CONFIG.rig,
        security:
          cfg.security === 'highsec' || cfg.security === 'lowsec' || cfg.security === 'nullsec'
            ? cfg.security
            : DEFAULT_REFINERY_CONFIG.security,
        implant:
          cfg.implant === 'none' || cfg.implant === 'rx801' || cfg.implant === 'rx802' || cfg.implant === 'rx804'
            ? cfg.implant
            : DEFAULT_REFINERY_CONFIG.implant,
      },
      regionId:
        typeof parsed.regionId === 'number' && Number.isInteger(parsed.regionId) && parsed.regionId > 0
          ? parsed.regionId
          : defaultRegionId,
      orePriceMetric: isPriceMetric(parsed.orePriceMetric) ? parsed.orePriceMetric : 'buyMax',
      materialPriceMetric: isPriceMetric(parsed.materialPriceMetric) ? parsed.materialPriceMetric : 'sellMin',
      inputMode:
        parsed.inputMode === 'paste' || parsed.inputMode === 'fleet' || parsed.inputMode === 'manual'
          ? parsed.inputMode
          : 'paste',
      pasteText: typeof parsed.pasteText === 'string' ? parsed.pasteText : '',
      entries: Array.isArray(parsed.entries)
        ? parsed.entries.filter(
            (e): e is { name: string; quantity: number } =>
              Boolean(e) && typeof e.name === 'string' && typeof e.quantity === 'number' && e.quantity > 0,
          )
        : [],
      customOrePrices: sanitizePriceMap(parsed.customOrePrices),
      customMaterialPrices: sanitizePriceMap(parsed.customMaterialPrices),
    };
  } catch {
    return fallback;
  }
}

function isPriceMetric(val: unknown): val is RefineryPriceMetric {
  return val === 'buyMax' || val === 'sellMin' || val === 'avg5d' || val === 'avg30d' || val === 'latestAvg';
}

function sanitizePriceMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k.toLowerCase()] = v;
    }
  }
  return out;
}

function formatVolumeM3(val: number): string {
  if (!Number.isFinite(val)) return '—';
  if (val >= 1_000_000) {
    return `${(val / 1_000_000).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Mio m³`;
  }
  return `${val.toLocaleString('de-DE', { maximumFractionDigits: val < 10 ? 2 : 1 })} m³`;
}

function parseLocalizedPriceInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/[\u00a0\u202f\s]/g, '');
  if (!cleaned) return null;
  // Accept both German "1.234,56" and English "1234.56" or "1,234.56"
  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // German: dots are thousands, comma is decimal
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // English: commas are thousands, dot is decimal
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    normalized = afterComma.length === 3 && cleaned.indexOf(',') === lastComma && cleaned.length > 4
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  }
  const num = Number(normalized);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function ItemTypeIcon({ typeId, name }: { typeId: number | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (typeId && !failed) {
    return (
      <img
        src={`https://images.evetech.net/types/${typeId}/icon?size=32`}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-4 w-4 shrink-0 rounded-sm object-contain"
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

interface InlinePriceEditorProps {
  itemKey: string;
  marketPrice: number | null;
  manualPrice: number | undefined;
  quote: RefineryMarketQuote | undefined;
  metricLabel: string;
  onChangeManual: (key: string, value: number | null) => void;
}

function InlinePriceEditor({
  itemKey,
  marketPrice,
  manualPrice,
  quote,
  metricLabel,
  onChangeManual,
}: InlinePriceEditorProps) {
  const isManual = typeof manualPrice === 'number' && Number.isFinite(manualPrice);
  const [draft, setDraft] = useState<string>('');
  const [editing, setEditing] = useState(false);

  const tooltipLines = [
    isManual ? `Manueller Preis aktiv: ${formatIsk(manualPrice, true)}` : `Marktpreis (${metricLabel})`,
    quote?.buyMax != null ? `Buy Max: ${formatIsk(quote.buyMax, true)}` : null,
    quote?.sellMin != null ? `Sell Min: ${formatIsk(quote.sellMin, true)}` : null,
    quote?.avg5d != null ? `5T-Ø: ${formatIsk(quote.avg5d, true)}` : null,
    quote?.avg30d != null ? `30T-Ø: ${formatIsk(quote.avg30d, true)}` : null,
    'Klicken, um eigenen Stückpreis (z. B. Off-Market-Angebot) einzutragen',
  ]
    .filter(Boolean)
    .join('\n');

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      if (isManual) onChangeManual(itemKey, null);
      return;
    }
    const parsed = parseLocalizedPriceInput(trimmed);
    if (parsed != null) {
      onChangeManual(itemKey, parsed);
    }
  };

  if (editing) {
    return (
      <div className="inline-flex items-center justify-end gap-1">
        <input
          type="text"
          inputMode="decimal"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(false);
          }}
          placeholder={marketPrice != null ? marketPrice.toFixed(2) : '0.00'}
          aria-label={`Manueller Stückpreis für ${itemKey}`}
          className="w-24 rounded-md border border-[#fbbf24]/65 bg-[#0a0c10] px-2 py-0.5 text-right font-mono text-xs text-[#fef3c7] tabular-nums focus:outline-none"
        />
      </div>
    );
  }

  const displayValue = isManual ? manualPrice : marketPrice;

  return (
    <div className="inline-flex items-center justify-end gap-1" title={tooltipLines}>
      <button
        type="button"
        onClick={() => {
          setDraft(displayValue != null ? String(Number(displayValue.toFixed(2))) : '');
          setEditing(true);
        }}
        className={`group inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs tabular-nums transition-colors ${
          isManual
            ? 'border-[#fbbf24]/50 bg-[#451a03]/70 text-[#fde68a] hover:border-[#fbbf24]'
            : displayValue != null
              ? 'border-white/[0.06] bg-white/[0.02] text-[#e2e8f0] hover:border-[#fbbf24]/45 hover:text-[#fef3c7]'
              : 'border-dashed border-amber-500/35 bg-amber-500/[0.05] text-[#fbbf24]/80 hover:border-[#fbbf24]/70 hover:text-[#fef3c7]'
        }`}
      >
        <span>{displayValue != null ? formatIsk(displayValue, true).replace(' ISK', '') : 'Preis…'}</span>
        <Pencil className="h-2.5 w-2.5 shrink-0 opacity-50 transition-opacity group-hover:opacity-100" />
      </button>
      {isManual && (
        <button
          type="button"
          onClick={() => onChangeManual(itemKey, null)}
          title="Auf Marktpreis zurücksetzen"
          aria-label="Manuellen Preis zurücksetzen"
          className="rounded p-0.5 text-[#98a2b3] transition-colors hover:bg-white/[0.08] hover:text-[#fef3c7]"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

export function RefineryView({
  regions,
  defaultRegionId,
  sessions,
  activeSessionId,
  syncStatus,
  onNotify,
}: RefineryViewProps) {
  const initial = useMemo(() => readStoredState(defaultRegionId), [defaultRegionId]);

  const [config, setConfig] = useState<RefineryConfig>(initial.config);
  const [regionId, setRegionId] = useState<number>(initial.regionId);
  const [orePriceMetric, setOrePriceMetric] = useState<RefineryPriceMetric>(initial.orePriceMetric);
  const [materialPriceMetric, setMaterialPriceMetric] = useState<RefineryPriceMetric>(
    initial.materialPriceMetric,
  );
  const [inputMode, setInputMode] = useState<InputMode>(initial.inputMode);
  const [pasteText, setPasteText] = useState<string>(initial.pasteText);
  const [entries, setEntries] = useState<RefineryInputEntry[]>(() => {
    const out: RefineryInputEntry[] = [];
    for (const saved of initial.entries) {
      const item = findRefineryItemByName(saved.name);
      if (item) out.push({ item, quantity: saved.quantity });
    }
    return out;
  });
  const [unrecognizedLines, setUnrecognizedLines] = useState<string[]>([]);
  const [customOrePrices, setCustomOrePrices] = useState<Record<string, number>>(initial.customOrePrices);
  const [customMaterialPrices, setCustomMaterialPrices] = useState<Record<string, number>>(
    initial.customMaterialPrices,
  );

  // Fleet import state
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    activeSessionId ?? sessions[0]?.id ?? '',
  );
  const [importAsCompressed, setImportAsCompressed] = useState<boolean>(true);
  const [importingSession, setImportingSession] = useState<boolean>(false);

  // Manual add state
  const [manualCategory, setManualCategory] = useState<RefineryOreCategory | 'all'>('all');
  const [manualCompressed, setManualCompressed] = useState<boolean>(true);
  const [manualSearch, setManualSearch] = useState<string>('');
  const [manualSelectedName, setManualSelectedName] = useState<string>('Compressed Veldspar');
  const [manualQty, setManualQty] = useState<string>('10000');

  // Market quotes state
  const [quotesMap, setQuotesMap] = useState<Map<string, RefineryMarketQuote>>(() => new Map());
  const [loadingPrices, setLoadingPrices] = useState<boolean>(false);
  const [syncingEsi, setSyncingEsi] = useState<boolean>(false);
  const [copiedMaterials, setCopiedMaterials] = useState<boolean>(false);
  const prevSyncRunningRef = useRef<boolean>(syncStatus.running);

  // Keep selectedSessionId valid when sessions load
  useEffect(() => {
    if (sessions.length === 0) return;
    if (!selectedSessionId || !sessions.some((s) => s.id === selectedSessionId)) {
      setSelectedSessionId(activeSessionId ?? sessions[0].id);
    }
  }, [sessions, activeSessionId, selectedSessionId]);

  // Persist user state to localStorage
  useEffect(() => {
    const payload: StoredRefineryState = {
      config,
      regionId,
      orePriceMetric,
      materialPriceMetric,
      inputMode,
      pasteText,
      entries: entries.map((e) => ({ name: e.item.name, quantity: e.quantity })),
      customOrePrices,
      customMaterialPrices,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [
    config,
    regionId,
    orePriceMetric,
    materialPriceMetric,
    inputMode,
    pasteText,
    entries,
    customOrePrices,
    customMaterialPrices,
  ]);

  // Collect all unique ore & output material names needed for local price lookup
  const requiredPriceItems = useMemo(() => {
    const map = new Map<string, { name: string; typeId: number | null }>();
    for (const entry of entries) {
      map.set(entry.item.name.toLowerCase(), {
        name: entry.item.name,
        typeId: entry.item.typeId,
      });
      for (const matName of Object.keys(entry.item.yieldsPerBatch)) {
        const lower = matName.toLowerCase();
        if (!map.has(lower)) {
          const def = REFINERY_MATERIALS_BY_NAME.get(matName);
          map.set(lower, { name: matName, typeId: def?.typeId ?? null });
        }
      }
    }
    return Array.from(map.values());
  }, [entries]);

  const requiredItemsKey = useMemo(
    () => requiredPriceItems.map((it) => `${it.name}:${it.typeId ?? ''}`).sort().join('|'),
    [requiredPriceItems],
  );

  const fetchLocalQuotes = useCallback(async () => {
    if (requiredPriceItems.length === 0) {
      setQuotesMap(new Map());
      return;
    }
    setLoadingPrices(true);
    try {
      const res = await fetch('/api/refinery/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionId, items: requiredPriceItems }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { quotes?: Record<string, RefineryMarketQuote> };
      const next = new Map<string, RefineryMarketQuote>();
      if (data.quotes) {
        for (const [k, q] of Object.entries(data.quotes)) {
          next.set(k.toLowerCase(), q);
        }
      }
      setQuotesMap(next);
    } catch {
      // keep existing quotes on transient network error
    } finally {
      setLoadingPrices(false);
    }
  }, [regionId, requiredPriceItems]);

  useEffect(() => {
    void fetchLocalQuotes();
  }, [regionId, requiredItemsKey, fetchLocalQuotes]);

  // Auto-refresh quotes when an ESI price sync finishes
  useEffect(() => {
    if (prevSyncRunningRef.current && !syncStatus.running) {
      void fetchLocalQuotes();
    }
    prevSyncRunningRef.current = syncStatus.running;
  }, [syncStatus.running, fetchLocalQuotes]);

  const report = useMemo(
    () =>
      computeRefineryReport({
        entries,
        config,
        quotesByLowerName: quotesMap,
        orePriceMetric,
        materialPriceMetric,
        customOrePrices,
        customMaterialPrices,
      }),
    [entries, config, quotesMap, orePriceMetric, materialPriceMetric, customOrePrices, customMaterialPrices],
  );

  // Filtered catalog items for manual picker
  const manualCatalogOptions = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return REFINERY_CATALOG.filter((item) => {
      if (item.isCompressed !== manualCompressed) return false;
      if (manualCategory !== 'all' && item.category !== manualCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.baseName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [manualCategory, manualCompressed, manualSearch]);

  useEffect(() => {
    if (manualCatalogOptions.length === 0) return;
    if (!manualCatalogOptions.some((it) => it.name === manualSelectedName)) {
      setManualSelectedName(manualCatalogOptions[0].name);
    }
  }, [manualCatalogOptions, manualSelectedName]);

  const hubRegions = useMemo(() => regions.filter((r) => r.isHub), [regions]);
  const otherRegions = useMemo(() => regions.filter((r) => !r.isHub), [regions]);

  const handleApplyPaste = (rawText: string) => {
    setPasteText(rawText);
    const parsed = parseOreInputText(rawText);
    setEntries(parsed.entries);
    setUnrecognizedLines(parsed.unrecognizedLines);
  };

  const handleLoadSample = () => {
    setInputMode('paste');
    handleApplyPaste(SAMPLE_PASTE_TEXT);
  };

  const handleClearEntries = () => {
    setPasteText('');
    setEntries([]);
    setUnrecognizedLines([]);
  };

  const handleAddManualItem = () => {
    const item = findRefineryItemByName(manualSelectedName);
    const qty = Math.floor(Number(manualQty.replace(/[.,\s]/g, '')));
    if (!item || !Number.isFinite(qty) || qty <= 0) {
      onNotify('warn', 'Bitte ein gültiges Erz und eine positive Menge angeben.');
      return;
    }
    setEntries((prev) => {
      const idx = prev.findIndex((e) => e.item.name.toLowerCase() === item.name.toLowerCase());
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [...prev, { item, quantity: qty }];
    });
  };

  const handleImportFleetSession = async () => {
    if (!selectedSessionId) return;
    setImportingSession(true);
    try {
      const res = await fetch(`/api/sessions/${selectedSessionId}`);
      if (!res.ok) throw new Error('Session konnte nicht geladen werden.');
      const detail = (await res.json()) as SessionDetail;
      const latestEntries = pickLatestLootEntries(detail.entries);
      const totals = new Map<string, { item: RefineryCatalogItem; quantity: number }>();
      let skipped = 0;

      for (const entry of latestEntries) {
        let matched = findRefineryItemByName(entry.itemName);
        if (!matched) {
          skipped++;
          continue;
        }
        if (importAsCompressed && !matched.isCompressed) {
          matched = toggleCompressedCatalogItem(matched);
        }
        const key = matched.name.toLowerCase();
        const prev = totals.get(key);
        if (prev) prev.quantity += entry.quantity;
        else totals.set(key, { item: matched, quantity: entry.quantity });
      }

      const imported = Array.from(totals.values());
      if (imported.length === 0) {
        onNotify('warn', 'In dieser Fleet-Session wurden keine raffinierbaren Erze oder Eis-Einträge gefunden.');
        return;
      }

      setEntries(imported);
      setUnrecognizedLines([]);
      setPasteText(imported.map((e) => `${e.item.name}\t${e.quantity}`).join('\n'));
      onNotify(
        'success',
        `${imported.length} Erz-/Eis-Position(en) aus „${detail.session.name}“ übernommen${skipped > 0 ? ` (${skipped} Nicht-Mining-Einträge übersprungen)` : ''}.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Fleet-Import fehlgeschlagen.');
    } finally {
      setImportingSession(false);
    }
  };

  const handleSyncMissingPrices = async () => {
    if (requiredPriceItems.length === 0) {
      onNotify('info', 'Füge zuerst mindestens ein Erz oder Eis hinzu.');
      return;
    }
    setSyncingEsi(true);
    try {
      const res = await fetch('/api/refinery/sync-prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionId, items: requiredPriceItems }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? 'ESI-Preisabruf konnte nicht gestartet werden.');
      }
      onNotify(
        'info',
        `ESI-Preisabruf für ${data.resolvedCount ?? requiredPriceItems.length} Items gestartet — Preise werden automatisch aktualisiert.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Fehler beim ESI-Preisabruf.');
    } finally {
      setSyncingEsi(false);
    }
  };

  const handleUpdateEntryQty = (itemName: string, nextQty: number) => {
    if (!Number.isFinite(nextQty) || nextQty < 0) return;
    setEntries((prev) =>
      prev.map((e) =>
        e.item.name.toLowerCase() === itemName.toLowerCase()
          ? { ...e, quantity: Math.floor(nextQty) }
          : e,
      ),
    );
  };

  const handleToggleEntryCompressed = (itemName: string) => {
    setEntries((prev) => {
      const idx = prev.findIndex((e) => e.item.name.toLowerCase() === itemName.toLowerCase());
      if (idx < 0) return prev;
      const target = toggleCompressedCatalogItem(prev[idx].item);
      if (target.name === prev[idx].item.name) return prev;
      const existingTargetIdx = prev.findIndex(
        (e, i) => i !== idx && e.item.name.toLowerCase() === target.name.toLowerCase(),
      );
      if (existingTargetIdx >= 0) {
        const next = [...prev];
        next[existingTargetIdx] = {
          ...next[existingTargetIdx],
          quantity: next[existingTargetIdx].quantity + prev[idx].quantity,
        };
        next.splice(idx, 1);
        return next;
      }
      const next = [...prev];
      next[idx] = { item: target, quantity: prev[idx].quantity };
      return next;
    });
  };

  const handleRemoveEntry = (itemName: string) => {
    setEntries((prev) => prev.filter((e) => e.item.name.toLowerCase() !== itemName.toLowerCase()));
  };

  const handleManualOrePrice = (key: string, value: number | null) => {
    setCustomOrePrices((prev) => {
      const next = { ...prev };
      if (value == null) delete next[key];
      else next[key] = value;
      return next;
    });
  };

  const handleManualMaterialPrice = (key: string, value: number | null) => {
    setCustomMaterialPrices((prev) => {
      const next = { ...prev };
      if (value == null) delete next[key];
      else next[key] = value;
      return next;
    });
  };

  const handleResetAllManualPrices = () => {
    setCustomOrePrices({});
    setCustomMaterialPrices({});
    onNotify('info', 'Alle manuellen Preis-Überschreibungen zurückgesetzt.');
  };

  const handleCopyMaterials = async () => {
    if (report.materialRows.length === 0) return;
    const text = report.materialRows.map((m) => `${m.materialName}\t${m.quantity}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMaterials(true);
      setTimeout(() => setCopiedMaterials(false), 1800);
      onNotify('success', 'Mineral-Output in die Zwischenablage kopiert.');
    } catch {
      onNotify('warn', 'Zwischenablage nicht verfügbar.');
    }
  };

  const handleExportCsv = () => {
    if (report.materialRows.length === 0) return;
    const rows = report.materialRows.map((m) => [
      m.materialName,
      m.quantity,
      m.effectiveUnitPrice != null ? m.effectiveUnitPrice.toFixed(2) : '',
      m.isManualPrice ? 'Manuell' : PRICE_METRIC_LABELS[materialPriceMetric],
      m.totalValue != null ? Math.round(m.totalValue) : '',
      m.totalVolumeM3.toFixed(2),
    ]);
    exportCsv(
      `cryo_refinery_${report.defaultYield.effectiveYieldPct.toFixed(1)}pct.csv`,
      ['Material', 'Menge', 'Stückpreis ISK', 'Preisquelle', 'Gesamtwert ISK', 'Volumen m3'],
      rows,
    );
  };

  const hasEntries = report.oreRows.length > 0;
  const missingTotalCount = report.missingOrePriceNames.length + report.missingMaterialPriceNames.length;
  const activeRegionName =
    regions.find((r) => r.regionId === regionId)?.hubName ??
    regions.find((r) => r.regionId === regionId)?.name ??
    `Region ${regionId}`;

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6 lg:px-10">
      <div className="mx-auto max-w-[1440px]">
        {/* Header & Global Pricing Controls */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-5">
          <div>
            <div className="font-mono text-[11px] font-medium tracking-[0.16em] text-[#98a2b3] uppercase">
              EVE Online / Mining & Reprocessing
            </div>
            <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-bold tracking-tight text-[#f3f5f8]">
              <Factory className="h-6 w-6 text-[#fbbf24]" />
              <span>Refinery Calculator</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            {/* Region selector */}
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                Markt-Region
              </span>
              <select
                value={regionId}
                onChange={(e) => setRegionId(Number(e.target.value))}
                className="rounded-lg border border-white/[0.08] bg-[#171b22] px-3 py-1.5 text-xs text-[#f3f5f8] transition-colors focus:border-[#fbbf24]/60 focus:outline-none"
              >
                {hubRegions.length > 0 && (
                  <optgroup label="Trade Hubs">
                    {hubRegions.map((r) => (
                      <option key={r.regionId} value={r.regionId}>
                        {r.hubName ? `${r.hubName} (${r.name})` : r.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherRegions.length > 0 && (
                  <optgroup label="Alle Regionen">
                    {otherRegions.map((r) => (
                      <option key={r.regionId} value={r.regionId}>
                        {r.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>

            {/* Input Ore price metric selector */}
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                Erz-Preisbasis
              </span>
              <select
                value={orePriceMetric}
                onChange={(e) => setOrePriceMetric(e.target.value as RefineryPriceMetric)}
                className="rounded-lg border border-white/[0.08] bg-[#171b22] px-3 py-1.5 text-xs text-[#f3f5f8] transition-colors focus:border-[#fbbf24]/60 focus:outline-none"
              >
                {(Object.keys(PRICE_METRIC_LABELS) as RefineryPriceMetric[]).map((m) => (
                  <option key={m} value={m}>
                    {PRICE_METRIC_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>

            {/* Output Material price metric selector */}
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                Mineral-Preisbasis
              </span>
              <select
                value={materialPriceMetric}
                onChange={(e) => setMaterialPriceMetric(e.target.value as RefineryPriceMetric)}
                className="rounded-lg border border-white/[0.08] bg-[#171b22] px-3 py-1.5 text-xs text-[#f3f5f8] transition-colors focus:border-[#fbbf24]/60 focus:outline-none"
              >
                {(Object.keys(PRICE_METRIC_LABELS) as RefineryPriceMetric[]).map((m) => (
                  <option key={m} value={m}>
                    {PRICE_METRIC_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>

            {/* Fetch ESI Prices Button */}
            <button
              type="button"
              onClick={() => void handleSyncMissingPrices()}
              disabled={syncingEsi || syncStatus.running || requiredPriceItems.length === 0}
              title="Aktuelle Marktpreise (Orders & Historie) für alle aktiven Erze und Output-Mineralien über ESI abrufen"
              className="flex items-center gap-1.5 rounded-lg border border-[#fbbf24]/45 bg-[#451a03]/90 px-3.5 py-1.5 text-xs font-medium text-[#fef3c7] shadow-[0_0_18px_-4px_rgba(251,191,36,0.4)] transition-all hover:border-[#fbbf24]/70 hover:bg-[#78350f]/85 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#fbbf24] ${syncingEsi || syncStatus.running ? 'animate-spin' : ''}`} />
              <span>{syncStatus.running ? 'Lädt ESI…' : 'ESI-Preise laden'}</span>
            </button>
          </div>
        </header>

        {/* Main 2-Column Workspace */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN: Ore Input + Refinery Setup */}
          <div className="space-y-6 lg:col-span-5">
            {/* Ore / Ice Input Card */}
            <section className="panel-modern p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-[#f3f5f8]">
                  Erz- & Eis-Eingabe
                </h2>
                <div className="flex rounded-lg border border-white/[0.08] bg-[#0e1116] p-0.5">
                  {(
                    [
                      ['paste', 'Copy & Paste'],
                      ['fleet', 'Fleet-Session'],
                      ['manual', 'Manuell'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setInputMode(key)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                        inputMode === key
                          ? 'border-[#fbbf24]/40 bg-[#451a03]/85 text-[#fef3c7]'
                          : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {inputMode === 'paste' && (
                <div className="mt-4">
                  <textarea
                    value={pasteText}
                    onChange={(e) => handleApplyPaste(e.target.value)}
                    rows={5}
                    placeholder={'Aus EVE Inventory / Cargo Scan / Mining Ledger einfügen:\nCompressed Veldspar\t45.200\nCompressed Scordite\t18.500\nMordunium\t12.000'}
                    className="w-full resize-y rounded-lg border border-white/[0.08] bg-[#0a0c10] p-3 font-mono text-xs leading-relaxed text-[#f3f5f8] placeholder-[#667085] focus:border-[#fbbf24]/60 focus:outline-none"
                  />
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[#98a2b3] tabular-nums">
                      {entries.length > 0
                        ? `${entries.length} Position(en) erkannt · ${formatNumber(report.totalInputUnits)} Stk`
                        : 'Unterstützt EVE Tab-Kopien, Stückzahl vorne/hinten & Komprimiert'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleLoadSample}
                        className="btn-modern flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#d5d9e0]"
                      >
                        <ClipboardPaste className="h-3 w-3 text-[#fbbf24]" />
                        <span>Beispiel</span>
                      </button>
                      {entries.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearEntries}
                          className="btn-modern flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#98a2b3] hover:text-[#fda4af]"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Leeren</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {unrecognizedLines.length > 0 && (
                    <div className="mt-2.5 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-200">
                      {unrecognizedLines.length} Zeile(n) nicht als Mining-Erz/Eis erkannt:{' '}
                      <span className="font-mono text-amber-100/90">
                        {unrecognizedLines.slice(0, 3).join(' · ')}
                        {unrecognizedLines.length > 3 ? '…' : ''}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {inputMode === 'fleet' && (
                <div className="mt-4 space-y-3">
                  {sessions.length === 0 ? (
                    <p className="rounded-lg border border-white/[0.06] bg-[#0a0c10] p-3 text-xs text-[#98a2b3]">
                      Noch keine Fleet-Sessions vorhanden. Lege zuerst im Tab „Aktive Fleet & Mining“ eine Session an.
                    </p>
                  ) : (
                    <>
                      <label className="block">
                        <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                          Fleet-Session auswählen
                        </span>
                        <select
                          value={selectedSessionId}
                          onChange={(e) => setSelectedSessionId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-3 py-2 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                        >
                          {sessions.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.pilotCount} Piloten · {s.entryCount} Einträge)
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#d5d9e0] select-none">
                        <CryoCheckbox
                          checked={importAsCompressed}
                          onChange={() => setImportAsCompressed((v) => !v)}
                          ariaLabel="Erze beim Import als Compressed bewerten"
                        />
                        <span>Als Compressed-Variante übernehmen (gleicher Output, 1/100 Volumen)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleImportFleetSession()}
                        disabled={!selectedSessionId || importingSession}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#fbbf24]/45 bg-[#451a03]/85 px-3.5 py-2 text-xs font-medium text-[#fef3c7] transition-all hover:bg-[#78350f]/80 disabled:opacity-45"
                      >
                        <Layers className="h-3.5 w-3.5 text-[#fbbf24]" />
                        <span>{importingSession ? 'Importiere…' : 'Erze aus Fleet-Session übernehmen'}</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              {inputMode === 'manual' && (
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                        Kategorie
                      </span>
                      <select
                        value={manualCategory}
                        onChange={(e) => setManualCategory(e.target.value as RefineryOreCategory | 'all')}
                        className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                      >
                        <option value="all">Alle Mining-Typen</option>
                        {(Object.keys(ORE_CATEGORY_LABELS) as RefineryOreCategory[]).map((cat) => (
                          <option key={cat} value={cat}>
                            {ORE_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                        Filter
                      </span>
                      <input
                        type="text"
                        value={manualSearch}
                        onChange={(e) => setManualSearch(e.target.value)}
                        placeholder="z. B. Mordunium, Ice…"
                        className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 text-xs text-[#f3f5f8] placeholder-[#667085] focus:border-[#fbbf24]/60 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d5d9e0] select-none">
                      <CryoCheckbox
                        checked={manualCompressed}
                        onChange={() => setManualCompressed((v) => !v)}
                        ariaLabel="Compressed-Varianten anzeigen"
                      />
                      <span>Compressed-Varianten</span>
                    </label>
                    <span className="font-mono text-[11px] text-[#667085] tabular-nums">
                      {manualCatalogOptions.length} Einträge
                    </span>
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <select
                      value={manualSelectedName}
                      onChange={(e) => setManualSelectedName(e.target.value)}
                      className="col-span-7 rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-2 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                    >
                      {manualCatalogOptions.map((it) => (
                        <option key={it.name} value={it.name}>
                          {it.name}
                          {it.bonusPct > 0 ? ` (+${it.bonusPct}%)` : it.bonusPct < 0 ? ` (${it.bonusPct}%)` : ''}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      step={100}
                      value={manualQty}
                      onChange={(e) => setManualQty(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddManualItem();
                      }}
                      placeholder="Menge"
                      className="col-span-3 rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-2 text-right font-mono text-xs text-[#f3f5f8] tabular-nums focus:border-[#fbbf24]/60 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualItem}
                      className="col-span-2 flex items-center justify-center rounded-lg border border-[#fbbf24]/45 bg-[#451a03]/85 px-2 py-2 text-xs font-semibold text-[#fef3c7] transition-all hover:bg-[#78350f]/80"
                      title="Zur Berechnung hinzufügen"
                    >
                      <Plus className="h-4 w-4 text-[#fbbf24]" />
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Refinery Setup Card */}
            <section className="panel-modern p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-[#f3f5f8]">
                  Refinery-Setup
                </h2>
                <button
                  type="button"
                  onClick={() => setConfig(DEFAULT_REFINERY_CONFIG)}
                  title="Standard-Setup (Nullsec Tatara T2 + Max Skills + RX-804) wiederherstellen"
                  className="flex items-center gap-1 text-[11px] text-[#98a2b3] transition-colors hover:text-[#fef3c7]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Max-Preset</span>
                </button>
              </div>

              {/* Structure Type */}
              <div className="mt-4">
                <div className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                  Station / Upwell-Struktur
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg border border-white/[0.08] bg-[#0e1116] p-1">
                  {(
                    [
                      ['tatara', 'Tatara (+5,5 %)'],
                      ['athanor', 'Athanor (+2 %)'],
                      ['npc', 'NPC-Station'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, facility: val as RefineryFacility }))}
                      className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                        config.facility === val
                          ? 'border-[#fbbf24]/45 bg-[#451a03]/90 text-[#fef3c7]'
                          : 'border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Facility Modifiers */}
              {config.facility === 'npc' ? (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                      NPC-Corp Standing (0–10)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.1}
                      value={config.npcStanding}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          npcStanding: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-3 py-1.5 font-mono text-xs text-[#f3f5f8] tabular-nums focus:border-[#fbbf24]/60 focus:outline-none"
                    />
                  </label>
                  <div className="flex flex-col justify-end rounded-lg border border-white/[0.06] bg-[#0a0c10] px-3 py-1.5">
                    <span className="font-mono text-[10px] text-[#667085] uppercase">NPC-Steuer</span>
                    <span className="font-mono text-sm font-semibold text-[#fef3c7] tabular-nums">
                      {report.facilityTaxPct.toLocaleString('de-DE', { maximumFractionDigits: 2 })} %
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  <label className="block">
                    <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                      Rig
                    </span>
                    <select
                      value={config.rig}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, rig: e.target.value as RefineryRig }))
                      }
                      className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                    >
                      <option value="none">Kein Rig (+0)</option>
                      <option value="t1">T1 Rig (+1)</option>
                      <option value="t2">T2 Rig (+3)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                      Security
                    </span>
                    <select
                      value={config.security}
                      disabled={config.rig === 'none'}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, security: e.target.value as RefinerySecurity }))
                      }
                      title={
                        config.rig === 'none'
                          ? 'Security-Multiplikator greift in EVE nur mit installiertem Rig'
                          : 'System-Sicherheitsstatus'
                      }
                      className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none disabled:opacity-45"
                    >
                      <option value="highsec">Highsec (1,00×)</option>
                      <option value="lowsec">Lowsec (1,06×)</option>
                      <option value="nullsec">Nullsec / WH (1,12×)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                      Steuer (%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={config.structureTaxPct}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          structureTaxPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 text-right font-mono text-xs text-[#f3f5f8] tabular-nums focus:border-[#fbbf24]/60 focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {/* Skills */}
              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                    Reprocessing
                  </span>
                  <select
                    value={config.reprocessingLevel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, reprocessingLevel: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                  >
                    {[0, 1, 2, 3, 4, 5].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Lvl {lvl} (+{lvl * 3}%)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                    Efficiency
                  </span>
                  <select
                    value={config.efficiencyLevel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, efficiencyLevel: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                  >
                    {[0, 1, 2, 3, 4, 5].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Lvl {lvl} (+{lvl * 2}%)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                    Ore / Ice Spec
                  </span>
                  <select
                    value={config.specializationLevel}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, specializationLevel: Number(e.target.value) }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                  >
                    {[0, 1, 2, 3, 4, 5].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Lvl {lvl} (+{lvl * 2}%)
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Implant & Effective Yield Readout */}
              <div className="mt-4 grid grid-cols-12 items-end gap-3">
                <label className="col-span-6 block">
                  <span className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                    Implantat (Slot 6)
                  </span>
                  <select
                    value={config.implant}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, implant: e.target.value as RefineryImplant }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#171b22] px-2.5 py-2 text-xs text-[#f3f5f8] focus:border-[#fbbf24]/60 focus:outline-none"
                  >
                    <option value="none">Kein Implantat (0 %)</option>
                    <option value="rx801">RX-801 (+1 %)</option>
                    <option value="rx802">RX-802 (+2 %)</option>
                    <option value="rx804">RX-804 (+4 %)</option>
                  </select>
                </label>

                <div className="col-span-6 rounded-lg border border-[#fbbf24]/40 bg-[#451a03]/55 px-3 py-2 text-right shadow-[0_0_20px_-8px_rgba(251,191,36,0.45)]">
                  <div className="font-mono text-[10px] tracking-[0.12em] text-[#fde68a]/80 uppercase">
                    Effektiver Yield
                  </div>
                  <div className="font-mono text-lg font-bold text-[#fef3c7] tabular-nums leading-tight">
                    {report.defaultYield.effectiveYieldPct.toLocaleString('de-DE', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    %
                  </div>
                </div>
              </div>

              <div className="mt-3 border-t border-white/[0.06] pt-2.5 font-mono text-[11px] text-[#667085] tabular-nums">
                Formel: {report.defaultYield.baseStationPct + report.defaultYield.rigBonusPct}% Basis
                {report.defaultYield.structureMultiplier > 1
                  ? ` × ${report.defaultYield.structureMultiplier.toFixed(3)} Struktur`
                  : ''}
                {report.defaultYield.securityMultiplier > 1
                  ? ` × ${report.defaultYield.securityMultiplier.toFixed(2)} Sec`
                  : ''}
                {' × '}
                {(
                  report.defaultYield.reprocessingMultiplier *
                  report.defaultYield.efficiencyMultiplier *
                  report.defaultYield.specializationMultiplier
                ).toFixed(4)}{' '}
                Skills
                {report.defaultYield.implantMultiplier > 1
                  ? ` × ${report.defaultYield.implantMultiplier.toFixed(2)} Implant`
                  : ''}
                {' · '}Steuer {report.facilityTaxPct.toLocaleString('de-DE', { maximumFractionDigits: 2 })}%
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Verdict Banner, Per-Ore Editable Breakdown, Mineral Output */}
          <div className="space-y-6 lg:col-span-7">
            {/* Decision Verdict Banner */}
            <section
              className={`rounded-xl border p-5 transition-colors ${
                !hasEntries || report.verdict === 'no_price'
                  ? 'border-white/[0.08] bg-[#12151b]'
                  : report.verdict === 'refine'
                    ? 'border-[#4ade80]/35 bg-[#064e3b]/30 shadow-[0_0_28px_-12px_rgba(34,197,94,0.35)]'
                    : report.verdict === 'sell_raw'
                      ? 'border-[#fda4af]/35 bg-[#4c0519]/30 shadow-[0_0_28px_-12px_rgba(251,113,133,0.3)]'
                      : 'border-[#fbbf24]/30 bg-[#451a03]/25'
              }`}
            >
              {!hasEntries ? (
                <div className="py-4 text-center">
                  <div className="text-sm font-semibold text-[#f3f5f8]">
                    Noch keine Erze oder Eis eingegeben
                  </div>
                  <p className="mx-auto mt-1.5 max-w-md text-xs text-[#98a2b3]">
                    Füge links Erze per Copy & Paste aus EVE ein, übernimm eine Fleet-Session oder teste den Rechner direkt mit einem Beispiel.
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#fbbf24]/45 bg-[#451a03]/85 px-3.5 py-1.5 text-xs font-medium text-[#fef3c7] transition-all hover:bg-[#78350f]/80"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5 text-[#fbbf24]" />
                    <span>Beispiel-Erze laden</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <div className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                        Eingabe / Erz-Wert ({activeRegionName})
                      </div>
                      <div className="mt-1 font-mono text-xl font-bold text-[#f3f5f8] tabular-nums">
                        {report.totalInputValue > 0 ? formatIsk(report.totalInputValue) : '—'}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#98a2b3] tabular-nums">
                        {PRICE_METRIC_LABELS[orePriceMetric]}
                        {report.totalLeftoverUnits > 0
                          ? ` · Rest: ${formatNumber(report.totalLeftoverUnits)} Stk`
                          : ''}
                      </div>
                    </div>

                    <div>
                      <div className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                        Refined Output (Netto)
                      </div>
                      <div className="mt-1 font-mono text-xl font-bold text-[#f3f5f8] tabular-nums">
                        {report.totalNetRefinedValue > 0 ? formatIsk(report.totalNetRefinedValue) : '—'}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#98a2b3] tabular-nums">
                        {PRICE_METRIC_LABELS[materialPriceMetric]}
                        {report.totalTaxCost > 0
                          ? ` · Steuer −${formatIskCompactWithUnit(report.totalTaxCost)}`
                          : ''}
                      </div>
                    </div>

                    <div className="sm:text-right">
                      <div className="font-mono text-[10px] tracking-[0.12em] text-[#98a2b3] uppercase">
                        Ergebnis
                      </div>
                      {report.verdict === 'no_price' ? (
                        <div className="mt-1 font-mono text-sm font-semibold text-[#fbbf24]">
                          Preise fehlen
                        </div>
                      ) : (
                        <>
                          <div
                            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                              report.verdict === 'refine'
                                ? 'text-[#86efac]'
                                : report.verdict === 'sell_raw'
                                  ? 'text-[#fda4af]'
                                  : 'text-[#fde68a]'
                            }`}
                          >
                            {report.netDeltaIsk >= 0 ? '+' : ''}
                            {formatIsk(report.netDeltaIsk)}
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                              report.verdict === 'refine'
                                ? 'text-[#86efac]'
                                : report.verdict === 'sell_raw'
                                  ? 'text-[#fda4af]'
                                  : 'text-[#fde68a]'
                            }`}
                          >
                            {report.netDeltaPct != null
                              ? `${report.netDeltaPct >= 0 ? '+' : ''}${report.netDeltaPct.toLocaleString('de-DE', {
                                  minimumFractionDigits: 1,
                                  maximumFractionDigits: 1,
                                })} % — `
                              : ''}
                            {report.verdict === 'refine'
                              ? 'Refinen lohnt sich'
                              : report.verdict === 'sell_raw'
                                ? 'Roh / Compressed verkaufen'
                                : 'Ausgeglichen'}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Secondary bar: Volume Hauling Delta & Custom Price Reset */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#98a2b3] tabular-nums">
                      <span>Volumen:</span>
                      <strong className="text-[#e2e8f0]">{formatVolumeM3(report.totalInputVolumeM3)}</strong>
                      <ArrowRight className="h-3 w-3 text-[#667085]" />
                      <strong className="text-[#e2e8f0]">{formatVolumeM3(report.totalOutputVolumeM3)}</strong>
                      {loadingPrices && <span className="text-[#fbbf24]">· aktualisiere Preise…</span>}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {report.manualOverrideCount > 0 && (
                        <button
                          type="button"
                          onClick={handleResetAllManualPrices}
                          className="flex items-center gap-1 font-mono text-[11px] text-[#fde68a] transition-colors hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{report.manualOverrideCount} manuelle Preise zurücksetzen</span>
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Missing prices banner */}
            {hasEntries && missingTotalCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] px-4 py-2.5 text-xs text-amber-100">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#fbbf24]" />
                  <span>
                    Für <strong>{missingTotalCount}</strong> Item(s) fehlt in <strong>{activeRegionName}</strong> der gewählte Marktpreis ({PRICE_METRIC_LABELS[orePriceMetric]} / {PRICE_METRIC_LABELS[materialPriceMetric]}). Du kannst Preise über ESI laden oder unten direkt von Hand eintragen.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSyncMissingPrices()}
                  disabled={syncingEsi || syncStatus.running}
                  className="font-semibold text-[#fbbf24] underline hover:text-[#fde68a] disabled:opacity-45 whitespace-nowrap"
                >
                  Jetzt via ESI laden
                </button>
              </div>
            )}

            {/* Per-Ore Input & Custom Off-Market Price Table */}
            {hasEntries && (
              <section className="panel-modern p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.07] pb-3">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight text-[#f3f5f8]">
                      Einzel-Erz-Bewertung & Eigene Preise
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[#98a2b3]">
                      Klicke auf einen Stückpreis, um z. B. ein Off-Market-Angebot direkt durchzurechnen.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[#98a2b3] tabular-nums">
                    {report.oreRows.length} Position(en)
                  </span>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.07] font-mono text-[10px] tracking-[0.12em] text-[#667085] uppercase">
                        <th className="py-2 pr-3 text-left font-medium">Erz / Eis</th>
                        <th className="px-2 py-2 text-right font-medium">Menge</th>
                        <th className="px-2 py-2 text-right font-medium">Stückpreis (ISK)</th>
                        <th className="px-2 py-2 text-right font-medium">Eingabewert</th>
                        <th className="px-2 py-2 text-right font-medium">Refined (Netto)</th>
                        <th className="py-2 pl-2 text-right font-medium">Empfehlung</th>
                        <th className="w-7 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {report.oreRows.map((row) => {
                        const key = row.item.name.toLowerCase();
                        return (
                          <tr
                            key={row.item.name}
                            className="border-b border-white/[0.05] transition-colors last:border-b-0 hover:bg-white/[0.02]"
                          >
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2">
                                <ItemTypeIcon typeId={row.typeId} name={row.item.name} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 font-medium text-[#f3f5f8]">
                                    <span className="truncate">{row.item.name}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleEntryCompressed(row.item.name)}
                                      title={
                                        row.item.isCompressed
                                          ? 'Auf unkomprimierte Variante wechseln'
                                          : 'Auf Compressed-Variante wechseln'
                                      }
                                      className={`shrink-0 font-mono text-[10px] transition-colors ${
                                        row.item.isCompressed
                                          ? 'text-[#7dd3fc] hover:text-white'
                                          : 'text-[#667085] hover:text-[#7dd3fc]'
                                      }`}
                                    >
                                      {row.item.isCompressed ? '[C]' : '[Roh]'}
                                    </button>
                                  </div>
                                  <div className="font-mono text-[10px] text-[#667085] tabular-nums">
                                    {formatNumber(row.batches)}×{row.item.batchSize}
                                    {row.leftoverQty > 0 && (
                                      <span className="text-[#fbbf24]">
                                        {' '}· Rest {formatNumber(row.leftoverQty)}
                                      </span>
                                    )}
                                    {' · '}
                                    {formatVolumeM3(row.inputVolumeM3)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-right">
                              <input
                                type="number"
                                min={0}
                                step={row.item.batchSize}
                                value={row.quantity}
                                onChange={(e) => handleUpdateEntryQty(row.item.name, Number(e.target.value))}
                                aria-label={`Menge für ${row.item.name}`}
                                className="w-24 rounded-md border border-white/[0.07] bg-[#0e1116] px-2 py-0.5 text-right font-mono text-xs text-[#e2e8f0] tabular-nums focus:border-[#fbbf24]/60 focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-2.5 text-right whitespace-nowrap">
                              <InlinePriceEditor
                                itemKey={key}
                                marketPrice={row.marketUnitPrice}
                                manualPrice={customOrePrices[key]}
                                quote={quotesMap.get(key)}
                                metricLabel={PRICE_METRIC_LABELS[orePriceMetric]}
                                onChangeManual={handleManualOrePrice}
                              />
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[#d5d9e0] tabular-nums whitespace-nowrap">
                              {row.inputValue != null ? formatIskCompactWithUnit(row.inputValue) : '—'}
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono text-[#f3f5f8] tabular-nums whitespace-nowrap">
                              {row.netRefinedValue != null
                                ? formatIskCompactWithUnit(row.netRefinedValue)
                                : '—'}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono tabular-nums whitespace-nowrap">
                              {row.verdict === 'no_price' ? (
                                <span className="text-[#667085]">—</span>
                              ) : row.verdict === 'refine' ? (
                                <span className="font-semibold text-[#86efac]">
                                  Refinen{' '}
                                  {row.deltaPct != null
                                    ? `+${row.deltaPct.toLocaleString('de-DE', { maximumFractionDigits: 1 })}%`
                                    : ''}
                                </span>
                              ) : row.verdict === 'sell_raw' ? (
                                <span className="font-semibold text-[#fda4af]">
                                  Roh{' '}
                                  {row.deltaPct != null
                                    ? `${row.deltaPct.toLocaleString('de-DE', { maximumFractionDigits: 1 })}%`
                                    : ''}
                                </span>
                              ) : (
                                <span className="text-[#fde68a]">±0%</span>
                              )}
                            </td>
                            <td className="py-2.5 pl-1 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveEntry(row.item.name)}
                                title={`${row.item.name} entfernen`}
                                aria-label={`${row.item.name} entfernen`}
                                className="rounded p-1 text-[#667085] transition-colors hover:bg-white/[0.06] hover:text-[#fda4af]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Mineral / Ice / Moon Output Table */}
            {report.materialRows.length > 0 && (
              <section className="panel-modern p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight text-[#f3f5f8]">
                      Mineral- & Material-Output
                    </h2>
                    <p className="mt-0.5 font-mono text-[11px] text-[#98a2b3] tabular-nums">
                      {report.materialRows.length} Material(ien) · Gesamtvolumen{' '}
                      {formatVolumeM3(report.totalOutputVolumeM3)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMaterials()}
                      className="btn-modern flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#f3f5f8]"
                    >
                      {copiedMaterials ? (
                        <Check className="h-3.5 w-3.5 text-[#86efac]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedMaterials ? 'Kopiert' : 'Kopieren'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="btn-modern flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#f3f5f8]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>CSV</span>
                    </button>
                  </div>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.07] font-mono text-[10px] tracking-[0.12em] text-[#667085] uppercase">
                        <th className="py-2 pr-3 text-left font-medium">Material</th>
                        <th className="px-2 py-2 text-right font-medium">Menge</th>
                        <th className="px-2 py-2 text-right font-medium">Stückpreis (ISK)</th>
                        <th className="px-2 py-2 text-right font-medium">Gesamtwert</th>
                        <th className="py-2 pl-2 text-right font-medium">Anteil</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.materialRows.map((mat) => {
                        const key = mat.materialName.toLowerCase();
                        return (
                          <tr
                            key={mat.materialName}
                            className="border-b border-white/[0.05] transition-colors last:border-b-0 hover:bg-white/[0.02]"
                          >
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2.5">
                                <ItemTypeIcon typeId={mat.typeId} name={mat.materialName} />
                                <div>
                                  <div className="font-medium text-[#f3f5f8]">{mat.materialName}</div>
                                  <div className="font-mono text-[10px] text-[#667085] tabular-nums">
                                    {formatVolumeM3(mat.totalVolumeM3)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-medium text-[#e2e8f0] tabular-nums whitespace-nowrap">
                              {formatNumber(mat.quantity)}
                            </td>
                            <td className="px-2 py-2.5 text-right whitespace-nowrap">
                              <InlinePriceEditor
                                itemKey={key}
                                marketPrice={mat.marketUnitPrice}
                                manualPrice={customMaterialPrices[key]}
                                quote={quotesMap.get(key)}
                                metricLabel={PRICE_METRIC_LABELS[materialPriceMetric]}
                                onChangeManual={handleManualMaterialPrice}
                              />
                            </td>
                            <td className="px-2 py-2.5 text-right font-mono font-medium text-[#f3f5f8] tabular-nums whitespace-nowrap">
                              {mat.totalValue != null ? formatIsk(mat.totalValue) : '—'}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono text-[#98a2b3] tabular-nums whitespace-nowrap">
                              {mat.sharePct != null
                                ? `${mat.sharePct.toLocaleString('de-DE', {
                                    minimumFractionDigits: 1,
                                    maximumFractionDigits: 1,
                                  })} %`
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Output Totals Footer */}
                <div className="mt-4 space-y-1.5 border-t border-white/[0.07] pt-3.5 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between text-[#98a2b3]">
                    <span>Brutto-Materialwert</span>
                    <span className="text-[#e2e8f0]">{formatIsk(report.totalGrossRefinedValue)}</span>
                  </div>
                  {report.facilityTaxPct > 0 && (
                    <div className="flex items-center justify-between text-[#fde68a]">
                      <span>
                        Raffinerie-Steuer (−
                        {report.facilityTaxPct.toLocaleString('de-DE', { maximumFractionDigits: 2 })} %)
                      </span>
                      <span>−{formatIsk(report.totalTaxCost)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1 text-sm font-bold">
                    <span className="text-[#d5d9e0]">Netto-Output-Wert</span>
                    <span className="text-[#86efac]">{formatIsk(report.totalNetRefinedValue)}</span>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
