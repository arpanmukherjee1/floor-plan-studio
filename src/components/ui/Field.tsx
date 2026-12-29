// Form rows for side panels: a label on the left, one control on the right.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useProjectStore } from '../../state/projectStore';

const CONTROL =
  'h-7 rounded-md border border-transparent bg-field px-2 text-[13px] outline-none hover:border-line focus:border-accent focus:bg-panel';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-7 items-center justify-between gap-3">
      <span className="shrink-0 text-muted">{label}</span>
      {children}
    </label>
  );
}

const TYPING_PAUSE = 900; // ms

/** Makes a burst of typing one undo step. */
function useTypingAsOneStep() {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const end = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    useProjectStore.getState().endHistoryGroup();
  }, []);
  useEffect(() => end, [end]);
  const typed = (apply: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    else useProjectStore.getState().beginHistoryGroup();
    timer.current = setTimeout(end, TYPING_PAUSE);
    apply();
  };
  return { typed, end };
}

export function TextField({ label, value, onChange, testid }: { label: string; value: string; onChange: (v: string) => void; testid?: string }) {
  const { typed, end } = useTypingAsOneStep();
  return (
    <Field label={label}>
      <input data-testid={testid} value={value} onChange={(e) => typed(() => onChange(e.target.value))} onBlur={end} className={`${CONTROL} w-40`} />
    </Field>
  );
}

export interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  suffix?: string;
  min?: number;
  max?: number;
  step?: number;
  testid?: string;
}

/** Number input that commits on Enter or blur, so typing "2.5" is one undo step, not three. */
export function NumberField({ label, value, onChange, suffix, min = -Infinity, max = Infinity, step = 0.05, testid }: NumberFieldProps) {
  const shown = String(Math.round((Number.isFinite(value) ? value : 0) * 1000) / 1000);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);

  const commit = (text: string) => {
    const n = parseFloat(text);
    if (Number.isNaN(n)) return setDraft(shown);
    const next = Math.min(max, Math.max(min, n));
    setDraft(String(next));
    if (String(next) !== shown) onChange(next);
  };

  return (
    <Field label={label}>
      <span className="relative">
        <input
          data-testid={testid}
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit(draft);
            const dir = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
            if (!dir) return;
            e.preventDefault();
            commit(String(Math.round((parseFloat(draft) + dir * step * (e.shiftKey ? 10 : 1)) * 1000) / 1000));
          }}
          className={`${CONTROL} w-24 pr-7 text-right tabular-nums`}
        />
        {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-2xs text-muted">{suffix}</span>}
      </span>
    </Field>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  testid,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  testid?: string;
}) {
  return (
    <Field label={label}>
      <select data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)} className={`${CONTROL} w-40`}>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-panel">
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function ToggleField({ label, checked, onChange, testid }: { label: string; checked: boolean; onChange: (c: boolean) => void; testid?: string }) {
  return (
    <Field label={label}>
      <input
        data-testid={testid}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="relative h-[18px] w-8 cursor-pointer appearance-none rounded-full bg-neutral-300 transition-colors before:absolute before:left-0.5 before:top-0.5 before:size-3.5 before:rounded-full before:bg-white before:shadow-sm before:transition-transform checked:bg-accent checked:before:translate-x-3.5 dark:bg-neutral-600"
      />
    </Field>
  );
}

export function SearchInput({ value, onChange, placeholder, testid }: { value: string; onChange: (v: string) => void; placeholder: string; testid?: string }) {
  return (
    <input
      type="search"
      data-testid={testid}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${CONTROL} h-8 w-full placeholder:text-muted`}
    />
  );
}
