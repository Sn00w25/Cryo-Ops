import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BarChart3, Radar } from 'lucide-react';
import type {
  AppSettings,
  ExcludeFlags,
  FleetSession,
  RegionInfo,
  ScannerJobStatus,
  ServerEvent,
  SessionDetail,
  SyncJobStatus,
  UpdateStatus,
  WatcherStatus,
} from '../shared/types.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { TopNav, type ActiveTab } from './components/TopNav.tsx';
import { FleetView, type FleetSessionPatch } from './components/FleetView.tsx';
import { ConfirmModal } from './components/ConfirmModal.tsx';
import { UpdateModal } from './components/UpdateModal.tsx';
import { CryoCheckbox } from './components/ModernControls.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

const MarketView = lazy(() =>
  import('./components/MarketView.tsx').then((m) => ({ default: m.MarketView })),
);
const ScannerView = lazy(() =>
  import('./components/ScannerView.tsx').then((m) => ({ default: m.ScannerView })),
);
const RefineryView = lazy(() =>
  import('./components/RefineryView.tsx').then((m) => ({ default: m.RefineryView })),
);
const IndustryView = lazy(() =>
  import('./components/IndustryView.tsx').then((m) => ({ default: m.IndustryView })),
);

interface ToastItem {
  id: number;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

const DEFAULT_SYNC: SyncJobStatus = {
  running: false,
  total: 0,
  completed: 0,
  skipped: 0,
  failed: 0,
  currentItem: '',
  errorLimitRemain: null,
  errorLimitReset: null,
  lastError: null,
  finishedAt: null,
};

const DEFAULT_SCANNER_JOB: ScannerJobStatus = {
  running: false,
  kind: 'idle',
  label: '',
  total: 0,
  completed: 0,
  failed: 0,
  currentDetail: '',
  lastError: null,
  finishedAt: null,
  budget: {
    windowSeconds: 60,
    totalLimitPerMin: 150,
    manualReservedPerMin: 20,
    manualMinSingleItemOps: 10,
    scannerCapPerMin: 130,
    manualUsedLastMin: 0,
    scannerUsedLastMin: 0,
    manualAvailableNow: 150,
    scannerAvailableNow: 130,
    historyLimitPerMin: 100,
    historyUsedLastMin: 0,
    errorLimitRemain: null,
    errorLimitReset: null,
    scannerPausedByErrorLimit: false,
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('fleet');
  const [scannerMounted, setScannerMounted] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [watcher, setWatcher] = useState<WatcherStatus | null>(null);
  const [regions, setRegions] = useState<RegionInfo[]>([]);
  const [sessions, setSessions] = useState<FleetSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessionDetail, setSessionDetail] = useState<SessionDetail | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncJobStatus>(DEFAULT_SYNC);
  const [scannerJob, setScannerJob] = useState<ScannerJobStatus>(DEFAULT_SCANNER_JOB);
  const [marketExternalSelection, setMarketExternalSelection] = useState<{
    typeId: number;
    regionId: number;
    seq: number;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<FleetSession | null>(null);
  const [deleteFilesToo, setDeleteFilesToo] = useState(true);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [marketAdvancedMode, setMarketAdvancedMode] = useState(false);
  const [marketSubView, setMarketSubView] = useState<'portal' | 'scanner'>('portal');
  const [shutdownConfirmOpen, setShutdownConfirmOpen] = useState(false);
  const [appShutDown, setAppShutDown] = useState(false);

  const handleSetMarketAdvancedMode = useCallback((next: boolean) => {
    setMarketAdvancedMode(next);
    if (!next) {
      setMarketSubView('portal');
    }
  }, []);

  const notify = useCallback((level: ToastItem['level'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, level, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const fetchSessions = useCallback(async () => {
    const res = await fetch('/api/sessions');
    if (!res.ok) return;
    const data = await res.json();
    const list = (data.sessions ?? []) as FleetSession[];
    setSessions(list);
    setActiveSessionId((prev) => {
      if (prev && list.some((s) => s.id === prev)) return prev;
      if (data.activeSessionId && list.some((s) => s.id === data.activeSessionId)) {
        return data.activeSessionId;
      }
      return list[0]?.id ?? null;
    });
  }, []);

  const fetchSessionDetail = useCallback(async (id: string | null) => {
    if (!id) {
      setSessionDetail(null);
      return;
    }
    const res = await fetch(`/api/sessions/${id}`);
    if (res.ok) {
      const data = (await res.json()) as SessionDetail;
      setSessionDetail(data);
    } else {
      setSessionDetail(null);
    }
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const [sRes, rRes, uRes] = await Promise.all([
        fetch('/api/settings'),
        fetch('/api/market/regions'),
        fetch('/api/update/status'),
      ]);
      if (sRes.ok) {
        const sData = await sRes.json();
        setSettings(sData.settings);
        setWatcher(sData.watcher);
      }
      if (rRes.ok) {
        const rData = await rRes.json();
        setRegions(rData.regions ?? []);
      }
      if (uRes.ok) {
        const uData = (await uRes.json()) as UpdateStatus;
        setUpdateStatus(uData);
        // Quietly check GitHub Releases on startup when a repo is already configured
        if (uData.repo) {
          void fetch('/api/update/check', { method: 'POST' })
            .then((res) => (res.ok ? res.json() : null))
            .then((checked: UpdateStatus | null) => {
              if (checked) setUpdateStatus(checked);
            })
            .catch(() => {});
        }
      }
      await fetchSessions();
    } catch {
      notify('error', 'Server nicht erreichbar.');
    }
  }, [fetchSessions, notify]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (activeTab === 'market' && marketAdvancedMode && marketSubView === 'scanner') {
      setScannerMounted(true);
    }
  }, [activeTab, marketAdvancedMode, marketSubView]);

  const activeSessionIdRef = useRef<string | null>(activeSessionId);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    void fetchSessionDetail(activeSessionId);
  }, [activeSessionId, fetchSessionDetail]);

  // Live SSE updates from watcher & ESI sync queue (stays persistently open across session switches)
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as ServerEvent;
        if (data.type === 'watcher_update') {
          setWatcher(data.status);
        } else if (data.type === 'sync_progress') {
          setSyncStatus(data.status);
        } else if (data.type === 'scanner_progress') {
          setScannerJob(data.status);
        } else if (data.type === 'sessions_changed') {
          void fetchSessions();
          if (activeSessionIdRef.current) void fetchSessionDetail(activeSessionIdRef.current);
        } else if (data.type === 'toast') {
          notify(data.level, data.message);
        }
      } catch {
        // ignore malformed event
      }
    };
    return () => {
      es.close();
    };
  }, [fetchSessions, fetchSessionDetail, notify]);

  const handleSelectSession = async (id: string) => {
    setActiveSessionId(id);
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activeSessionId: id }),
    });
  };

  const handleCreateSession = async (name: string) => {
    const hadActive = sessions.some((s) => s.status === 'active');
    const res = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const data = await res.json();
      await fetchSessions();
      setActiveSessionId(data.session.id);
      setActiveTab('fleet');
      notify(
        'success',
        hadActive
          ? `Session "${name}" angelegt. Vorherige Preise wurden eingefroren.`
          : `Session "${name}" angelegt.`,
      );
    }
  };

  const handleUpdateSession = async (id: string, patch: FleetSessionPatch) => {
    const res = await fetch(`/api/sessions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const updatedJson = (await res.json().catch(() => null)) as { session?: FleetSession } | null;
      const updatedSession = updatedJson?.session;
      await fetchSessions();
      await fetchSessionDetail(id);
      if (patch.autoCompress === true && !updatedSession?.hasFrozenPrices) {
        // Resolve real "Compressed <Item>" ESI IDs so all compressible items are detected automatically
        void fetch(`/api/sessions/${id}/resolve-esi`, { method: 'POST' })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.detail) setSessionDetail(data.detail as SessionDetail);
          })
          .catch(() => {});
      }
      if (patch.status === 'active') {
        notify(
          'info',
          updatedSession?.hasFrozenPrices
            ? 'Session entsperrt – eingefrorene Preise bleiben erhalten, bis du Preise über den Button anfragst.'
            : 'Session entsperrt.',
        );
      } else if (patch.status === 'archived') {
        notify('success', 'Session abgeschlossen und Preise eingefroren.');
      }
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/sessions/${deleteTarget.id}?deleteFiles=${deleteFilesToo}`, {
      method: 'DELETE',
    });
    setDeleteTarget(null);
    if (res.ok) {
      await fetchSessions();
    } else {
      notify('error', 'Session konnte nicht gelöscht werden.');
    }
  };

  const handleUpdateWatchPath = async (watchPath: string) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watchPath }),
    });
    if (res.ok) {
      const data = await res.json();
      setSettings(data.settings);
      setWatcher(data.watcher);
      notify('success', 'Watcher-Ordner aktualisiert.');
    }
  };

  const handleToggleWatcher = async (enabled: boolean) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watcherEnabled: enabled }),
    });
    if (res.ok) {
      const data = await res.json();
      setSettings(data.settings);
      setWatcher(data.watcher);
    }
  };

  const handleScanNow = async () => {
    const res = await fetch('/api/watcher/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: activeSessionId }),
    });
    if (res.ok) {
      const data = await res.json();
      setWatcher(data.watcher);
      if (data.result?.moved === 0) {
        notify('info', 'Keine neuen .txt/.tsv-Exports im überwachten Ordner.');
      }
      await fetchSessions();
      if (activeSessionId) await fetchSessionDetail(activeSessionId);
    }
  };

  const handleUploadFile = async (sessionId: string, fileName: string, content: string) => {
    const res = await fetch(`/api/sessions/${sessionId}/import-text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, content }),
    });
    if (res.ok) {
      await fetchSessions();
      await fetchSessionDetail(sessionId);
    } else {
      notify('error', 'Import fehlgeschlagen.');
    }
  };

  const handleResolveAndFetchPrices = async (session: FleetSession) => {
    try {
      notify('info', 'Löse Charakter- & Item-IDs über ESI auf und lade aktuelle Preise…');
      const res = await fetch(`/api/sessions/${session.id}/resolve-esi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshPrices: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'ESI-Auflösung fehlgeschlagen');

      const detail = data.detail as SessionDetail | undefined;
      if (detail) setSessionDetail(detail);

      const compressedTypeIds = detail?.session.autoCompress
        ? Object.values(detail.compressedPrices ?? {})
            .map((p) => p.typeId)
            .filter((id): id is number => id != null)
        : Array.from(
            new Set(
              (detail?.session.compressedItems ?? []).map((raw) => {
                const idx = raw.indexOf('||');
                return idx >= 0 ? raw.slice(idx + 2) : raw;
              }),
            ),
          )
            .map((baseName) => detail?.compressedPrices?.[baseName]?.typeId ?? null)
            .filter((id): id is number => id != null);

      const typeIds = Array.from(
        new Set([
          ...(detail?.entries ?? [])
            .map((e) => e.typeId)
            .filter((id): id is number => id != null),
          ...compressedTypeIds,
        ]),
      );
      if (typeIds.length > 0) {
        await fetch('/api/market/sync/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            regionId: session.priceRegionId,
            typeIds,
            includeOrders: true,
            forceHistory: false,
          }),
        });
      } else {
        notify('warn', 'Keine ESI-Type-IDs für diese Items gefunden.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Fehler beim ESI-Abruf');
    }
  };

  const handleUpdateExcludeFlags = async (excludeFlags: ExcludeFlags) => {
    setSettings((prev) => (prev ? { ...prev, excludeFlags } : prev));
    await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excludeFlags }),
    });
    if (activeSessionId) void fetchSessionDetail(activeSessionId);
  };

  const handleConfirmShutdown = async () => {
    setShutdownConfirmOpen(false);
    try {
      const res = await fetch('/api/app/shutdown', { method: 'POST' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        notify('error', data.error ?? 'Cryo Ops konnte nicht beendet werden.');
        return;
      }
      setAppShutDown(true);
    } catch {
      setAppShutDown(true);
    }
  };

  if (appShutDown) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[#0a0c10] px-6 text-center text-[#f3f5f8]">
        <div className="panel-modern max-w-md p-8">
          <div className="font-mono text-[11px] tracking-[0.16em] text-[#98a2b3] uppercase">
            Cryo Ops
          </div>
          <h1 className="mt-2 text-xl font-bold tracking-tight text-[#f3f5f8]">
            Cryo Ops wurde beendet
          </h1>
          <p className="mt-2.5 text-xs leading-relaxed text-[#98a2b3]">
            Die lokale Datenbank wurde sicher gespeichert und der Hintergrunddienst gestoppt. Du kannst dieses Browser-Tab jetzt schließen.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden text-[#f3f5f8]">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        watcher={watcher}
        updateStatus={updateStatus}
        onOpenUpdate={() => setUpdateModalOpen(true)}
        onRequestShutdown={() => setShutdownConfirmOpen(true)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {activeTab === 'fleet' && (
          <Sidebar
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelectSession={(id) => void handleSelectSession(id)}
            onCreateSession={(name) => void handleCreateSession(name)}
            onRequestDeleteSession={(s) => {
              setDeleteFilesToo(true);
              setDeleteTarget(s);
            }}
            watcher={watcher}
            onUpdateWatchPath={(p) => void handleUpdateWatchPath(p)}
            onToggleWatcher={(en) => void handleToggleWatcher(en)}
            onScanNow={() => void handleScanNow()}
          />
        )}

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <ErrorBoundary>
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center font-mono text-xs text-[#98a2b3]">
                  Ansicht wird geladen…
                </div>
              }
            >
            {activeTab === 'fleet' && (
              <FleetView
                detail={sessionDetail}
                regions={regions}
                syncRunning={syncStatus.running}
                onUpdateSession={(id, patch) => void handleUpdateSession(id, patch)}
                onRequestDelete={(s) => {
                  setDeleteFilesToo(true);
                  setDeleteTarget(s);
                }}
                onResolveAndFetchPrices={(s) => void handleResolveAndFetchPrices(s)}
                onUploadFile={(sid, fn, content) => void handleUploadFile(sid, fn, content)}
              />
            )}
            {activeTab === 'market' && !(marketAdvancedMode && marketSubView === 'scanner') && (
              <MarketView
                regions={regions}
                defaultRegionId={settings?.defaultRegionId ?? 10000002}
                excludeFlags={
                  settings?.excludeFlags ?? {
                    nullsec: false,
                    lowsec: false,
                    highsec: false,
                    npcStations: false,
                    playerStations: false,
                  }
                }
                syncStatus={syncStatus}
                advancedMode={marketAdvancedMode}
                onSetAdvancedMode={handleSetMarketAdvancedMode}
                onOpenScanner={() => setMarketSubView('scanner')}
                onUpdateExcludeFlags={(flags) => void handleUpdateExcludeFlags(flags)}
                onNotify={notify}
                onRegionsUpdated={setRegions}
                externalSelection={marketExternalSelection}
              />
            )}
            {scannerMounted && (
              <div
                className={
                  activeTab === 'market' && marketAdvancedMode && marketSubView === 'scanner'
                    ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
                    : 'hidden'
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0a0c10]/80 px-8 py-2.5 text-xs">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-[#98a2b3]">
                    <Radar className="h-3.5 w-3.5 text-[#fbbf24]" />
                    <span>Markt & Preise</span>
                    <span className="text-[#667085]">/</span>
                    <span className="text-[#fef3c7]">Erweiterte Optionen · Market Scanner</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMarketSubView('portal')}
                      className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#171b22] px-3 py-1 text-xs font-medium text-[#e2e8f0] transition-colors hover:border-[#4ade80]/50 hover:text-[#dcfce7] whitespace-nowrap"
                    >
                      <BarChart3 className="h-3.5 w-3.5 text-[#4ade80]" />
                      <span>Zurück zu Markt & Preise</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetMarketAdvancedMode(false)}
                      className="flex items-center gap-1.5 rounded-lg border border-[#4ade80]/45 bg-[#065f46]/85 px-3 py-1 text-xs font-medium text-[#dcfce7] transition-colors hover:bg-[#047857] whitespace-nowrap"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Standard-Ansicht</span>
                    </button>
                  </div>
                </div>
                <ScannerView
                  isActive={activeTab === 'market' && marketAdvancedMode && marketSubView === 'scanner'}
                  regions={regions}
                  defaultRegionId={settings?.defaultRegionId ?? 10000002}
                  excludeFlags={
                    settings?.excludeFlags ?? {
                      nullsec: false,
                      lowsec: false,
                      highsec: false,
                      npcStations: false,
                      playerStations: false,
                    }
                  }
                  scannerJob={scannerJob}
                  onUpdateExcludeFlags={(flags) => void handleUpdateExcludeFlags(flags)}
                  onOpenItemInMarket={(typeId, regionId) => {
                    setMarketExternalSelection({ typeId, regionId, seq: Date.now() });
                    setMarketSubView('portal');
                    setActiveTab('market');
                  }}
                  onNotify={notify}
                />
              </div>
            )}
            {activeTab === 'refinery' && (
              <RefineryView
                regions={regions}
                defaultRegionId={settings?.defaultRegionId ?? 10000002}
                sessions={sessions}
                activeSessionId={activeSessionId}
                syncStatus={syncStatus}
                onNotify={notify}
              />
            )}
            {activeTab === 'industry' && (
              <IndustryView
                regions={regions}
                defaultRegionId={settings?.defaultRegionId ?? 10000002}
                excludeFlags={
                  settings?.excludeFlags ?? {
                    nullsec: false,
                    lowsec: false,
                    highsec: false,
                    npcStations: false,
                    playerStations: false,
                  }
                }
                syncStatus={syncStatus}
                onNotify={notify}
              />
            )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Delete Session Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Fleet-Session löschen"
        description={`Möchtest du die Session „${deleteTarget?.name ?? ''}“ wirklich dauerhaft entfernen?`}
        confirmLabel="Session löschen"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDeleteSession()}
      >
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/[0.08] bg-[#0d1015] p-3.5 text-xs text-[#d5d9e0] select-none transition-colors hover:border-white/[0.14]">
          <CryoCheckbox
            checked={deleteFilesToo}
            tone="danger"
            onChange={() => setDeleteFilesToo((v) => !v)}
            ariaLabel="Verschobene Log-Dateien ebenfalls löschen"
          />
          <span>Verschobene Log-Dateien in <span className="font-mono">imported-logs/{deleteTarget?.id}/</span> ebenfalls löschen</span>
        </label>
      </ConfirmModal>

      <UpdateModal
        open={updateModalOpen}
        status={updateStatus}
        advancedMode={marketAdvancedMode}
        onClose={() => setUpdateModalOpen(false)}
        onStatusUpdated={setUpdateStatus}
        onNotify={notify}
      />

      <ConfirmModal
        open={shutdownConfirmOpen}
        title="Cryo Ops beenden"
        description="Der lokale Cryo-Ops-Dienst wird sicher gestoppt und alle offenen Datenbank-Änderungen werden gespeichert."
        confirmLabel="Beenden"
        tone="danger"
        onCancel={() => setShutdownConfirmOpen(false)}
        onConfirm={() => void handleConfirmShutdown()}
      />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed right-5 bottom-5 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`max-w-sm rounded-xl border px-4 py-2.5 text-xs shadow-xl backdrop-blur-md ${
                t.level === 'error'
                  ? 'border-[#fda4af]/40 bg-[#1a1214]/95 text-[#fecdd3]'
                  : t.level === 'warn'
                    ? 'border-[#fcd34d]/40 bg-[#1a1711]/95 text-[#fef08a]'
                    : t.level === 'success'
                      ? 'border-[#86efac]/40 bg-[#111a16]/95 text-[#bbf7d0]'
                      : 'border-[#93c5fd]/25 bg-[#121620]/95 text-[#e2e8f0]'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
