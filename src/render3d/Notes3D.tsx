import { useState } from 'react';
import { Html } from '@react-three/drei';
import { MapPin, Trash2 } from 'lucide-react';
import { IconButton, ToggleField } from '../components/ui';
import { useProjectStore } from '../state/projectStore';
import type { Floor } from '../types/model';

const INPUT = 'w-full rounded-md border border-transparent bg-field px-2 py-1 outline-none focus:border-accent';

/** Pinned notes in the 3D view: a marker at eye height that opens a small editor. */
export function Notes3D({ floor }: { floor: Floor }) {
  const updateNote = useProjectStore((s) => s.updateNote);
  const removeNotes = useProjectStore((s) => s.removeNotes);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <group userData={{ helper: true }}>
      {floor.notes.map((n) => (
        <group key={n.id} position={[n.position.x, floor.elevation + 1.5, n.position.y]}>
          <Html center zIndexRange={[20, 0]}>
            <div data-ui-overlay className="relative">
              <button
                type="button"
                data-testid={`note3d-${n.id}`}
                title={n.title}
                aria-label={`Note: ${n.title}`}
                onClick={() => setOpenId((id) => (id === n.id ? null : n.id))}
                className={`flex size-7 items-center justify-center rounded-full border-2 border-white text-white shadow-md ${n.resolved ? 'bg-emerald-600' : 'bg-amber-600'}`}
              >
                <MapPin size={14} />
              </button>
              {openId === n.id && (
                <div className="absolute left-1/2 top-9 flex w-56 -translate-x-1/2 flex-col gap-2 rounded-lg border border-line bg-panel p-2.5 text-ink shadow-xl">
                  <div className="flex items-center gap-1">
                    <input
                      data-testid="note3d-title"
                      aria-label="Note title"
                      value={n.title}
                      onChange={(e) => updateNote(floor.id, n.id, { title: e.target.value })}
                      className={`${INPUT} font-medium`}
                    />
                    <IconButton label="Delete note" onClick={() => removeNotes(floor.id, [n.id])}>
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                  <textarea
                    aria-label="Note text"
                    value={n.body}
                    rows={3}
                    placeholder="Write a note"
                    onChange={(e) => updateNote(floor.id, n.id, { body: e.target.value })}
                    className={INPUT}
                  />
                  <ToggleField label="Resolved" checked={!!n.resolved} onChange={(resolved) => updateNote(floor.id, n.id, { resolved })} />
                </div>
              )}
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
}
