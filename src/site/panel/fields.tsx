import { MaterialField } from '../../components/materials/MaterialField';
import { Field, Section, SelectField, TextField } from '../../components/ui';
import { useProjectStore } from '../../state/projectStore';

/** Small form rows used by the outdoor panel. */

export { Section, SelectField, TextField };

/** Number in the project's length unit. */
export { LengthField } from '../../components/panels/properties/LengthField';

export function SliderField({ label, value, min, max, step, format, onChange, testid }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void; testid: string }) {
  const { beginHistoryGroup, endHistoryGroup } = useProjectStore.getState();
  return (
    <Field label={label}>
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
          onPointerCancel={endHistoryGroup}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-24 accent-accent"
        />
        <span className="w-10 text-right text-xs tabular-nums text-muted">{format(value)}</span>
      </span>
    </Field>
  );
}

const SUITS = {
  ground: /^mat\.(ground|paving)\./,
  facade: /^mat\.(plaster|brick|paint|stone\.(stacked|concrete|microcement)|wood\.(deck|walnut|black|oakveneer|rustic))/,
  roof: /^mat\.(roof|stone\.slate|metal\.(black|copper|steel))/,
  paving: /^mat\.(paving|ground|stone|tile|brick|plaster|wood\.(deck|rustic))/,
  timber: /^mat\.(wood\.|paint\.|metal\.black)/,
};

/** Material choices limited to what makes sense outdoors; user-made materials fit anywhere. */
export function OutdoorMaterialField({ use, ...props }: { use: keyof typeof SUITS; label: string; value: string; onChange: (id: string) => void; testid: string }) {
  return <MaterialField {...props} only={(m) => SUITS[use].test(m.id) || !m.id.startsWith('mat.')} />;
}
