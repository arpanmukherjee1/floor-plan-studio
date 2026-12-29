import { useProjectStore } from '../../../state/projectStore';
import type { Floor, PinnedNote } from '../../../types/model';
import { Section, TextField, ToggleField } from '../../ui';

export function NoteProperties({ floor, note }: { floor: Floor; note: PinnedNote }) {
  const updateNote = useProjectStore((s) => s.updateNote);
  return (
    <Section title="Note">
      <TextField label="Title" testid="prop-note-title" value={note.title} onChange={(title) => updateNote(floor.id, note.id, { title })} />
      <textarea
        data-testid="prop-note-body"
        aria-label="Note text"
        placeholder="Write a note"
        value={note.body}
        rows={5}
        onChange={(e) => updateNote(floor.id, note.id, { body: e.target.value })}
        className="w-full rounded-md border border-transparent bg-field px-2 py-1.5 outline-none focus:border-accent focus:bg-panel"
      />
      <ToggleField label="Resolved" checked={!!note.resolved} onChange={(resolved) => updateNote(floor.id, note.id, { resolved })} />
    </Section>
  );
}
