import { Trash2 } from 'lucide-react';
import { addMovement, MOVEMENTS, withDuration, type PresetId } from '../../animation/objects/presets';
import { usePreviewStore } from '../../animation/objects/previewStore';
import { sameTarget, targetFor, targetName } from '../../animation/objects/targets';
import type { CustomObject, ObjectAnimation } from '../../types/model';
import { setAnimation } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { IconButton, NumberField, Section, SelectField, TextButton } from './controls';

/** Inspector: give the selected parts, a group or the whole object a movement. The keys are on the timeline below the view. */
export function MovementSection({ object }: { object: CustomObject }) {
  const selected = useStudioStore((s) => s.selected);
  if (!object.parts.length) return null;
  const { animation } = object;
  const target = targetFor(selected, object.parts);
  const moves = target && animation?.tracks.some((t) => sameTarget(t.target, target));
  const add = (id: PresetId) => {
    if (!target) return;
    const next = addMovement(object, id, target);
    setAnimation(next);
    usePreviewStore.setState({ playing: true, time: 0, trackId: next.tracks[next.tracks.length - 1].id, key: null });
  };
  const change = (patch: Partial<ObjectAnimation>) => animation && setAnimation({ ...animation, ...patch });
  return (
    <Section
      title={target ? `Movement: ${targetName(target, object.parts)}` : 'Movement'}
      action={moves && <IconButton label="Stop this from moving" testid="movement-clear" onClick={() => animation && setAnimation({ ...animation, tracks: animation.tracks.filter((t) => !sameTarget(t.target, target)) })}><Trash2 size={13} /></IconButton>}
    >
      {target ? (
        <div className="grid grid-cols-2 gap-1">
          {MOVEMENTS.map((m) => <TextButton key={m.id} testid={`movement-${m.id}`} title={m.hint} onClick={() => add(m.id)}>{m.label}</TextButton>)}
        </div>
      ) : (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">Group these parts (Ctrl+G) to move them together.</p>
      )}
      {animation && (
        <div className="mt-2">
          <SelectField
            label="Starts"
            testid="movement-trigger"
            value={animation.trigger}
            options={[{ value: 'always', label: 'By itself' }, { value: 'near', label: 'When you come near' }, { value: 'click', label: 'When clicked' }]}
            onChange={(trigger) => change({ trigger: trigger as ObjectAnimation['trigger'] })}
          />
          <SelectField
            label="Repeats"
            testid="movement-repeat"
            value={animation.repeat}
            options={[{ value: 'loop', label: 'Over and over' }, { value: 'pingpong', label: 'There and back' }, { value: 'once', label: 'Once' }]}
            onChange={(repeat) => change({ repeat: repeat as ObjectAnimation['repeat'] })}
          />
          <label className="grid grid-cols-[76px_1fr] items-center gap-2 py-0.5 text-xs">
            <span className="text-neutral-500 dark:text-neutral-400">Length (s)</span>
            <NumberField label="Length in seconds" testid="movement-duration" value={animation.duration} digits={2} step={0.1} min={0.1} max={600} onCommit={(v) => setAnimation(withDuration(animation, v))} />
          </label>
        </div>
      )}
    </Section>
  );
}
