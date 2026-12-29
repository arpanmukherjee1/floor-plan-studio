/** Small building blocks shared by the lighting, camera and photo panels. */
import type { ReactNode } from 'react';
import { Segmented } from '../../components/ui';

export function Panel({ title, action, testid, children }: { title: ReactNode; action?: ReactNode; testid: string; children: ReactNode }) {
  return (
    <section
      data-ui-overlay
      data-testid={testid}
      className="fp-scroll pointer-events-auto absolute bottom-3 right-3 z-10 flex max-h-[calc(100%-4.5rem)] w-72 max-w-[calc(100%-1.5rem)] flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-panel p-3 shadow-lg"
    >
      <header className="flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 font-semibold">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Row({ label, value, children }: { label: string; value?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
      </div>
      {children}
    </div>
  );
}

export function Choice<T extends string | number>({ value, options, onChange, testid }: { value: T; options: [T, string][]; onChange: (v: T) => void; testid: string }) {
  return (
    <Segmented
      className="w-full [&>button]:px-1 [&>button]:text-xs"
      value={String(value)}
      onChange={(key) => onChange(options.find(([v]) => String(v) === key)![0])}
      options={options.map(([v, label]) => ({ value: String(v), label, testid: `${testid}-${v}` }))}
    />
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
        className="w-full accent-accent"
      />
    </Row>
  );
}
