import { useState } from 'react';
import { CheckSquare, ListChecks, Plus, Square, StickyNote, Trash2, X } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { ProjectNote } from '../../types/model';

/** Right-side drawer for project-level notes: free text + checklists. */
export function NotesPanel() {
  const notes = useProjectStore((s) => s.doc.projectNotes);
  const addProjectNote = useProjectStore((s) => s.addProjectNote);
  const close = useViewStore((s) => s.toggleNotesPanel);
  const ordered = [...notes].sort((a, b) => a.order - b.order);

  return (
    <aside
      data-testid="notes-panel"
      className="absolute right-0 top-12 bottom-0 z-20 flex w-80 flex-col border-l border-neutral-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
    >
      <div className="flex items-center justify-between border-b border-neutral-200 px-3 py-2 dark:border-neutral-700">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <StickyNote size={15} /> Project Notes
        </span>
        <button data-testid="notes-close" onClick={close} className="rounded p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800">
          <X size={16} />
        </button>
      </div>

      <div className="flex gap-2 border-b border-neutral-200 p-2 dark:border-neutral-700">
        <button
          data-testid="add-note-btn"
          onClick={() => addProjectNote('text')}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-200 dark:border-neutral-600 dark:hover:bg-neutral-800"
        >
          <Plus size={13} /> Note
        </button>
        <button
          data-testid="add-checklist-btn"
          onClick={() => addProjectNote('checklist')}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-200 dark:border-neutral-600 dark:hover:bg-neutral-800"
        >
          <ListChecks size={13} /> Checklist
        </button>
      </div>

      <div className="fp-scroll flex-1 overflow-y-auto p-2">
        {ordered.length === 0 && <p className="px-1 py-6 text-center text-xs text-neutral-400">No notes yet.</p>}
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
    <div className="mb-2 rounded border border-neutral-200 p-2 dark:border-neutral-700">
      <div className="mb-1 flex items-center gap-1">
        <input
          data-testid="note-title"
          value={note.title ?? ''}
          onChange={(e) => update(note.id, { title: e.target.value })}
          className="flex-1 rounded bg-transparent px-1 py-0.5 text-sm font-medium outline-none focus:bg-neutral-100 dark:focus:bg-neutral-800"
        />
        <button
          data-testid="note-delete"
          onClick={() => remove(note.id)}
          className="rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-red-500 dark:hover:bg-neutral-800"
        >
          <Trash2 size={14} />
        </button>
      </div>

      {note.type === 'text' ? (
        <textarea
          value={note.body ?? ''}
          rows={3}
          onChange={(e) => update(note.id, { body: e.target.value })}
          className="w-full rounded border border-neutral-200 bg-transparent px-2 py-1 text-sm dark:border-neutral-700"
        />
      ) : (
        <div className="flex flex-col gap-1">
          {(note.items ?? []).map((it) => (
            <div key={it.id} className="flex items-center gap-1">
              <button
                data-testid="checklist-toggle"
                onClick={() => updateItem(note.id, it.id, { done: !it.done })}
                className="text-neutral-500 hover:text-sky-500"
              >
                {it.done ? <CheckSquare size={15} /> : <Square size={15} />}
              </button>
              <input
                value={it.text}
                onChange={(e) => updateItem(note.id, it.id, { text: e.target.value })}
                className={`flex-1 bg-transparent px-1 text-sm outline-none ${it.done ? 'text-neutral-400 line-through' : ''}`}
              />
              <button onClick={() => removeItem(note.id, it.id)} className="text-neutral-400 hover:text-red-500">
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
            className="mt-1 w-full rounded border border-dashed border-neutral-300 bg-transparent px-2 py-0.5 text-sm dark:border-neutral-600"
          />
        </div>
      )}
    </div>
  );
}
