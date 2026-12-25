import { Check, Minus } from 'lucide-react';

type ControlTone = 'ice' | 'glow' | 'emerald' | 'amber' | 'danger';

interface CryoCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  tone?: ControlTone;
  onChange: () => void;
  title?: string;
  ariaLabel?: string;
}

const CHECKBOX_TONE: Record<
  ControlTone,
  {
    active: string;
    partial: string;
    hover: string;
    focus: string;
  }
> = {
  ice: {
    active:
      'border-[#38bdf8]/65 bg-[#172554] text-[#bae6fd] shadow-[0_0_12px_-2px_rgba(56,189,248,0.52),inset_0_1px_0_rgba(186,230,253,0.18)]',
    partial:
      'border-[#38bdf8]/55 bg-[#172554]/80 text-[#7dd3fc] shadow-[0_0_10px_-2px_rgba(56,189,248,0.42)]',
    hover: 'group-hover/chk:border-[#38bdf8]/50 group-hover/chk:bg-[#111c3a]',
    focus: 'peer-focus-visible:ring-2 peer-focus-visible:ring-[#38bdf8]/55 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-[#0a0c10]',
  },
  glow: {
    active:
      'border-[#38bdf8]/70 bg-[#172554] text-[#dbeafe] shadow-[0_0_14px_-2px_rgba(56,189,248,0.58),inset_0_1px_0_rgba(186,230,253,0.22)]',
    partial:
      'border-[#38bdf8]/60 bg-[#172554]/80 text-[#7dd3fc] shadow-[0_0_10px_-2px_rgba(56,189,248,0.45)]',
    hover: 'group-hover/chk:border-[#38bdf8]/55 group-hover/chk:bg-[#111c3a]',
    focus: 'peer-focus-visible:ring-2 peer-focus-visible:ring-[#38bdf8]/60 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-[#0a0c10]',
  },
  emerald: {
    active:
      'border-[#4ade80]/65 bg-[#065f46] text-[#dcfce7] shadow-[0_0_14px_-2px_rgba(34,197,94,0.55),inset_0_1px_0_rgba(187,247,208,0.22)]',
    partial:
      'border-[#4ade80]/55 bg-[#065f46]/80 text-[#86efac] shadow-[0_0_10px_-2px_rgba(34,197,94,0.45)]',
    hover: 'group-hover/chk:border-[#4ade80]/55 group-hover/chk:bg-[#082c22]',
    focus: 'peer-focus-visible:ring-2 peer-focus-visible:ring-[#4ade80]/60 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-[#0a0c10]',
  },
  amber: {
    active:
      'border-[#fbbf24]/65 bg-[#451a03] text-[#fef3c7] shadow-[0_0_14px_-2px_rgba(251,191,36,0.5),inset_0_1px_0_rgba(253,230,138,0.22)]',
    partial:
      'border-[#fbbf24]/55 bg-[#451a03]/80 text-[#fde68a] shadow-[0_0_10px_-2px_rgba(251,191,36,0.4)]',
    hover: 'group-hover/chk:border-[#fbbf24]/55 group-hover/chk:bg-[#231206]',
    focus: 'peer-focus-visible:ring-2 peer-focus-visible:ring-[#fbbf24]/60 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-[#0a0c10]',
  },
  danger: {
    active:
      'border-[#fda4af]/75 bg-[#fda4af]/20 text-[#ffe4e6] shadow-[0_0_12px_-3px_rgba(253,164,175,0.55),inset_0_1px_0_rgba(255,255,255,0.18)]',
    partial:
      'border-[#fda4af]/60 bg-[#fda4af]/14 text-[#fda4af]',
    hover: 'group-hover/chk:border-[#fda4af]/55 group-hover/chk:bg-[#1e1317]',
    focus: 'peer-focus-visible:ring-2 peer-focus-visible:ring-[#fda4af]/55 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-[#0a0c10]',
  },
};

export function CryoCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  tone = 'ice',
  onChange,
  title,
  ariaLabel,
}: CryoCheckboxProps) {
  const palette = CHECKBOX_TONE[tone];
  const stateClass = checked
    ? palette.active
    : indeterminate
      ? palette.partial
      : `border-white/[0.16] bg-[#0b0e14] text-transparent shadow-[inset_0_1px_2px_rgba(0,0,0,0.65)] ${disabled ? '' : palette.hover}`;

  return (
    <span
      title={title}
      className={`group/chk relative inline-flex h-4 w-4 shrink-0 items-center justify-center align-middle ${
        disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        ref={(el) => {
          if (el) el.indeterminate = indeterminate;
        }}
        onChange={onChange}
        aria-label={ariaLabel}
        className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none flex h-4 w-4 items-center justify-center rounded-[5px] border transition-all duration-150 ${stateClass} ${palette.focus}`}
      >
        {checked ? (
          <Check className="h-2.5 w-2.5 stroke-[3]" />
        ) : indeterminate ? (
          <Minus className="h-2.5 w-2.5 stroke-[3]" />
        ) : null}
      </span>
    </span>
  );
}

interface CryoToggleProps {
  checked: boolean;
  disabled?: boolean;
  tone?: 'glow' | 'ice' | 'emerald' | 'amber';
  onChange: () => void;
  title?: string;
  ariaLabel?: string;
}

export function CryoToggle({
  checked,
  disabled = false,
  tone = 'glow',
  onChange,
  title,
  ariaLabel,
}: CryoToggleProps) {
  const isEmerald = tone === 'emerald';
  const isAmber = tone === 'amber';
  const trackActive = isAmber
    ? 'border-[#fbbf24]/55 bg-[#451a03]/90 shadow-[0_0_14px_-2px_rgba(251,191,36,0.48),inset_0_1px_0_rgba(253,230,138,0.18)]'
    : isEmerald
      ? 'border-[#4ade80]/55 bg-[#065f46]/90 shadow-[0_0_14px_-2px_rgba(34,197,94,0.52),inset_0_1px_0_rgba(187,247,208,0.18)]'
      : 'border-[#38bdf8]/55 bg-[#172554]/90 shadow-[0_0_14px_-2px_rgba(56,189,248,0.5),inset_0_1px_0_rgba(186,230,253,0.16)]';
  const thumbActive = isAmber
    ? 'translate-x-[17px] bg-[#fde68a] shadow-[0_0_8px_rgba(251,191,36,0.85)]'
    : isEmerald
      ? 'translate-x-[17px] bg-[#bbf7d0] shadow-[0_0_8px_rgba(34,197,94,0.88)]'
      : 'translate-x-[17px] bg-[#bae6fd] shadow-[0_0_8px_rgba(56,189,248,0.85)]';
  const focusRing = isAmber
    ? 'focus-visible:ring-[#fbbf24]/60'
    : isEmerald
      ? 'focus-visible:ring-[#4ade80]/60'
      : 'focus-visible:ring-[#38bdf8]/60';
  const hoverBorder = isAmber
    ? 'hover:border-[#fbbf24]/40'
    : isEmerald
      ? 'hover:border-[#4ade80]/40'
      : 'hover:border-[#38bdf8]/40';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      title={title}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0a0c10] ${focusRing} ${
        disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'
      } ${
        checked
          ? trackActive
          : `border-white/[0.14] bg-[#0a0d13] shadow-[inset_0_1px_3px_rgba(0,0,0,0.7)] ${hoverBorder}`
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none block h-3.5 w-3.5 rounded-full transition-all duration-200 ease-out ${
          checked
            ? thumbActive
            : 'translate-x-[2px] bg-[#788396]'
        }`}
      />
    </button>
  );
}
