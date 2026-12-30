import { useState, type FormEvent } from 'react';
import { formatLength, parseLength } from '../../geometry/units';
import type { Units } from '../../types/model';
import { PlainButton, PrimaryButton } from '../ui/buttons';
import { rescale, type Dimension } from './draftOps';
import { useDraftEditing } from './editing';

interface Props {
  dimension: Pick<Dimension, 'length'>;
  units: Units;
  onClose: () => void;
  /** What is being scaled. */
  subject?: 'scan' | 'drawing';
  /** Default: scale the draft. */
  onApply?: (factor: number) => void;
}

/** Enter one length measured with a tape; the whole scan is scaled to match it. */
export function MeasureDialog({ dimension, units, onClose, subject = 'scan', onApply }: Props) {
  const { edit } = useDraftEditing();
  const now = formatLength(dimension.length, units);
  const [value, setValue] = useState(now);
  const real = parseLength(value, units);
  const k = real && real > 0 ? real / dimension.length : null;
  const usable = k !== null && k > 0.05 && k < 20;

  const apply = (e: FormEvent) => {
    e.preventDefault();
    if (!usable) return;
    if (onApply) onApply(k);
    else edit((d) => rescale(d, k));
    onClose();
  };

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-neutral-900/40 p-4" onClick={onClose}>
      <form role="dialog" aria-label="Real measurement" onSubmit={apply} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-800">
        <label htmlFor="real-length" className="font-semibold">
          Real length of this side
        </label>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{subject === 'scan' ? 'Measure from wall to wall with a tape.' : 'Take it from the drawing or measure it on site, from wall to wall.'} The {subject} says {now}, and everything
          else will scale with it.</p>
        <input
          id="real-length"
          data-testid="measure-input"
          autoFocus
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setValue(e.target.value)}
          className="mt-3 h-11 w-full rounded-lg border border-neutral-300 bg-transparent px-3 text-lg tabular-nums dark:border-neutral-600"
        />
        {!usable && <p className="mt-1 text-sm text-red-600 dark:text-red-400">Enter a length such as {now}.</p>}
        <div className="mt-4 flex justify-end gap-2">
          <PlainButton onClick={onClose}>Cancel</PlainButton>
          <PrimaryButton type="submit" testid="measure-apply" disabled={!usable}>
            Scale the {subject}
          </PrimaryButton>
        </div>
      </form>
    </div>
  );
}
