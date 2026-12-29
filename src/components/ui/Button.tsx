// Buttons: labelled Button, square IconButton, and Segmented for exclusive choices.
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Native = ButtonHTMLAttributes<HTMLButtonElement> & { 'data-testid'?: string };

const VARIANTS = {
  primary: 'bg-accent text-white hover:bg-accent-strong',
  secondary: 'border border-line bg-panel hover:bg-hover',
  ghost: 'hover:bg-hover',
  danger: 'text-red-600 hover:bg-red-500/10 dark:text-red-400',
};

export function Button({
  variant = 'secondary',
  className = '',
  ...rest
}: Native & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

/** Icon-only button. `label` is both the tooltip and the accessible name. */
export function IconButton({
  label,
  active,
  className = '',
  ...rest
}: Native & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-35 ${
        active ? 'bg-accent-soft text-accent-ink' : 'text-muted hover:bg-hover hover:text-ink'
      } ${className}`}
      {...rest}
    />
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  testid?: string;
  title?: string;
}

/** Row of mutually exclusive choices. `compact` hides labels on phones when there is an icon. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  compact,
  className = '',
}: {
  value: T;
  options: SegmentOption<T>[];
  onChange: (v: T) => void;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={`inline-flex rounded-lg bg-field p-0.5 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-testid={o.testid}
          title={o.title ?? o.label}
          aria-label={o.label}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex h-7 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px] font-medium transition-colors ${
            o.value === value
              ? 'bg-panel text-ink shadow-sm ring-1 ring-black/5 dark:bg-[#43454b] dark:ring-white/5'
              : 'text-muted hover:text-ink'
          }`}
        >
          {o.icon}
          <span className={compact && o.icon ? 'hidden md:inline' : ''}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
