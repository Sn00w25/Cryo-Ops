import { useState } from 'react';
import {
  FolderOpen,
  FolderSync,
  Lock,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type { FleetSession, WatcherStatus } from '../../shared/types.ts';

interface SidebarProps {
  sessions: FleetSession[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onCreateSession: (name: string) => void;
  onRequestDeleteSession: (session: FleetSession) => void;
  watcher: WatcherStatus | null;
  onUpdateWatchPath: (watchPath: string) => void;
  onToggleWatcher: (enabled: boolean) => void;
  onScanNow: () => void;
}

export function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateSession,
  onRequestDeleteSession,
  watcher,
  onUpdateWatchPath,
  onToggleWatcher,
  onScanNow,
}: SidebarProps) {
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingPath, setEditingPath] = useState(false);
  const [pathDraft, setPathDraft] = useState(watcher?.watchPath ?? '');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateSession(trimmed);
    setNewName('');
    setCreating(false);
  };

  const handleSavePath = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pathDraft.trim()) return;
    onUpdateWatchPath(pathDraft.trim());
    setEditingPath(false);
  };

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-white/[0.07] bg-[#0d1016]">
      {/* Sessions List */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-5 pt-5 pb-2">
          <span className="text-[11px] font-medium tracking-[0.12em] text-[#667085] uppercase">
            Fleet Sessions
          </span>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="rounded-md p-0.5 text-[#98a2b3] transition-colors hover:bg-white/[0.06] hover:text-[#38bdf8]"
            title="Neue Session anlegen"
            aria-label="Neue Session anlegen"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {creating && (
          <form onSubmit={handleCreate} className="px-4 pb-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="z. B. Ice Belt Op"
              autoFocus
              className="w-full rounded-lg border border-white/[0.12] bg-[#151921] px-3 py-1.5 text-xs text-[#f3f5f8] placeholder-[#667085] transition-colors focus:border-[#38bdf8]/65 focus:outline-none"
            />
            <div className="mt-2 flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg border border-[#38bdf8]/40 bg-[#172554] px-2 py-1.5 text-xs font-semibold text-[#dbeafe] shadow-[0_0_18px_-4px_rgba(56,189,248,0.45)] transition-all hover:bg-[#1e3a8a]"
              >
                Erstellen
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreating(false);
                  setNewName('');
                }}
                className="rounded-lg border border-white/[0.08] bg-[#151921] px-2.5 py-1.5 text-xs text-[#98a2b3] transition-colors hover:border-white/[0.16] hover:text-[#f3f5f8]"
              >
                Abbrechen
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {sessions.length === 0 ? (
            <p className="px-2 py-4 text-xs text-[#667085]">
              Noch keine Session vorhanden. Klicke oben auf +, um eine anzulegen.
            </p>
          ) : (
            <ul className="space-y-1">
              {sessions.map((s) => {
                const isSelected = s.id === activeSessionId;
                return (
                  <li key={s.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => onSelectSession(s.id)}
                      className={`w-full rounded-lg border px-3 py-2.5 pr-9 text-left transition-all duration-150 ${
                        isSelected
                          ? 'border-[#38bdf8]/30 bg-[#172554]/65 text-[#e0f2fe] shadow-[0_0_16px_-6px_rgba(56,189,248,0.4)]'
                          : 'border-transparent text-[#98a2b3] hover:bg-white/[0.04] hover:text-[#f3f5f8]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        {s.status === 'archived' && (
                          <span title="Abgeschlossen – Preise eingefroren" className="shrink-0 text-[#667085]">
                            <Lock className="h-3 w-3" />
                          </span>
                        )}
                        <span className="truncate text-sm font-medium">{s.name}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#667085] tabular-nums">
                        {s.pilotCount} Piloten · {s.fileCount} Logs · {s.payoutRate}%
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDeleteSession(s);
                      }}
                      title="Session löschen"
                      aria-label={`Session ${s.name} löschen`}
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-[#667085] opacity-0 transition-all hover:bg-[#fda4af]/10 hover:text-[#fda4af] group-hover:opacity-100 focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Folder Watcher Control */}
      <div className="border-t border-white/[0.07] bg-[#10141b] p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium tracking-[0.12em] text-[#667085] uppercase">
            Log-Watcher
          </span>
          <span
            className={`font-mono text-[11px] ${
              watcher?.enabled && watcher?.exists ? 'text-[#86efac]' : watcher?.lastError ? 'text-[#fcd34d]' : 'text-[#667085]'
            }`}
          >
            {watcher?.enabled ? (watcher.exists ? 'Aktiv' : 'Pfad fehlt') : 'Pausiert'}
          </span>
        </div>

        {!editingPath ? (
          <button
            type="button"
            onClick={() => {
              setPathDraft(watcher?.watchPath ?? '');
              setEditingPath(true);
            }}
            title={watcher?.watchPath}
            className="mt-2 flex w-full items-center gap-2 rounded-lg border border-white/[0.08] bg-[#151921] px-2.5 py-1.5 text-left font-mono text-[11px] text-[#98a2b3] transition-colors hover:border-white/[0.16] hover:text-[#f3f5f8]"
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#93c5fd]/75" />
            <span className="truncate">{watcher?.watchPath || 'Ordner wählen…'}</span>
          </button>
        ) : (
          <form onSubmit={handleSavePath} className="mt-2 space-y-2">
            <input
              type="text"
              value={pathDraft}
              onChange={(e) => setPathDraft(e.target.value)}
              placeholder="C:\Users\...\EVE\logs\Fleetlogs"
              className="w-full rounded-lg border border-white/[0.12] bg-[#151921] px-2.5 py-1.5 font-mono text-[11px] text-[#f3f5f8] transition-colors focus:border-[#38bdf8]/65 focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg border border-[#38bdf8]/40 bg-[#172554] px-2 py-1 text-[11px] font-semibold text-[#dbeafe] shadow-[0_0_16px_-4px_rgba(56,189,248,0.45)] transition-all hover:bg-[#1e3a8a]"
              >
                Speichern
              </button>
              <button
                type="button"
                onClick={() => setEditingPath(false)}
                className="rounded-lg border border-white/[0.08] bg-[#151921] px-2 py-1 text-[11px] text-[#98a2b3] transition-colors hover:border-white/[0.16] hover:text-[#f3f5f8]"
              >
                Abbruch
              </button>
            </div>
          </form>
        )}

        {watcher?.lastError && (
          <p className="mt-2 text-[11px] leading-snug text-amber-400">{watcher.lastError}</p>
        )}
        {watcher?.lastMovedFile && !watcher.lastError && (
          <p className="mt-2 truncate font-mono text-[11px] text-[#667085]">
            Zuletzt: {watcher.lastMovedFile}
          </p>
        )}

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleWatcher(!watcher?.enabled)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#151921] px-2 py-1.5 text-[11px] font-medium text-[#f3f5f8] transition-colors hover:border-white/[0.16] hover:bg-[#1b2029]"
          >
            {watcher?.enabled ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{watcher?.enabled ? 'Pause' : 'Start'}</span>
          </button>
          <button
            type="button"
            onClick={onScanNow}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#151921] px-2 py-1.5 text-[11px] font-medium text-[#f3f5f8] transition-colors hover:border-white/[0.16] hover:bg-[#1b2029]"
          >
            <FolderSync className="h-3 w-3" />
            <span>Scannen</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
