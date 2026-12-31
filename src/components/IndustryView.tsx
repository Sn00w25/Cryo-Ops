import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Clock,
  Cog,
  Download,
  FlaskConical,
  Globe,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type {
  ExcludeFlags,
  IndustryActivity,
  IndustryBlueprintEvaluation,
  IndustryBlueprintSummary,
  PiSchematicEvaluation,
  RegionInfo,
  SyncJobStatus,
} from '../../shared/types.ts';
import {
  exportCsv,
  formatDurationSeconds,
  formatIsk,
  formatIskCompact,
  formatNumber,
  formatPct,
  formatVolumeM3,
} from '../lib/format.ts';
import { CryoCheckbox } from './ModernControls.tsx';

type IndustrySubTab = 'blueprints' | 'pi';
type PriceMetric = 'sellMin' | 'buyMax' | 'avg30d';
type PiSortKey = 'isk_hr' | 'margin' | 'profit_cycle' | 'tier';

interface FacilityPreset {
  id: string;
  label: string;
  matBonusPct: number;
  timeBonusPct: number;
  activityHint?: IndustryActivity;
}

const FACILITY_PRESETS: FacilityPreset[] = [
  { id: 'npc', label: 'NPC Station (0% Mat / 0% Zeit)', matBonusPct: 0, timeBonusPct: 0 },
  { id: 'raitaru_t1', label: 'Raitaru · T1 HS Rig (2,98% / 32%)', matBonusPct: 2.98, timeBonusPct: 32, activityHint: 'manufacturing' },
  { id: 'azbel_t1', label: 'Azbel · T1 HS Rig (2,98% / 36%)', matBonusPct: 2.98, timeBonusPct: 36, activityHint: 'manufacturing' },
  { id: 'sotiyo_t2', label: 'Sotiyo · T2 NS Rig (5,98% / 47,2%)', matBonusPct: 5.98, timeBonusPct: 47.2, activityHint: 'manufacturing' },
  { id: 'athanor_rx_t1', label: 'Athanor · Reaction T1 (2,0% / 20%)', matBonusPct: 2.0, timeBonusPct: 20, activityHint: 'reaction' },
  { id: 'tatara_rx_t2', label: 'Tatara · Reaction T2 (2,4% / 40%)', matBonusPct: 2.4, timeBonusPct: 40, activityHint: 'reaction' },
  { id: 'custom', label: 'Eigene Struktur-Boni', matBonusPct: 0, timeBonusPct: 0 },
];

const STORAGE_KEY = 'cryo_ops_industry_v1';

interface StoredIndustryState {
  subTab: IndustrySubTab;
  regionId: number;
  activityFilter: 'all' | IndustryActivity;
  selectedBpId: number | null;
  selectedBpActivity: IndustryActivity;
  runs: string;
  meLevel: string;
  teLevel: string;
  facilityPreset: string;
  facilityMatBonus: string;
  facilityTimeBonus: string;
  systemCostIndex: string;
  facilityTax: string;
  salesTax: string;
  inputMetric: PriceMetric;
  outputMetric: PriceMetric;
  piTier: number | null;
  pocoTax: string;
  includeImportTax: boolean;
  piSort: PiSortKey;
}

function readStoredState(defaultRegionId: number): StoredIndustryState {
  const defaults: StoredIndustryState = {
    subTab: 'blueprints',
    regionId: defaultRegionId,
    activityFilter: 'all',
    selectedBpId: 588, // Rifter Blueprint or fallback to first search result
    selectedBpActivity: 'manufacturing',
    runs: '10',
    meLevel: '10',
    teLevel: '20',
    facilityPreset: 'raitaru_t1',
    facilityMatBonus: '2.98',
    facilityTimeBonus: '32',
    systemCostIndex: '3.0',
    facilityTax: '0.25',
    salesTax: '3.6',
    inputMetric: 'sellMin',
    outputMetric: 'sellMin',
    piTier: null,
    pocoTax: '10',
    includeImportTax: true,
    piSort: 'isk_hr',
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw) as Partial<StoredIndustryState>;
    const validMetric = (m: unknown, fb: PriceMetric): PriceMetric =>
      m === 'sellMin' || m === 'buyMax' || m === 'avg30d' ? m : fb;
    return {
      subTab: p.subTab === 'pi' ? 'pi' : 'blueprints',
      regionId:
        typeof p.regionId === 'number' && Number.isInteger(p.regionId) && p.regionId > 0
          ? p.regionId
          : defaults.regionId,
      activityFilter:
        p.activityFilter === 'manufacturing' || p.activityFilter === 'reaction'
          ? p.activityFilter
          : 'all',
      selectedBpId:
        typeof p.selectedBpId === 'number' && Number.isInteger(p.selectedBpId) && p.selectedBpId > 0
          ? p.selectedBpId
          : defaults.selectedBpId,
      selectedBpActivity: p.selectedBpActivity === 'reaction' ? 'reaction' : 'manufacturing',
      runs: typeof p.runs === 'string' ? p.runs : defaults.runs,
      meLevel: typeof p.meLevel === 'string' ? p.meLevel : defaults.meLevel,
      teLevel: typeof p.teLevel === 'string' ? p.teLevel : defaults.teLevel,
      facilityPreset: typeof p.facilityPreset === 'string' ? p.facilityPreset : defaults.facilityPreset,
      facilityMatBonus: typeof p.facilityMatBonus === 'string' ? p.facilityMatBonus : defaults.facilityMatBonus,
      facilityTimeBonus: typeof p.facilityTimeBonus === 'string' ? p.facilityTimeBonus : defaults.facilityTimeBonus,
      systemCostIndex: typeof p.systemCostIndex === 'string' ? p.systemCostIndex : defaults.systemCostIndex,
      facilityTax: typeof p.facilityTax === 'string' ? p.facilityTax : defaults.facilityTax,
      salesTax: typeof p.salesTax === 'string' ? p.salesTax : defaults.salesTax,
      inputMetric: validMetric(p.inputMetric, defaults.inputMetric),
      outputMetric: validMetric(p.outputMetric, defaults.outputMetric),
      piTier:
        p.piTier === null || (typeof p.piTier === 'number' && p.piTier >= 1 && p.piTier <= 4)
          ? p.piTier
          : null,
      pocoTax: typeof p.pocoTax === 'string' ? p.pocoTax : defaults.pocoTax,
      includeImportTax: typeof p.includeImportTax === 'boolean' ? p.includeImportTax : true,
      piSort:
        p.piSort === 'isk_hr' || p.piSort === 'margin' || p.piSort === 'profit_cycle' || p.piSort === 'tier'
          ? p.piSort
          : defaults.piSort,
    };
  } catch {
    return defaults;
  }
}

function parseLocaleNum(val: string, fallback: number): number {
  const n = Number(val.replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

interface IndustryViewProps {
  regions: RegionInfo[];
  defaultRegionId: number;
  excludeFlags: ExcludeFlags;
  syncStatus: SyncJobStatus;
  onNotify: (level: 'info' | 'success' | 'warn' | 'error', message: string) => void;
}

export function IndustryView({
  regions,
  defaultRegionId,
  excludeFlags,
  syncStatus,
  onNotify,
}: IndustryViewProps) {
  const initial = useMemo(() => readStoredState(defaultRegionId), [defaultRegionId]);

  const [subTab, setSubTab] = useState<IndustrySubTab>(initial.subTab);
  const [regionId, setRegionId] = useState<number>(initial.regionId);
  const [activityFilter, setActivityFilter] = useState<'all' | IndustryActivity>(initial.activityFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [blueprints, setBlueprints] = useState<IndustryBlueprintSummary[]>([]);
  const [bpListLoading, setBpListLoading] = useState(false);
  const [sdeStats, setSdeStats] = useState<{ blueprintCount: number; piSchematicCount: number } | null>(null);

  const [selectedBpId, setSelectedBpId] = useState<number | null>(initial.selectedBpId);
  const [selectedBpActivity, setSelectedBpActivity] = useState<IndustryActivity>(initial.selectedBpActivity);

  const [runs, setRuns] = useState(initial.runs);
  const [meLevel, setMeLevel] = useState(initial.meLevel);
  const [teLevel, setTeLevel] = useState(initial.teLevel);
  const [facilityPreset, setFacilityPreset] = useState(initial.facilityPreset);
  const [facilityMatBonus, setFacilityMatBonus] = useState(initial.facilityMatBonus);
  const [facilityTimeBonus, setFacilityTimeBonus] = useState(initial.facilityTimeBonus);
  const [systemCostIndex, setSystemCostIndex] = useState(initial.systemCostIndex);
  const [facilityTax, setFacilityTax] = useState(initial.facilityTax);
  const [salesTax, setSalesTax] = useState(initial.salesTax);
  const [inputMetric, setInputMetric] = useState<PriceMetric>(initial.inputMetric);
  const [outputMetric, setOutputMetric] = useState<PriceMetric>(initial.outputMetric);

  // Per-typeId manual price overrides for simulating custom contract/buyback deals
  const [priceOverrides, setPriceOverrides] = useState<Record<number, string>>({});

  const [bpEval, setBpEval] = useState<IndustryBlueprintEvaluation | null>(null);
  const [bpEvalLoading, setBpEvalLoading] = useState(false);

  // PI State
  const [piTier, setPiTier] = useState<number | null>(initial.piTier);
  const [pocoTax, setPocoTax] = useState(initial.pocoTax);
  const [includeImportTax, setIncludeImportTax] = useState(initial.includeImportTax);
  const [piSort, setPiSort] = useState<PiSortKey>(initial.piSort);
  const [piSearch, setPiSearch] = useState('');
  const [piSchematics, setPiSchematics] = useState<PiSchematicEvaluation[]>([]);
  const [piLoading, setPiLoading] = useState(false);
  const [selectedPiId, setSelectedPiId] = useState<number | null>(null);

  const prevSyncRunningRef = useRef(syncStatus.running);
  const selectedBpIdRef = useRef<number | null>(selectedBpId);
  selectedBpIdRef.current = selectedBpId;

  // Persist user settings
  useEffect(() => {
    try {
      const payload: StoredIndustryState = {
        subTab,
        regionId,
        activityFilter,
        selectedBpId,
        selectedBpActivity,
        runs,
        meLevel,
        teLevel,
        facilityPreset,
        facilityMatBonus,
        facilityTimeBonus,
        systemCostIndex,
        facilityTax,
        salesTax,
        inputMetric,
        outputMetric,
        piTier,
        pocoTax,
        includeImportTax,
        piSort,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [
    subTab,
    regionId,
    activityFilter,
    selectedBpId,
    selectedBpActivity,
    runs,
    meLevel,
    teLevel,
    facilityPreset,
    facilityMatBonus,
    facilityTimeBonus,
    systemCostIndex,
    facilityTax,
    salesTax,
    inputMetric,
    outputMetric,
    piTier,
    pocoTax,
    includeImportTax,
    piSort,
  ]);

  // Fetch blueprints list on search/filter change
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setBpListLoading(true);
      try {
        const qs = new URLSearchParams({
          q: searchQuery.trim(),
          activity: activityFilter,
          limit: '80',
        });
        const res = await fetch(`/api/industry/blueprints?${qs.toString()}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          blueprints: IndustryBlueprintSummary[];
          stats?: { blueprintCount: number; piSchematicCount: number };
        };
        if (cancelled) return;
        setBlueprints(data.blueprints ?? []);
        if (data.stats) setSdeStats(data.stats);
        if (selectedBpIdRef.current == null && data.blueprints?.length > 0) {
          setSelectedBpId(data.blueprints[0].blueprintTypeId);
          setSelectedBpActivity(data.blueprints[0].activity);
        }
      } catch {
        // ignore transient errors
      } finally {
        if (!cancelled) setBpListLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, activityFilter]);

  const numericOverrides = useMemo(() => {
    const out: Record<number, number> = {};
    for (const [k, raw] of Object.entries(priceOverrides)) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const parsed = Number(cleaned.replace(',', '.'));
      if (Number.isFinite(parsed) && parsed >= 0) {
        out[Number(k)] = parsed;
      }
    }
    return out;
  }, [priceOverrides]);

  const evaluateSelectedBlueprint = useCallback(async () => {
    if (selectedBpId == null) return;
    setBpEvalLoading(true);
    try {
      const res = await fetch('/api/industry/blueprint/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blueprintTypeId: selectedBpId,
          activity: selectedBpActivity,
          regionId,
          excludeFlags,
          runs: Math.max(1, Math.round(parseLocaleNum(runs, 1))),
          meLevel: Math.max(0, Math.min(10, Math.round(parseLocaleNum(meLevel, 10)))),
          teLevel: Math.max(0, Math.min(20, Math.round(parseLocaleNum(teLevel, 20)))),
          facilityMaterialBonusPct: parseLocaleNum(facilityMatBonus, 0),
          facilityTimeBonusPct: parseLocaleNum(facilityTimeBonus, 0),
          systemCostIndexPct: parseLocaleNum(systemCostIndex, 3.0),
          facilityTaxPct: parseLocaleNum(facilityTax, 0.25),
          salesTaxPct: parseLocaleNum(salesTax, 3.6),
          inputPriceMetric: inputMetric,
          outputPriceMetric: outputMetric,
          priceOverrides: numericOverrides,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { evaluation: IndustryBlueprintEvaluation };
        setBpEval(data.evaluation);
      } else if (res.status === 404 && blueprints.length > 0) {
        setSelectedBpId(blueprints[0].blueprintTypeId);
        setSelectedBpActivity(blueprints[0].activity);
      }
    } catch {
      // ignore
    } finally {
      setBpEvalLoading(false);
    }
  }, [
    selectedBpId,
    selectedBpActivity,
    regionId,
    excludeFlags,
    runs,
    meLevel,
    teLevel,
    facilityMatBonus,
    facilityTimeBonus,
    systemCostIndex,
    facilityTax,
    salesTax,
    inputMetric,
    outputMetric,
    numericOverrides,
    blueprints,
  ]);

  const evaluatePi = useCallback(async () => {
    setPiLoading(true);
    try {
      const res = await fetch('/api/industry/pi/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regionId,
          excludeFlags,
          tier: piTier,
          pocoTaxPct: parseLocaleNum(pocoTax, 10),
          salesTaxPct: parseLocaleNum(salesTax, 3.6),
          includeImportTax,
          inputPriceMetric: inputMetric,
          outputPriceMetric: outputMetric,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          schematics: PiSchematicEvaluation[];
          stats?: { blueprintCount: number; piSchematicCount: number };
        };
        setPiSchematics(data.schematics ?? []);
        if (data.stats) setSdeStats(data.stats);
      }
    } catch {
      // ignore
    } finally {
      setPiLoading(false);
    }
  }, [regionId, excludeFlags, piTier, pocoTax, salesTax, includeImportTax, inputMetric, outputMetric]);

  useEffect(() => {
    if (subTab !== 'blueprints') return;
    const t = setTimeout(() => {
      void evaluateSelectedBlueprint();
    }, 100);
    return () => clearTimeout(t);
  }, [subTab, evaluateSelectedBlueprint]);

  useEffect(() => {
    if (subTab !== 'pi') return;
    const t = setTimeout(() => {
      void evaluatePi();
    }, 100);
    return () => clearTimeout(t);
  }, [subTab, evaluatePi]);

  // Automatically re-evaluate when an ESI price sync completes
  useEffect(() => {
    const wasRunning = prevSyncRunningRef.current;
    prevSyncRunningRef.current = syncStatus.running;
    if (wasRunning && !syncStatus.running) {
      if (subTab === 'blueprints') void evaluateSelectedBlueprint();
      else void evaluatePi();
    }
  }, [syncStatus.running, subTab, evaluateSelectedBlueprint, evaluatePi]);

  const handleSelectFacilityPreset = (presetId: string) => {
    setFacilityPreset(presetId);
    const found = FACILITY_PRESETS.find((p) => p.id === presetId);
    if (found && found.id !== 'custom') {
      setFacilityMatBonus(String(found.matBonusPct));
      setFacilityTimeBonus(String(found.timeBonusPct));
    }
  };

  const handleSyncPrices = async (onlyMissing = false) => {
    try {
      const payload: Record<string, unknown> = { regionId };
      if (subTab === 'blueprints') {
        if (!selectedBpId) return;
        if (onlyMissing && bpEval && bpEval.missingPriceTypeIds.length > 0) {
          payload.typeIds = bpEval.missingPriceTypeIds;
        } else {
          payload.blueprintTypeId = selectedBpId;
          payload.activity = selectedBpActivity;
        }
      } else {
        payload.mode = 'pi';
        payload.piTier = piTier;
      }

      const res = await fetch('/api/industry/sync-prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('warn', data.error ?? 'Preis-Sync konnte nicht gestartet werden.');
        return;
      }
      onNotify('info', `ESI-Preisabruf gestartet (${data.count ?? 0} Items)…`);
    } catch {
      onNotify('error', 'Server nicht erreichbar.');
    }
  };

  const filteredSortedPi = useMemo(() => {
    const q = piSearch.trim().toLowerCase();
    const list = q
      ? piSchematics.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            s.outputName.toLowerCase().includes(q) ||
            s.inputs.some((inp) => inp.name.toLowerCase().includes(q)),
        )
      : [...piSchematics];

    list.sort((a, b) => {
      if (piSort === 'margin') return (b.marginPct ?? -999999) - (a.marginPct ?? -999999);
      if (piSort === 'profit_cycle') return (b.netProfitPerCycle ?? -1e18) - (a.netProfitPerCycle ?? -1e18);
      if (piSort === 'tier') return a.tier !== b.tier ? a.tier - b.tier : a.name.localeCompare(b.name, 'en');
      return (b.netProfitPerHour ?? -1e18) - (a.netProfitPerHour ?? -1e18);
    });
    return list;
  }, [piSchematics, piSearch, piSort]);

  const selectedPi = useMemo(
    () => filteredSortedPi.find((s) => s.schematicId === selectedPiId) ?? null,
    [filteredSortedPi, selectedPiId],
  );

  const handleExportCsv = () => {
    if (subTab === 'blueprints' && bpEval) {
      const headers = [
        'Material',
        'TypeID',
        'Basis/Run',
        'Effektive Menge',
        'Volumen m3',
        'Einzelpreis ISK',
        'Gesamtkosten ISK',
      ];
      const rows = bpEval.materials.map((m) => [
        m.name,
        m.typeId,
        m.baseQtyPerRun,
        m.adjustedQty,
        Number(m.totalVolumeM3.toFixed(2)),
        m.unitPrice != null ? Number(m.unitPrice.toFixed(2)) : '',
        m.totalCost != null ? Number(m.totalCost.toFixed(2)) : '',
      ]);
      exportCsv(
        `cryo-ops-industry-${bpEval.blueprint.productName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
        headers,
        rows,
      );
      onNotify('success', 'Blueprint-BOM als CSV exportiert.');
    } else if (subTab === 'pi' && filteredSortedPi.length > 0) {
      const headers = [
        'Schema',
        'Tier',
        'Output/Zyklus',
        'Input-Kosten/Zyklus',
        'POCO-Steuer/Zyklus',
        'Netto-Umsatz/Zyklus',
        'Netto-Gewinn/Zyklus',
        'ISK/Stunde',
        'Marge %',
      ];
      const rows = filteredSortedPi.map((s) => [
        s.name,
        `P${s.tier}`,
        s.outputQtyPerCycle,
        s.inputCycleCost != null ? Number(s.inputCycleCost.toFixed(2)) : '',
        Number(s.totalPocoTaxPerCycle.toFixed(2)),
        s.outputCycleRevenue != null ? Number(s.outputCycleRevenue.toFixed(2)) : '',
        s.netProfitPerCycle != null ? Number(s.netProfitPerCycle.toFixed(2)) : '',
        s.netProfitPerHour != null ? Number(s.netProfitPerHour.toFixed(2)) : '',
        s.marginPct != null ? Number(s.marginPct.toFixed(2)) : '',
      ]);
      exportCsv('cryo-ops-pi-schematics.csv', headers, rows);
      onNotify('success', 'PI-Auswertung als CSV exportiert.');
    }
  };

  const isReaction = bpEval?.blueprint.activity === 'reaction';
  const totalInputVolume = useMemo(
    () => (bpEval ? bpEval.materials.reduce((acc, m) => acc + m.totalVolumeM3, 0) : 0),
    [bpEval],
  );
  const overrideCount = Object.keys(numericOverrides).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0c0f15]/90 px-6 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0a0c10] p-1">
            <button
              type="button"
              onClick={() => setSubTab('blueprints')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                subTab === 'blueprints'
                  ? 'border border-[#a78bfa]/40 bg-[#2e1065]/80 text-[#ede9fe] shadow-[0_0_14px_-4px_rgba(167,139,250,0.5)]'
                  : 'border border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Manufacturing & Reactions</span>
              {sdeStats && (
                <span className="font-mono text-[10px] text-[#c4b5fd]/80">
                  {formatNumber(sdeStats.blueprintCount)}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('pi')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                subTab === 'pi'
                  ? 'border border-[#38bdf8]/40 bg-[#082f49]/85 text-[#e0f2fe] shadow-[0_0_14px_-4px_rgba(56,189,248,0.45)]'
                  : 'border border-transparent text-[#98a2b3] hover:text-[#f3f5f8]'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Planetary Industry (PI)</span>
              {sdeStats && (
                <span className="font-mono text-[10px] text-[#7dd3fc]/80">
                  {sdeStats.piSchematicCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] tracking-wider text-[#667085] uppercase">
              Preis-Region
            </span>
            <select
              value={regionId}
              onChange={(e) => setRegionId(Number(e.target.value))}
              className="rounded-lg border border-white/[0.1] bg-[#131720] px-2.5 py-1.5 text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
            >
              {regions.map((r) => (
                <option key={r.regionId} value={r.regionId}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncStatus.running}
            onClick={() => void handleSyncPrices(false)}
            className="flex items-center gap-1.5 rounded-lg border border-[#a78bfa]/40 bg-[#2e1065]/75 px-3 py-1.5 text-xs font-medium text-[#ede9fe] transition-colors hover:bg-[#3b0764] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncStatus.running ? 'animate-spin' : ''}`} />
            <span>
              {syncStatus.running
                ? `ESI-Sync ${syncStatus.completed}/${syncStatus.total}`
                : subTab === 'blueprints'
                  ? 'Blueprint-Preise syncen'
                  : 'PI-Preise syncen'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#151923] px-3 py-1.5 text-xs font-medium text-[#d5d9e0] transition-colors hover:border-white/[0.2] hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      {subTab === 'blueprints' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Blueprint Catalog */}
          <aside className="flex w-80 shrink-0 flex-col border-r border-white/[0.07] bg-[#0b0e14]">
            <div className="border-b border-white/[0.07] p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Blueprint, Schiff, Modul, Reaction…"
                  className="w-full rounded-lg border border-white/[0.1] bg-[#121620] py-1.5 pr-3 pl-8 text-xs text-[#f3f5f8] placeholder-[#667085] outline-none focus:border-[#a78bfa]/50"
                />
              </div>
              <div className="mt-2 flex items-center gap-1">
                {(
                  [
                    ['all', 'Alle'],
                    ['manufacturing', 'Manufacturing'],
                    ['reaction', 'Reactions'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActivityFilter(key)}
                    className={`flex-1 rounded-md py-1 text-[11px] font-medium transition-colors ${
                      activityFilter === key
                        ? 'bg-[#2e1065]/90 text-[#ede9fe]'
                        : 'bg-white/[0.03] text-[#98a2b3] hover:text-[#f3f5f8]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-white/[0.04]">
              {bpListLoading && blueprints.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#98a2b3]">Lade SDE-Katalog…</div>
              ) : blueprints.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#98a2b3]">
                  Keine Blueprints gefunden.
                </div>
              ) : (
                blueprints.map((bp) => {
                  const active =
                    selectedBpId === bp.blueprintTypeId && selectedBpActivity === bp.activity;
                  return (
                    <button
                      key={`${bp.blueprintTypeId}-${bp.activity}`}
                      type="button"
                      onClick={() => {
                        setSelectedBpId(bp.blueprintTypeId);
                        setSelectedBpActivity(bp.activity);
                        setPriceOverrides({});
                      }}
                      className={`w-full px-3.5 py-2.5 text-left transition-colors ${
                        active
                          ? 'bg-[#2e1065]/45 border-l-2 border-l-[#a78bfa]'
                          : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#f3f5f8]">
                          {bp.productName}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                            bp.activity === 'reaction'
                              ? 'bg-[#082f49] text-[#7dd3fc]'
                              : 'bg-[#2e1065]/70 text-[#d8b4fe]'
                          }`}
                        >
                          {bp.activity === 'reaction' ? 'RX' : 'MFG'}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#667085]">
                        <span className="truncate">{bp.groupName || 'Industry'}</span>
                        <span className="shrink-0 tabular-nums">
                          {bp.materialCount} Mat · {formatDurationSeconds(bp.baseTimeSec)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Blueprint Workspace */}
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {!bpEval ? (
              <div className="panel-modern flex h-64 items-center justify-center text-xs text-[#98a2b3]">
                {bpEvalLoading ? 'Berechne Blueprint…' : 'Wähle links ein Blueprint oder eine Reaction.'}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Header & KPI Cards */}
                <section className="panel-modern p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-[#a78bfa] uppercase">
                        {isReaction ? (
                          <FlaskConical className="h-3.5 w-3.5 text-[#38bdf8]" />
                        ) : (
                          <Cog className="h-3.5 w-3.5 text-[#a78bfa]" />
                        )}
                        <span>
                          {isReaction ? 'Reaction Formula' : 'Manufacturing Blueprint'} · {bpEval.blueprint.groupName}
                        </span>
                      </div>
                      <h2 className="mt-1 text-xl font-bold tracking-tight text-[#f3f5f8]">
                        {bpEval.blueprint.productName}
                        <span className="ml-2 font-mono text-sm font-normal text-[#98a2b3]">
                          × {formatNumber(bpEval.totalOutputQty)} Stk
                        </span>
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#98a2b3] tabular-nums">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#667085]" />
                          Dauer: <strong className="text-[#e2e8f0]">{formatDurationSeconds(bpEval.totalTimeSec)}</strong>
                        </span>
                        <span className="text-white/20">·</span>
                        <span className="flex items-center gap-1">
                          <Package className="h-3 w-3 text-[#667085]" />
                          Input: <strong className="text-[#e2e8f0]">{formatVolumeM3(totalInputVolume)}</strong>
                          {' → '}
                          Output: <strong className="text-[#e2e8f0]">{formatVolumeM3(bpEval.productTotalVolumeM3)}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Product unit price + manual override */}
                    <div className="flex flex-col items-end gap-1 rounded-xl border border-white/[0.08] bg-[#0b0e14] px-3.5 py-2.5">
                      <span className="font-mono text-[10px] tracking-wider text-[#98a2b3] uppercase">
                        Verkaufspreis / Stk (Override optional)
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={priceOverrides[bpEval.blueprint.productTypeId] ?? ''}
                          onChange={(e) =>
                            setPriceOverrides((prev) => ({
                              ...prev,
                              [bpEval.blueprint.productTypeId]: e.target.value,
                            }))
                          }
                          placeholder={
                            bpEval.productUnitPrice != null
                              ? bpEval.productUnitPrice.toFixed(2)
                              : 'Kein Preis'
                          }
                          className="w-36 rounded-lg border border-white/[0.1] bg-[#131720] px-2.5 py-1 text-right font-mono text-xs text-[#f3f5f8] placeholder-[#94a3b8] outline-none focus:border-[#a78bfa]/60"
                        />
                        <span className="font-mono text-[11px] text-[#667085]">ISK</span>
                      </div>
                      <div className="font-mono text-[10px] text-[#667085] tabular-nums">
                        Sell: {formatIskCompact(bpEval.productSellMin)} · Buy: {formatIskCompact(bpEval.productBuyMax)} · 30T: {formatIskCompact(bpEval.productAvg30d)}
                      </div>
                    </div>
                  </div>

                  {/* 4 KPI tiles */}
                  <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="rounded-xl border border-white/[0.07] bg-[#0b0e14] p-3.5">
                      <div className="font-mono text-[10px] text-[#667085] uppercase">Netto-Gewinn</div>
                      <div
                        className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                          bpEval.netProfit == null
                            ? 'text-[#667085]'
                            : bpEval.netProfit >= 0
                              ? 'text-[#86efac]'
                              : 'text-[#fda4af]'
                        }`}
                      >
                        {bpEval.netProfit != null
                          ? `${bpEval.netProfit >= 0 ? '+' : ''}${formatIskCompact(bpEval.netProfit)} ISK`
                          : '—'}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#98a2b3] tabular-nums">
                        Netto-Umsatz: {formatIskCompact(bpEval.netRevenue)} ISK
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/[0.07] bg-[#0b0e14] p-3.5">
                      <div className="font-mono text-[10px] text-[#667085] uppercase">Netto-Marge</div>
                      <div
                        className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                          bpEval.marginPct == null
                            ? 'text-[#667085]'
                            : bpEval.marginPct >= 0
                              ? 'text-[#7dd3fc]'
                              : 'text-[#fda4af]'
                        }`}
                      >
                        {formatPct(bpEval.marginPct, true)}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#98a2b3] tabular-nums">
                        Sales Tax ({bpEval.salesTaxPct}%): -{formatIskCompact(bpEval.salesTaxCost)}
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/[0.07] bg-[#0b0e14] p-3.5">
                      <div className="font-mono text-[10px] text-[#667085] uppercase">ISK / Stunde</div>
                      <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#fef3c7]">
                        {bpEval.iskPerHour != null ? `${formatIskCompact(bpEval.iskPerHour)} ISK/h` : '—'}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#98a2b3] tabular-nums">
                        {formatNumber(bpEval.runs)} Runs · ME {bpEval.meLevel} / TE {bpEval.teLevel}
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/[0.07] bg-[#0b0e14] p-3.5">
                      <div className="font-mono text-[10px] text-[#667085] uppercase">Gesamtkosten</div>
                      <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#e2e8f0]">
                        {bpEval.totalCost != null ? `${formatIskCompact(bpEval.totalCost)} ISK` : '—'}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#98a2b3] tabular-nums">
                        Mat: {formatIskCompact(bpEval.totalMaterialCost)} · Job-Fee: {formatIskCompact(bpEval.jobInstallCost)}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Parameters Strip */}
                <section className="panel-modern p-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    <label className="flex flex-col gap-1 lg:col-span-2">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Struktur / Rig Preset</span>
                      <select
                        value={facilityPreset}
                        onChange={(e) => handleSelectFacilityPreset(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      >
                        {FACILITY_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Runs</span>
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={runs}
                        onChange={(e) => setRuns(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">ME (0–10)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        disabled={isReaction}
                        value={isReaction ? '0' : meLevel}
                        onChange={(e) => setMeLevel(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50 disabled:opacity-40"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">TE (0–20)</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        disabled={isReaction}
                        value={isReaction ? '0' : teLevel}
                        onChange={(e) => setTeLevel(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50 disabled:opacity-40"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Struktur Mat-Bonus %</span>
                      <input
                        type="text"
                        value={facilityMatBonus}
                        onChange={(e) => {
                          setFacilityPreset('custom');
                          setFacilityMatBonus(e.target.value);
                        }}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Struktur Zeit-Bonus %</span>
                      <input
                        type="text"
                        value={facilityTimeBonus}
                        onChange={(e) => {
                          setFacilityPreset('custom');
                          setFacilityTimeBonus(e.target.value);
                        }}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">System Cost Index %</span>
                      <input
                        type="text"
                        value={systemCostIndex}
                        onChange={(e) => setSystemCostIndex(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Facility Tax %</span>
                      <input
                        type="text"
                        value={facilityTax}
                        onChange={(e) => setFacilityTax(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Sales Tax %</span>
                      <input
                        type="text"
                        value={salesTax}
                        onChange={(e) => setSalesTax(e.target.value)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Material-Preisbasis</span>
                      <select
                        value={inputMetric}
                        onChange={(e) => setInputMetric(e.target.value as PriceMetric)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      >
                        <option value="sellMin">Sell Min (Sofortkauf)</option>
                        <option value="buyMax">Buy Max (Buy-Order)</option>
                        <option value="avg30d">30-Tage Durchschnitt</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Produkt-Preisbasis</span>
                      <select
                        value={outputMetric}
                        onChange={(e) => setOutputMetric(e.target.value as PriceMetric)}
                        className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 text-xs text-[#f3f5f8] outline-none focus:border-[#a78bfa]/50"
                      >
                        <option value="sellMin">Sell Min (Sell-Order)</option>
                        <option value="buyMax">Buy Max (Sofortverkauf)</option>
                        <option value="avg30d">30-Tage Durchschnitt</option>
                      </select>
                    </label>
                  </div>
                </section>

                {/* Missing Prices Alert */}
                {bpEval.missingPriceTypeIds.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fcd34d]/30 bg-[#1a150b] px-4 py-2.5 text-xs text-[#fef08a]">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#fbbf24]" />
                      <span>
                        Für <strong>{bpEval.missingPriceTypeIds.length}</strong> Item(s) sind in dieser Region noch keine lokalen Marktpreise gespeichert.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={syncStatus.running}
                      onClick={() => void handleSyncPrices(true)}
                      className="flex items-center gap-1.5 rounded-lg border border-[#fbbf24]/45 bg-[#451a03] px-3 py-1 text-xs font-medium text-[#fef3c7] hover:bg-[#78350f] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Fehlende Preise über ESI laden</span>
                    </button>
                  </div>
                )}

                {/* Bill of Materials Table */}
                <section className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0b0e14]">
                  <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#10141c] px-4 py-2.5">
                    <span className="font-mono text-[11px] font-semibold tracking-wider text-[#cbd5e1] uppercase">
                      Stückliste / Bill of Materials ({bpEval.materials.length} Positionen)
                    </span>
                    {overrideCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setPriceOverrides({})}
                        className="flex items-center gap-1 font-mono text-[11px] text-[#c4b5fd] hover:text-white"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{overrideCount} manuelle Preise zurücksetzen</span>
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.06] font-mono text-[10px] tracking-wider text-[#667085] uppercase">
                          <th className="px-4 py-2">Material</th>
                          <th className="px-3 py-2 text-right">Basis / Run</th>
                          <th className="px-3 py-2 text-right">Effektiv ({bpEval.runs}×)</th>
                          <th className="px-3 py-2 text-right">Volumen</th>
                          <th className="px-3 py-2 text-right">Einzelpreis (Override)</th>
                          <th className="px-4 py-2 text-right">Gesamtkosten</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {bpEval.materials.map((m) => {
                          const hasOverride = numericOverrides[m.typeId] !== undefined;
                          return (
                            <tr key={m.typeId} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-2">
                                <div className="font-medium text-[#f3f5f8]">{m.name}</div>
                                <div className="font-mono text-[10px] text-[#667085] tabular-nums">
                                  Sell: {formatIskCompact(m.sellMin)} · Buy: {formatIskCompact(m.buyMax)} · 30T: {formatIskCompact(m.avg30d)}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-[#98a2b3] tabular-nums">
                                {formatNumber(m.baseQtyPerRun)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-[#e2e8f0] tabular-nums">
                                {formatNumber(m.adjustedQty)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-[#94a3b8] tabular-nums">
                                {formatVolumeM3(m.totalVolumeM3)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="text"
                                  value={priceOverrides[m.typeId] ?? ''}
                                  onChange={(e) =>
                                    setPriceOverrides((prev) => ({
                                      ...prev,
                                      [m.typeId]: e.target.value,
                                    }))
                                  }
                                  placeholder={m.unitPrice != null ? m.unitPrice.toFixed(2) : '—'}
                                  className={`w-28 rounded border px-2 py-1 text-right font-mono text-xs tabular-nums outline-none ${
                                    hasOverride
                                      ? 'border-[#a78bfa]/60 bg-[#2e1065]/30 text-[#ede9fe]'
                                      : m.unitPrice == null
                                        ? 'border-[#fcd34d]/40 bg-[#1a150b] text-[#fef08a] placeholder-[#fbbf24]/70'
                                        : 'border-white/[0.08] bg-[#131720] text-[#e2e8f0] placeholder-[#94a3b8]'
                                  }`}
                                />
                              </td>
                              <td className="px-4 py-2 text-right font-mono font-semibold text-[#f3f5f8] tabular-nums">
                                {m.totalCost != null ? formatIsk(m.totalCost, false) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Planetary Industry (PI) View */
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5">
          <div className="space-y-4">
            {/* PI Filter & POCO Parameters */}
            <section className="panel-modern p-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <div className="mb-1 font-mono text-[10px] text-[#98a2b3] uppercase">PI Tier</div>
                    <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0a0c10] p-0.5">
                      {([null, 1, 2, 3, 4] as const).map((t) => (
                        <button
                          key={t ?? 'all'}
                          type="button"
                          onClick={() => setPiTier(t)}
                          className={`rounded-md px-2.5 py-1 font-mono text-xs transition-colors ${
                            piTier === t
                              ? 'bg-[#082f49] text-[#7dd3fc]'
                              : 'text-[#98a2b3] hover:text-white'
                          }`}
                        >
                          {t == null ? 'Alle' : `P${t}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] text-[#98a2b3] uppercase">POCO Steuer %</span>
                    <input
                      type="text"
                      value={pocoTax}
                      onChange={(e) => setPocoTax(e.target.value)}
                      className="w-24 rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#38bdf8]/50"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Sales Tax %</span>
                    <input
                      type="text"
                      value={salesTax}
                      onChange={(e) => setSalesTax(e.target.value)}
                      className="w-24 rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 font-mono text-xs text-[#f3f5f8] outline-none focus:border-[#38bdf8]/50"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Input-Basis</span>
                    <select
                      value={inputMetric}
                      onChange={(e) => setInputMetric(e.target.value as PriceMetric)}
                      className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 text-xs text-[#f3f5f8] outline-none"
                    >
                      <option value="sellMin">Sell Min</option>
                      <option value="buyMax">Buy Max</option>
                      <option value="avg30d">30T Ø</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] text-[#98a2b3] uppercase">Output-Basis</span>
                    <select
                      value={outputMetric}
                      onChange={(e) => setOutputMetric(e.target.value as PriceMetric)}
                      className="rounded-lg border border-white/[0.1] bg-[#0e121a] px-2.5 py-1.5 text-xs text-[#f3f5f8] outline-none"
                    >
                      <option value="sellMin">Sell Min</option>
                      <option value="buyMax">Buy Max</option>
                      <option value="avg30d">30T Ø</option>
                    </select>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 pb-1.5 text-xs text-[#cbd5e1] select-none">
                    <CryoCheckbox
                      checked={includeImportTax}
                      onChange={() => setIncludeImportTax((v) => !v)}
                      ariaLabel="POCO Import-Steuer einbeziehen"
                    />
                    <span>Import-Steuer (50% POCO)</span>
                  </label>
                </div>

                <div className="relative w-60">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#667085]" />
                  <input
                    type="text"
                    value={piSearch}
                    onChange={(e) => setPiSearch(e.target.value)}
                    placeholder="PI-Produkt oder Input suchen…"
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0e121a] py-1.5 pr-3 pl-8 text-xs text-[#f3f5f8] placeholder-[#667085] outline-none focus:border-[#38bdf8]/50"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#98a2b3]">
                <span>
                  {filteredSortedPi.length} Schematics angezeigt · Factory-Zyklus: P1 = 30 Min (2×/h), P2–P4 = 60 Min (1×/h)
                </span>
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3 w-3 text-[#667085]" />
                  <span>Sortierung:</span>
                  {(
                    [
                      ['isk_hr', 'ISK / Stunde'],
                      ['margin', 'Marge %'],
                      ['profit_cycle', 'Gewinn / Zyklus'],
                      ['tier', 'Tier'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPiSort(key)}
                      className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                        piSort === key ? 'bg-[#082f49] text-[#e0f2fe]' : 'text-[#98a2b3] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* PI Table */}
            <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#0b0e14]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#10141c] font-mono text-[10px] tracking-wider text-[#98a2b3] uppercase">
                    <th className="px-3.5 py-2.5">PI Produkt</th>
                    <th className="px-3 py-2.5">Inputs / Zyklus</th>
                    <th className="px-3 py-2.5 text-right">Input-Kosten</th>
                    <th className="px-3 py-2.5 text-right">POCO-Steuer</th>
                    <th className="px-3 py-2.5 text-right">Netto-Umsatz</th>
                    <th className="px-3 py-2.5 text-right">Marge</th>
                    <th className="px-3.5 py-2.5 text-right">ISK / Stunde (1 Factory)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {piLoading && filteredSortedPi.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#98a2b3]">
                        Berechne PI-Schematics…
                      </td>
                    </tr>
                  ) : (
                    filteredSortedPi.map((row) => {
                      const isSelected = selectedPiId === row.schematicId;
                      return (
                        <tr
                          key={row.schematicId}
                          onClick={() => setSelectedPiId(isSelected ? null : row.schematicId)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#082f49]/40' : 'hover:bg-white/[0.025]'
                          }`}
                        >
                          <td className="px-3.5 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="rounded border border-[#38bdf8]/35 bg-[#082f49]/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#7dd3fc]">
                                P{row.tier}
                              </span>
                              <span className="font-medium text-[#f3f5f8]">{row.outputName}</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-[#667085] tabular-nums">
                              {row.outputQtyPerCycle} Stk/Zyklus · {formatVolumeM3(row.inputVolumePerHour)} → {formatVolumeM3(row.outputVolumePerHour)}/h
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {row.inputs.map((inp) => (
                                <span
                                  key={inp.typeId}
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                    inp.unitPrice == null
                                      ? 'border-[#fcd34d]/30 bg-[#1a150b] text-[#fde68a]'
                                      : 'border-white/[0.08] bg-white/[0.03] text-[#cbd5e1]'
                                  }`}
                                >
                                  {formatNumber(inp.qtyPerCycle)}× {inp.name}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[#e2e8f0] tabular-nums">
                            {row.inputCycleCost != null ? formatIskCompact(row.inputCycleCost) : '—'}
                          </td>
                          <td
                            className="px-3 py-2.5 text-right font-mono text-[#94a3b8] tabular-nums"
                            title={`Export: ${formatIsk(row.exportTaxPerCycle, true)} · Import: ${formatIsk(row.importTaxPerCycle, true)}`}
                          >
                            {formatIskCompact(row.totalPocoTaxPerCycle)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[#cbd5e1] tabular-nums">
                            {row.outputCycleRevenue != null ? formatIskCompact(row.outputCycleRevenue) : '—'}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                              row.marginPct == null
                                ? 'text-[#667085]'
                                : row.marginPct >= 0
                                  ? 'text-[#86efac]'
                                  : 'text-[#fda4af]'
                            }`}
                          >
                            {formatPct(row.marginPct, true)}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                            <div
                              className={`text-sm font-bold ${
                                row.netProfitPerHour == null
                                  ? 'text-[#667085]'
                                  : row.netProfitPerHour >= 0
                                    ? 'text-[#fef3c7]'
                                    : 'text-[#fda4af]'
                              }`}
                            >
                              {row.netProfitPerHour != null
                                ? `${row.netProfitPerHour >= 0 ? '+' : ''}${formatIskCompact(row.netProfitPerHour)} ISK/h`
                                : 'Keine Preise'}
                            </div>
                            <div className="text-[10px] text-[#667085]">
                              {row.netProfitPerCycle != null
                                ? `${formatIskCompact(row.netProfitPerCycle)} / Zyklus`
                                : `${row.missingPriceTypeIds.length} Preis(e) fehlen`}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Selected PI Schematic Detail Card */}
            {selectedPi && (
              <section className="panel-modern p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                  <div className="text-sm font-semibold text-[#f3f5f8]">
                    P{selectedPi.tier} Detail: {selectedPi.outputName} ({selectedPi.outputQtyPerCycle} Stk / {formatDurationSeconds(selectedPi.cycleTimeSec)})
                  </div>
                  <div className="font-mono text-xs text-[#98a2b3] tabular-nums">
                    Output-Preis: <strong className="text-[#e2e8f0]">{formatIsk(selectedPi.outputUnitPrice, true)}</strong>
                    {' · '}Export-Tax: <strong className="text-[#e2e8f0]">{formatIsk(selectedPi.exportTaxPerCycle, true)}</strong>
                    {' · '}Import-Tax: <strong className="text-[#e2e8f0]">{formatIsk(selectedPi.importTaxPerCycle, true)}</strong>
                  </div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {selectedPi.inputs.map((inp) => (
                    <div
                      key={inp.typeId}
                      className="rounded-lg border border-white/[0.07] bg-[#0b0e14] px-3 py-2 font-mono text-xs"
                    >
                      <div className="font-sans font-medium text-[#f3f5f8]">
                        {formatNumber(inp.qtyPerCycle)}× {inp.name} (P{inp.tier})
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-[#98a2b3] tabular-nums">
                        <span>Stück: {formatIsk(inp.unitPrice, true)}</span>
                        <span>Zyklus: {formatIskCompact(inp.cycleCost)} ISK</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
