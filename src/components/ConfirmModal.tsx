import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warn' | 'default';
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Abbrechen',
  tone = 'default',
  children,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  const confirmClass =
    tone === 'danger'
      ? 'bg-[#fda4af] hover:bg-[#fecdd3] text-[#1a0b0e]'
      : tone === 'warn'
        ? 'bg-[#fcd34d] hover:bg-[#fde68a] text-[#1a1506]'
        : 'border border-[#38bdf8]/40 bg-[#172554] hover:bg-[#1e3a8a] text-[#dbeafe] shadow-[0_0_20px_-4px_rgba(56,189,248,0.45)]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#12151b] p-6 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-lg font-semibold tracking-tight text-[#f3f5f8]">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-[#667085] transition-colors hover:bg-white/5 hover:text-[#f3f5f8]"
            aria-label="Schließen"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[#98a2b3]">{description}</p>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-white/10 bg-[#171b22] px-4 py-2 text-xs font-medium text-[#98a2b3] transition-colors hover:border-white/20 hover:text-[#f3f5f8] whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${confirmClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
