import type { ReactNode } from 'react';
import { fromDisplayLength, lengthUnitSuffix, toDisplayLength } from '../../geometry/units';
import { useProjectStore } from '../../state/projectStore';
import type { MaterialDef } from '../../types/model';

/** Small form rows used by the outdoor panel. */

const INPUT = 'rounded border border-neutral-300 bg-transparent px-1.5 py-0.5 text-sm dark:border-neutral-600 dark:bg-neutral-900';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-neutral-400">{title}</h3>
      {children}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-neutral-500 dark:text-neutral-400">{label}</span>
      {children}
    </label>
  );
}

export function SelectField({ label, value, options, onChange, testid }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; testid: string }) {
  return (
    <Row label={label}>
      <select data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)} className={`w-32 ${INPUT}`}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Row>
  );
}

export function TextField({ label, value, onChange, testid }: { label: string; value: string; onChange: (v: string) => void; testid: string }) {
  return (
    <Row label={label}>
      <input data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)} className={`w-32 ${INPUT}`} />
    </Row>
  );
}

/** Number in the project's length unit. */
export function LengthField({ label, value, min, max, onChange, testid }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; testid: string }) {
  const units = useProjectStore((s) => s.settings.units);
  return (
    <Row label={label}>
      <span className="flex items-center gap-1">
        <input
          data-testid={testid}
          type="number"
          step="0.05"
          value={Math.round(toDisplayLength(value, units) * 1000) / 1000}
          onChange={(e) => {
            const n = parseFloat(e.target.value);
            if (!Number.isNaN(n)) onChange(Math.min(max, Math.max(min, fromDisplayLength(n, units))));
          }}
          className={`w-20 text-right ${INPUT}`}
        />
        <span className="w-4 text-xs text-neutral-400">{lengthUnitSuffix(units)}</span>
      </span>
    </Row>
  );
}

export function SliderField({ label, value, min, max, step, format, onChange, testid }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void; testid: string }) {
  const { beginHistoryGroup, endHistoryGroup } = useProjectStore.getState();
  return (
    <Row label={label}>
      <span className="flex items-center gap-2">
        <input
          data-testid={testid}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onPointerDown={beginHistoryGroup}
          onPointerUp={endHistoryGroup}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-20 accent-sky-500"
        />
        <span className="w-10 text-right text-xs tabular-nums text-neutral-500">{format(value)}</span>
      </span>
    </Row>
  );
}

/** Material choices limited to what makes sense outdoors, plus whatever is set now. */
export function outdoorMaterials(materials: MaterialDef[], use: 'ground' | 'facade' | 'roof' | 'paving' | 'timber', current: string) {
  const test: Record<typeof use, RegExp> = {
    ground: /^mat\.(ground|paving)\./,
    facade: /^mat\.(plaster|brick|paint|stone\.(stacked|concrete|microcement)|wood\.(deck|walnut|black|oakveneer|rustic))/,
    roof: /^mat\.(roof|stone\.slate|metal\.(black|copper|steel))/,
    paving: /^mat\.(paving|ground|stone|tile|brick|plaster|wood\.(deck|rustic))/,
    timber: /^mat\.(wood\.|paint\.|metal\.black)/,
  };
  const own = (m: MaterialDef) => !m.id.startsWith('mat.'); // user-made materials fit anywhere
  return materials.filter((m) => test[use].test(m.id) || own(m) || m.id === current).map((m) => ({ value: m.id, label: m.name }));
}
