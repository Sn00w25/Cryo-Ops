import { ArrowDownToLine, BarChart3, Layers, Power } from 'lucide-react';
import type { UpdateStatus, WatcherStatus } from '../../shared/types.ts';

export type ActiveTab = 'fleet' | 'market';

interface TopNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  watcher: WatcherStatus | null;
  updateStatus: UpdateStatus | null;
  onOpenUpdate: () => void;
  onRequestShutdown?: () => void;
}

export function TopNav({
  activeTab,
  onSelectTab,
  watcher,
  updateStatus,
  onOpenUpdate,
  onRequestShutdown,
}: TopNavProps) {
  const watcherActive = Boolean(watcher?.enabled && watcher?.exists);
  const watcherLabel = watcher?.enabled
    ? watcher.exists
      ? 'Log-Watcher Aktiv'
      : 'Log-Watcher: Pfad fehlt'
    : 'Log-Watcher Pausiert';
  const hasUpdate = Boolean(updateStatus?.updateAvailable && updateStatus.latestRelease);

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-white/[0.07] bg-[#0d1016]/95 px-6 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-8">
        {/* Brand */}
        <div className="shrink-0">
          <div className="text-[10px] font-medium tracking-[0.15em] text-[#667085] uppercase leading-none">
            EVE Online
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-base font-bold tracking-tight text-[#f3f5f8] leading-none whitespace-nowrap">
            <span>Cryo Ops</span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-[#0a0c10]/70 p-1">
          <button
            type="button"
            onClick={() => onSelectTab('fleet')}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-150 whitespace-nowrap ${
              activeTab === 'fleet'
                ? 'bg-[#c4b5fd]/16 text-[#f3f5f8] shadow-[inset_0_1px_0_0_rgba(196,181,253,0.18)]'
                : 'text-[#98a2b3] hover:bg-white/[0.04] hover:text-[#f3f5f8]'
            }`}
          >
            <Layers className={`h-4 w-4 shrink-0 ${activeTab === 'fleet' ? 'text-[#c4b5fd]' : ''}`} />
            <span>Aktive Fleet & Mining</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('market')}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-150 whitespace-nowrap ${
              activeTab === 'market'
                ? 'bg-[#93c5fd]/16 text-[#f3f5f8] shadow-[inset_0_1px_0_0_rgba(147,197,253,0.2)]'
                : 'text-[#98a2b3] hover:bg-white/[0.04] hover:text-[#f3f5f8]'
            }`}
          >
            <BarChart3 className={`h-4 w-4 shrink-0 ${activeTab === 'market' ? 'text-[#93c5fd]' : ''}`} />
            <span>Markt & Preise</span>
          </button>
        </nav>
      </div>

      {/* Right Controls: Version / Update + Compact Watcher Indicator */}
      <div className="flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenUpdate}
          title={
            hasUpdate
              ? `Update v${updateStatus?.latestRelease?.version} verfügbar`
              : `Cryo Ops v${updateStatus?.currentVersion ?? '1.0.0'} – Updates prüfen`
          }
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] tabular-nums transition-colors whitespace-nowrap ${
            hasUpdate
              ? 'border-[#86efac]/40 bg-[#86efac]/14 text-[#bbf7d0] hover:bg-[#86efac]/20'
              : 'border-white/[0.08] bg-white/[0.03] text-[#98a2b3] hover:border-white/[0.18] hover:text-[#f3f5f8]'
          }`}
        >
          <ArrowDownToLine className={`h-3.5 w-3.5 ${hasUpdate ? 'text-[#86efac]' : 'text-[#667085]'}`} />
          <span>
            {hasUpdate
              ? `Update v${updateStatus?.latestRelease?.version}`
              : `v${updateStatus?.currentVersion ?? '1.0.0'}`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (activeTab !== 'fleet') onSelectTab('fleet');
          }}
          title={
            watcher?.watchPath
              ? `${watcherLabel} (${watcher.watchPath})`
              : watcherLabel
          }
          className={`hidden shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-[11px] transition-colors sm:flex whitespace-nowrap ${
            watcherActive
              ? 'border-[#86efac]/25 bg-[#86efac]/[0.08] text-[#bbf7d0]'
              : watcher?.lastError || (watcher?.enabled && !watcher?.exists)
                ? 'border-[#fcd34d]/25 bg-[#fcd34d]/[0.08] text-[#fef08a]'
                : 'border-white/[0.08] bg-white/[0.03] text-[#98a2b3]'
          } ${activeTab !== 'fleet' ? 'cursor-pointer hover:border-white/[0.2]' : 'cursor-default'}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              watcherActive
                ? 'bg-[#86efac]'
                : watcher?.lastError || (watcher?.enabled && !watcher?.exists)
                  ? 'bg-[#fcd34d]'
                  : 'bg-[#667085]'
            }`}
          />
          <span>{watcherLabel}</span>
        </button>

        {updateStatus?.portable && onRequestShutdown && (
          <button
            type="button"
            onClick={onRequestShutdown}
            title="Cryo Ops beenden"
            aria-label="Cryo Ops beenden"
            className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-[#98a2b3] transition-colors hover:border-[#fda4af]/40 hover:bg-[#fda4af]/10 hover:text-[#fecdd3] whitespace-nowrap"
          >
            <Power className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Beenden</span>
          </button>
        )}
      </div>
    </header>
  );
}
