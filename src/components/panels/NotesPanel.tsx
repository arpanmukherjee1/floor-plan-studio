import { useState } from 'react';
import { CheckSquare, ListChecks, Plus, Square, StickyNote, Trash2, X } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { ProjectNote } from '../../types/model';

/** Drawer over the right panel for project-level notes: free text + checklists. */
export function NotesPanel() {
  const notes = useProjectStore((s) => s.doc.projectNotes);
  const addProjectNote = useProjectStore((s) => s.addProjectNote);
  const close = useViewStore((s) => s.toggleNotesPanel);
  const ordered = [...notes].sort((a, b) => a.order - b.order);

  return (
    <aside
      data-testid="notes-panel"
      className="absolute right-0 top-12 bottom-0 z-20 flex w-full flex-col border-l border-line bg-panel shadow-xl sm:w-80"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
          <StickyNote size={15} /> Project notes
        </span>
        <button data-testid="notes-close" aria-label="Close notes" onClick={close} className="rounded p-1 hover:bg-hover">
          <X size={16} />
        </button>
      </div>

      <div className="flex gap-2 border-b border-line p-2">
        <button
          data-testid="add-note-btn"
          onClick={() => addProjectNote('text')}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-line px-2 py-1 text-xs hover:bg-hover"
        >
          <Plus size={13} /> Note
        </button>
        <button
          data-testid="add-checklist-btn"
          onClick={() => addProjectNote('checklist')}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-line px-2 py-1 text-xs hover:bg-hover"
        >
          <ListChecks size={13} /> Checklist
        </button>
      </div>

      <div className="fp-scroll flex-1 overflow-y-auto p-2">
        {ordered.length === 0 && <p className="px-1 py-6 text-center text-xs text-muted">No notes yet.</p>}
        {ordered.map((n) => (
          <NoteCard key={n.id} note={n} />
        ))}
      </div>
    </aside>
  );
}

function NoteCard({ note }: { note: ProjectNote }) {
  const update = useProjectStore((s) => s.updateProjectNote);
  const remove = useProjectStore((s) => s.removeProjectNote);
  const addItem = useProjectStore((s) => s.addChecklistItem);
  const updateItem = useProjectStore((s) => s.updateChecklistItem);
  const removeItem = useProjectStore((s) => s.removeChecklistItem);
  const [newItem, setNewItem] = useState('');

  return (
    <div className="mb-2 rounded border border-line p-2">
      <div className="mb-1 flex items-center gap-1">
        <input
          data-testid="note-title"
          value={note.title ?? ''}
          onChange={(e) => update(note.id, { title: e.target.value })}
          className="flex-1 rounded bg-transparent px-1 py-0.5 text-[13px] font-medium outline-none focus:bg-field"
        />
        <button
          data-testid="note-delete"
          onClick={() => remove(note.id)}
          className="rounded p-1 text-muted hover:bg-hover hover:text-red-500"
        >
          <Trash2 size={14} />
        </button>
      </div>

      {note.type === 'text' ? (
        <textarea
          value={note.body ?? ''}
          rows={3}
          onChange={(e) => update(note.id, { body: e.target.value })}
          className="w-full rounded border border-line bg-transparent px-2 py-1 text-[13px]"
        />
      ) : (
        <div className="flex flex-col gap-1">
          {(note.items ?? []).map((it) => (
            <div key={it.id} className="flex items-center gap-1">
              <button
                data-testid="checklist-toggle"
                onClick={() => updateItem(note.id, it.id, { done: !it.done })}
                className="text-muted hover:text-accent-ink"
              >
                {it.done ? <CheckSquare size={15} /> : <Square size={15} />}
              </button>
              <input
                value={it.text}
                onChange={(e) => updateItem(note.id, it.id, { text: e.target.value })}
                className={`flex-1 bg-transparent px-1 text-[13px] outline-none ${it.done ? 'text-muted line-through' : ''}`}
              />
              <button onClick={() => removeItem(note.id, it.id)} className="text-muted hover:text-red-500">
                <X size={13} />
              </button>
            </div>
          ))}
          <input
            data-testid="checklist-add-input"
            value={newItem}
            placeholder="Add item + Enter"
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newItem.trim()) {
                addItem(note.id, newItem.trim());
                setNewItem('');
              }
            }}
            className="mt-1 w-full rounded border border-dashed border-line bg-transparent px-2 py-0.5 text-[13px]"
          />
        </div>
      )}
    </div>
  );
}
