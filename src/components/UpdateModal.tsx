import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { UpdateStatus } from '../../shared/types.ts';

interface UpdateModalProps {
  open: boolean;
  status: UpdateStatus | null;
  advancedMode?: boolean;
  onClose: () => void;
  onStatusUpdated: (status: UpdateStatus) => void;
  onNotify: (level: 'info' | 'success' | 'warn' | 'error', message: string) => void;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function UpdateModal({
  open,
  status,
  advancedMode = false,
  onClose,
  onStatusUpdated,
  onNotify,
}: UpdateModalProps) {
  const [repoInput, setRepoInput] = useState(status?.repo ?? '');
  const [tokenInput, setTokenInput] = useState('');
  const [showTokenSection, setShowTokenSection] = useState(false);
  const [savingRepo, setSavingRepo] = useState(false);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (open) {
      setRepoInput(status?.repo ?? '');
      setTokenInput('');
      setLocalError(null);
    }
  }, [open, status?.repo]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !applying && !restarting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, applying, restarting, onClose]);

  if (!open) return null;

  const currentVersion = status?.currentVersion ?? '1.0.0';
  const configuredRepo = status?.repo ?? '';
  const friendDownloadUrl = configuredRepo
    ? `https://github.com/${configuredRepo}/releases/latest/download/Cryo-Ops-Windows-Portable.zip`
    : '';
  const latest = status?.latestRelease ?? null;
  const displayError = localError ?? status?.error ?? null;

  const handleSaveSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRepo(true);
    setLocalError(null);
    try {
      const payload: Record<string, unknown> = { updateRepo: repoInput.trim() };
      if (tokenInput.trim()) {
        payload.updateToken = tokenInput.trim();
      }
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Einstellungen konnten nicht gespeichert werden.');
      }
      setTokenInput('');
      if (data.update) onStatusUpdated(data.update as UpdateStatus);
      onNotify('success', 'Update-Quelle gespeichert.');

      if (data.update?.repo) {
        await runCheck(data.update.repo as string);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSavingRepo(false);
    }
  };

  const handleClearToken = async () => {
    setSavingRepo(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearUpdateToken: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Token konnte nicht entfernt werden.');
      if (data.update) onStatusUpdated(data.update as UpdateStatus);
      onNotify('info', 'GitHub-Token entfernt.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Fehler beim Entfernen.');
    } finally {
      setSavingRepo(false);
    }
  };

  const runCheck = async (repoOverride?: string) => {
    setChecking(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/update/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(repoOverride ? { repo: repoOverride } : {}),
      });
      const data = (await res.json()) as UpdateStatus & { error?: string };
      if (!res.ok && data.error) {
        throw new Error(data.error);
      }
      onStatusUpdated(data);
      if (!data.error) {
        if (data.updateAvailable && data.latestRelease) {
          onNotify('success', `Neue Cryo Ops Version v${data.latestRelease.version} verfügbar.`);
        } else {
          onNotify('info', `Cryo Ops v${data.currentVersion} ist auf dem neuesten Stand.`);
        }
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Update-Prüfung fehlgeschlagen.');
    } finally {
      setChecking(false);
    }
  };

  const waitForRestartAndReload = (expectedVersion: string) => {
    const startedAt = Date.now();
    const poll = async () => {
      if (Date.now() - startedAt > 45_000) {
        setRestarting(false);
        setLocalError('Neustart dauert länger als erwartet. Bitte die Seite manuell neu laden.');
        return;
      }
      try {
        const res = await fetch('/api/update/status', { cache: 'no-store' });
        if (res.ok) {
          const next = (await res.json()) as UpdateStatus;
          if (next.currentVersion === expectedVersion || Date.now() - startedAt > 3000) {
            window.location.reload();
            return;
          }
        }
      } catch {
        // Server is restarting; keep polling
      }
      window.setTimeout(() => void poll(), 1000);
    };
    window.setTimeout(() => void poll(), 1400);
  };

  const handleApplyUpdate = async () => {
    setApplying(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/update/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Update konnte nicht installiert werden.');
      }
      setApplying(false);
      setRestarting(true);
      onNotify('success', `Update v${data.version} geladen – Cryo Ops startet neu…`);
      waitForRestartAndReload(String(data.version ?? ''));
    } catch (err) {
      setApplying(false);
      setLocalError(err instanceof Error ? err.message : 'Installation fehlgeschlagen.');
    }
  };

  const handleCopyFriendLink = async () => {
    if (!friendDownloadUrl) return;
    try {
      await navigator.clipboard.writeText(friendDownloadUrl);
      setCopiedLink(true);
      onNotify('success', 'Download-Link kopiert.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify('warn', 'Link konnte nicht in die Zwischenablage kopiert werden.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!applying && !restarting) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#10141b] text-[#f3f5f8] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
          <div>
            <div className="text-[11px] font-medium tracking-[0.12em] text-[#667085] uppercase">
              Cryo Ops · App-Updates
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-[#f3f5f8]">
              Version & automatische Updates
            </h2>
          </div>
          <button
            type="button"
            disabled={applying || restarting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#98a2b3] transition-colors hover:bg-white/[0.06] hover:text-[#f3f5f8] disabled:opacity-40"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Status Strip */}
          <div className="grid grid-cols-3 divide-x divide-white/[0.07] border-y border-white/[0.07] py-3">
            <div className="pr-4">
              <div className="text-[10px] tracking-[0.1em] text-[#667085] uppercase">Installiert</div>
              <div className="mt-1 font-mono text-sm font-semibold text-[#f3f5f8] tabular-nums">
                v{currentVersion}
              </div>
            </div>
            <div className="px-4">
              <div className="text-[10px] tracking-[0.1em] text-[#667085] uppercase">Modus</div>
              <div className="mt-1 text-xs font-medium text-[#d5d9e0]">
                {status?.portable ? 'Windows Portable' : 'Entwicklung'}
              </div>
            </div>
            <div className="pl-4">
              <div className="text-[10px] tracking-[0.1em] text-[#667085] uppercase">Status</div>
              <div
                className={`mt-1 text-xs font-medium ${
                  status?.updateAvailable
                    ? 'text-[#86efac]'
                    : displayError
                      ? 'text-[#fcd34d]'
                      : 'text-[#98a2b3]'
                }`}
              >
                {restarting
                  ? 'Startet neu…'
                  : status?.updateAvailable && latest
                    ? `v${latest.version} verfügbar`
                    : latest
                      ? 'Aktuell'
                      : 'Nicht geprüft'}
              </div>
            </div>
          </div>

          {/* Active Update Banner / Release Details */}
          {restarting ? (
            <div className="flex items-center gap-3 rounded-xl border border-[#86efac]/30 bg-[#86efac]/[0.08] px-4 py-3.5 text-xs text-[#bbf7d0]">
              <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
              <div>
                <div className="font-semibold">Cryo Ops wird aktualisiert und neu gestartet…</div>
                <div className="mt-0.5 text-[#bbf7d0]/80">
                  Deine lokale Preis-Datenbank und importierten Logs bleiben unverändert erhalten. Die Seite lädt automatisch neu.
                </div>
              </div>
            </div>
          ) : !advancedMode ? (
            status?.updateAvailable && status.portable && latest?.updateDownloadUrl ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#86efac]/25 bg-[#86efac]/[0.06] px-4 py-3">
                <div className="text-xs text-[#d5d9e0]">
                  Neue Version <span className="font-mono font-semibold text-[#86efac]">v{latest.version}</span> verfügbar.
                </div>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void handleApplyUpdate()}
                  className="flex items-center gap-1.5 rounded-lg bg-[#86efac] px-3.5 py-1.5 text-xs font-semibold text-[#0b1710] transition-colors hover:bg-[#bbf7d0] disabled:opacity-50"
                >
                  <ArrowDownToLine className={`h-3.5 w-3.5 ${applying ? 'animate-bounce' : ''}`} />
                  <span>{applying ? 'Lade Update…' : `Jetzt aktualisieren (v${latest.version})`}</span>
                </button>
              </div>
            ) : null
          ) : latest ? (
            <div className="space-y-3 border-b border-white/[0.07] pb-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[#f3f5f8] tabular-nums">
                      {latest.name || latest.tagName}
                    </span>
                    {latest.updateAssetSize ? (
                      <span className="font-mono text-[11px] text-[#667085] tabular-nums">
                        · {formatBytes(latest.updateAssetSize)}
                      </span>
                    ) : null}
                  </div>
                  {latest.publishedAt && (
                    <div className="mt-0.5 font-mono text-[11px] text-[#667085] tabular-nums">
                      Veröffentlicht: {new Date(latest.publishedAt).toLocaleString('de-DE')}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {status?.updateAvailable && status.portable && latest.updateDownloadUrl && (
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void handleApplyUpdate()}
                      className="flex items-center gap-1.5 rounded-lg bg-[#86efac] px-3.5 py-1.5 text-xs font-semibold text-[#0b1710] transition-colors hover:bg-[#bbf7d0] disabled:opacity-50"
                    >
                      <ArrowDownToLine className={`h-3.5 w-3.5 ${applying ? 'animate-bounce' : ''}`} />
                      <span>{applying ? 'Lade Update…' : `Jetzt aktualisieren (v${latest.version})`}</span>
                    </button>
                  )}
                  <a
                    href={latest.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 rounded-lg border border-white/[0.09] bg-[#151921] px-2.5 py-1.5 text-xs text-[#d5d9e0] transition-colors hover:border-white/[0.2] hover:text-[#f3f5f8]"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              {latest.body.trim() && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-white/[0.06] bg-[#0b0e14] px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap text-[#c3cad6]">
                  {latest.body.trim()}
                </div>
              )}

              {status?.updateAvailable && !status.portable && (
                <p className="text-[11px] leading-relaxed text-[#98a2b3]">
                  Hinweis: Die 1-Klick-Installation ist in der portablen Windows-Version aktiv (gestartet über <span className="font-mono text-[#d5d9e0]">Cryo Ops.exe</span>).
                </p>
              )}
            </div>
          ) : null}

          {displayError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#fcd34d]/30 bg-[#fcd34d]/[0.07] px-3.5 py-2.5 text-xs text-[#fef08a]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#fcd34d]" />
              <span>{displayError}</span>
            </div>
          )}

          {advancedMode && (
            <>
              {/* Friend Download Link */}
              {friendDownloadUrl && (
                <div className="space-y-1.5 border-b border-white/[0.07] pb-5">
                  <div className="text-[11px] font-medium tracking-[0.08em] text-[#98a2b3] uppercase">
                    Erst-Download-Link zum Teilen (Windows Portable)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={friendDownloadUrl}
                      className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0b0e14] px-3 py-1.5 font-mono text-[11px] text-[#c3cad6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyFriendLink()}
                      className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#151921] px-3 py-1.5 text-xs font-medium text-[#f3f5f8] transition-colors hover:border-white/[0.2]"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5 text-[#86efac]" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedLink ? 'Kopiert' : 'Kopieren'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#667085]">
                    Zeigt automatisch auf das neueste Release. Keine Node- oder Python-Installation nötig – einfach entpacken und starten.
                  </p>
                </div>
              )}

              {/* GitHub Repository Config */}
              <form onSubmit={(e) => void handleSaveSource(e)} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-medium tracking-[0.08em] text-[#98a2b3] uppercase">
                    GitHub-Repository für Releases
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="text"
                      value={repoInput}
                      onChange={(e) => setRepoInput(e.target.value)}
                      placeholder="z. B. dein-name/cryo-ops"
                      className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-[#151921] px-3 py-1.5 font-mono text-xs text-[#f3f5f8] placeholder-[#667085] focus:border-[#93c5fd]/70 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingRepo}
                      className="rounded-lg bg-[#93c5fd] px-3.5 py-1.5 text-xs font-semibold text-[#0c1524] transition-colors hover:bg-[#bfdbfe] disabled:opacity-50"
                    >
                      {savingRepo ? 'Speichere…' : 'Speichern'}
                    </button>
                  </div>
                </div>

                {/* Optional Private Repo Token */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowTokenSection((v) => !v)}
                    className="flex items-center gap-1.5 text-[11px] text-[#98a2b3] transition-colors hover:text-[#f3f5f8]"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[#667085]" />
                    <span>
                      {status?.hasToken
                        ? 'Privates Repo: Read-Only-Token hinterlegt'
                        : 'Optional: Token für privates Repository hinterlegen'}
                    </span>
                  </button>

                  {showTokenSection && (
                    <div className="mt-2 space-y-2 rounded-lg border border-white/[0.07] bg-[#0b0e14] p-3">
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value)}
                          placeholder={
                            status?.hasToken
                              ? 'Neuen Token eingeben zum Überschreiben…'
                              : 'github_pat_… (nur Contents: Read-Only)'
                          }
                          autoComplete="off"
                          className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-[#151921] px-3 py-1.5 font-mono text-xs text-[#f3f5f8] placeholder-[#667085] focus:border-[#93c5fd]/70 focus:outline-none"
                        />
                        {status?.hasToken && (
                          <button
                            type="button"
                            disabled={savingRepo}
                            onClick={() => void handleClearToken()}
                            className="rounded-lg border border-[#fda4af]/30 bg-[#fda4af]/[0.08] px-2.5 py-1.5 text-xs text-[#fecdd3] transition-colors hover:bg-[#fda4af]/15"
                          >
                            Entfernen
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[#667085]">
                        Nur nötig, wenn dein GitHub-Repo auf privat steht. Bleibt lokal gespeichert und wird nicht im Browser angezeigt.
                      </p>
                    </div>
                  )}
                </div>
              </form>

              {/* Local DB Safety Note */}
              <div className="flex items-center gap-2 text-[11px] text-[#667085]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#86efac]/80" />
                <span>
                  Bei Updates wird nur der Ordner <span className="font-mono text-[#98a2b3]">app/</span> ersetzt – deine lokale Datenbank (<span className="font-mono text-[#98a2b3]">data/</span>) und Logs bleiben unangetastet.
                </span>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#0d1016] px-6 py-3.5">
          <div className="font-mono text-[11px] text-[#667085] tabular-nums">
            {status?.checkedAt
              ? `Geprüft: ${new Date(status.checkedAt).toLocaleTimeString('de-DE')}`
              : 'Noch nicht geprüft'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={checking || applying || restarting}
              onClick={() => void runCheck()}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#151921] px-3 py-1.5 text-xs font-medium text-[#f3f5f8] transition-colors hover:border-white/[0.2] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Prüfe…' : 'Nach Updates suchen'}</span>
            </button>
            <button
              type="button"
              disabled={applying || restarting}
              onClick={onClose}
              className="rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs text-[#98a2b3] transition-colors hover:text-[#f3f5f8] disabled:opacity-40"
            >
              Schließen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
