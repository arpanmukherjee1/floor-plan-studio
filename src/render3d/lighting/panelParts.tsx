/** Small building blocks shared by the lighting, camera and photo panels. */
import type { ReactNode } from 'react';

export function Panel({ title, action, testid, children }: { title: ReactNode; action?: ReactNode; testid: string; children: ReactNode }) {
  return (
    <section
      data-ui-overlay
      data-testid={testid}
      className="fp-scroll pointer-events-auto absolute bottom-3 right-3 z-10 flex max-h-[calc(100%-1.5rem)] w-72 max-w-[calc(100%-1.5rem)] flex-col gap-3 overflow-y-auto rounded-lg border border-neutral-300 bg-white/95 p-3 text-sm text-neutral-800 shadow-lg backdrop-blur dark:border-neutral-600 dark:bg-neutral-800/95 dark:text-neutral-100"
    >
      <header className="flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 font-medium">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Row({ label, value, children }: { label: string; value?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs text-neutral-500 dark:text-neutral-400">
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
      </div>
      {children}
    </div>
  );
}

export function Choice<T extends string | number>({
  value,
  options,
  onChange,
  testid,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  testid: string;
}) {
  return (
    <div role="radiogroup" className="flex overflow-hidden rounded border border-neutral-300 dark:border-neutral-600">
      {options.map(([v, label]) => (
        <button
          key={v}
          role="radio"
          aria-checked={v === value}
          data-testid={`${testid}-${v}`}
          onClick={() => onChange(v)}
          className={`flex-1 px-1 py-1 text-xs ${v === value ? 'bg-sky-500 text-white' : 'hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Slider({
  label,
  value,
  shown,
  min,
  max,
  step,
  testid,
  onChange,
  onStart,
  onEnd,
}: {
  label: string;
  value: number;
  shown: string;
  min: number;
  max: number;
  step: number;
  testid: string;
  onChange: (v: number) => void;
  onStart?: () => void;
  onEnd?: () => void;
}) {
  return (
    <Row label={label} value={shown}>
      <input
        type="range"
        aria-label={label}
        data-testid={testid}
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={onStart}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-sky-500"
      />
    </Row>
  );
}
