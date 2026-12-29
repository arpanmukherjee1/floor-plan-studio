// NumberField for lengths: stores metres, shows the project's units.
import { fromDisplayLength, lengthUnitSuffix, toDisplayLength } from '../../../geometry/units';
import { useProjectStore } from '../../../state/projectStore';
import { NumberField, type NumberFieldProps } from '../../ui';

export function LengthField({ value, onChange, min, max, ...rest }: Omit<NumberFieldProps, 'suffix'>) {
  const units = useProjectStore((s) => s.settings.units);
  return (
    <NumberField
      {...rest}
      suffix={lengthUnitSuffix(units)}
      value={toDisplayLength(value, units)}
      min={min == null ? undefined : toDisplayLength(min, units)}
      max={max == null ? undefined : toDisplayLength(max, units)}
      onChange={(v) => onChange(fromDisplayLength(v, units))}
    />
  );
}
