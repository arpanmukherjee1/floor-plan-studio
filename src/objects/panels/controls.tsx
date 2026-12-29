import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useProjectStore } from '../../state/projectStore';

/** Small form controls shared by the studio panels and the material editor. */

const FIELD = 'w-full rounded border border-neutral-300 bg-transparent px-1.5 py-1 text-xs tabular-nums outline-none focus:border-sky-500 dark:border-neutral-600';

/** Drags and slider moves count as one undo step. */
export const historyGroup = {
  onPointerDown: () => useProjectStore.getState().beginHistoryGroup(),
  onPointerUp: () => useProjectStore.getState().endHistoryGroup(),
  onPointerCancel: () => useProjectStore.getState().endHistoryGroup(),
};

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-neutral-200 px-3 py-2.5 dark:border-neutral-700">
      <div className="mb-2 flex h-5 items-center justify-between">
        <h3 className="text-xs font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function IconButton({ label, testid, active, disabled, onClick, children }: {
  label: string; testid?: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testid}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center justify-center gap-1 rounded p-1.5 text-xs disabled:opacity-30 ${
        active ? 'bg-sky-500 text-white' : 'hover:bg-neutral-200 dark:hover:bg-neutral-700'
      }`}
    >
      {children}
    </button>
  );
}

export function TextButton({ testid, title, primary, disabled, onClick, children }: { testid?: string; title?: string; primary?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testid}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 ${
        primary ? 'bg-sky-500 text-white hover:bg-sky-600' : 'border border-neutral-300 hover:bg-neutral-200 dark:border-neutral-600 dark:hover:bg-neutral-700'
      }`}
    >
      {children}
    </button>
  );
}

/** Number input that commits on Enter or blur. */
export function NumberField({ value, onCommit, testid, label, digits = 1, step, min, max }: {
  value: number; onCommit: (v: number) => void; testid?: string; label: string; digits?: number; step?: number; min?: number; max?: number;
}) {
  const shown = String(Number(value.toFixed(digits)));
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const v = Number(text.replace(',', '.'));
    if (text.trim() === '' || !Number.isFinite(v)) return setText(shown);
    if (text !== shown) onCommit(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
  };
  return (
    <input
      data-testid={testid}
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (step && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          onCommit(value + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1));
        }
      }}
      className={FIELD}
    />
  );
}

export function Slider({ label, value, min, max, step, onChange, testid, format }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; testid?: string; format?: (v: number) => string;
}) {
  return (
    <label className="grid grid-cols-[76px_1fr_44px] items-center gap-2 py-0.5 text-xs">
      <span className="text-neutral-500 dark:text-neutral-400">{label}</span>
      <input
        type="range"
        data-testid={testid}
        min={min}
        max={max}
        step={step}
        value={value}
        {...historyGroup}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full accent-sky-500"
      />
      <span className="text-right tabular-nums">{format ? format(value) : value.toFixed(2)}</span>
    </label>
  );
}

/** Colour well. Typing or dragging in the picker is one undo step until it closes. */
export function ColorField({ label, value, onChange, testid }: { label: string; value: string; onChange: (v: string) => void; testid?: string }) {
  const open = useRef(false);
  const group = (on: boolean) => {
    if (open.current === on) return;
    open.current = on;
    if (on) historyGroup.onPointerDown();
    else historyGroup.onPointerUp();
  };
  useEffect(() => () => group(false), []); // removed while focused: no blur event arrives
  return (
    <label className="grid grid-cols-[76px_1fr] items-center gap-2 py-0.5 text-xs">
      <span className="text-neutral-500 dark:text-neutral-400">{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="color"
          data-testid={testid}
          value={value}
          onFocus={() => group(true)}
          onBlur={() => group(false)}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-10 cursor-pointer rounded border border-neutral-300 bg-transparent dark:border-neutral-600"
        />
        <span className="font-mono text-neutral-500 dark:text-neutral-400">{value}</span>
      </span>
    </label>
  );
}

export function SelectField({ label, value, options, onChange, testid }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; testid?: string;
}) {
  return (
    <label className="grid grid-cols-[76px_1fr] items-center gap-2 py-0.5 text-xs">
      <span className="text-neutral-500 dark:text-neutral-400">{label}</span>
      <select data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD} dark:bg-neutral-800`}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, testid }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testid?: string;
}) {
  return (
    <div className="flex overflow-hidden rounded-md border border-neutral-300 text-xs dark:border-neutral-600">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          data-testid={testid && `${testid}-${o.value}`}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 px-2 py-1 ${value === o.value ? 'bg-sky-500 text-white' : 'hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Furniture-scale lengths: centimetres or inches. */
export function useLengthUnit(): { suffix: string; toDisplay: (m: number) => number; toMetres: (v: number) => number } {
  const imperial = useProjectStore((s) => s.settings.units === 'imperial');
  const k = imperial ? 1 / 0.0254 : 100;
  return { suffix: imperial ? 'in' : 'cm', toDisplay: (m) => m * k, toMetres: (v) => v / k };
}
