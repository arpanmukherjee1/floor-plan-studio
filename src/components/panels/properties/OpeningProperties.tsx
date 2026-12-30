import { clampOffset, DOOR_STYLES, doorStyle, goesUp } from '../../../geometry/openings';
import { wallLength } from '../../../geometry/walls';
import { useProjectStore } from '../../../state/projectStore';
import type { Floor, Opening } from '../../../types/model';
import { MaterialField } from '../../materials/MaterialField';
import { Section, SelectField, ToggleField } from '../../ui';
import { LengthField } from './LengthField';

const STYLES = {
  door: [...DOOR_STYLES],
  window: ['casement', 'grid', 'picture'],
  opening: [],
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function OpeningProperties({ floor, opening: o }: { floor: Floor; opening: Opening }) {
  const updateOpening = useProjectStore((s) => s.updateOpening);
  const set = (patch: Partial<Opening>) => updateOpening(floor.id, o.id, patch);
  const up = o.kind === 'door' && goesUp(doorStyle(o));
  const styles = STYLES[o.kind];
  const wall = floor.walls.find((w) => w.id === o.hostWallId);
  const len = wall ? wallLength(wall) : Infinity;

  return (
    <>
      {styles.length > 0 && (
        <Section title="Look">
          <SelectField label="Style" testid="prop-style" value={o.style ?? styles[0]} options={styles.map((s) => ({ value: s, label: cap(s) }))} onChange={(style) => set({ style })} />
          <MaterialField label={o.kind === 'door' ? 'Leaf and frame' : 'Frame'} value={o.materialId} onChange={(materialId) => set({ materialId })} />
        </Section>
      )}
      <Section title="Size and position">
        <LengthField label="Width" testid="prop-width" value={o.width} min={0.3} max={Math.min(12, len)} onChange={(width) => set({ width, offset: clampOffset(o.offset, width, len) })} />
        <LengthField label="Height" testid="prop-height" value={o.height} min={0.3} max={wall?.height ?? 3} onChange={(height) => set({ height })} />
        {o.kind === 'window' && <LengthField label="Sill height" testid="prop-sill" value={o.sillHeight} min={0} max={2.5} onChange={(sillHeight) => set({ sillHeight })} />}
        <LengthField label="From wall start" value={o.offset} min={0} max={len} onChange={(v) => set({ offset: clampOffset(v, o.width, len) })} />
      </Section>
      {o.kind === 'door' && up && (
        <Section title="Position">
          <ToggleField label="Open" testid="prop-raised" checked={!!o.flipFacing} onChange={(flipFacing) => set({ flipFacing })} />
        </Section>
      )}
      {o.kind === 'door' && !up && o.style !== 'sliding' && o.style !== 'barn' && (
        <Section title="Swing">
          <ToggleField label="Hinge on the other side" checked={!!o.flipHinge} onChange={(flipHinge) => set({ flipHinge })} />
          <ToggleField label="Open the other way" checked={!!o.flipFacing} onChange={(flipFacing) => set({ flipFacing })} />
        </Section>
      )}
    </>
  );
}
