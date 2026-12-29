import { useEffect, useRef, useState } from 'react';
import { MapPin, Trash2 } from 'lucide-react';
import { IconButton, ToggleField } from '../components/ui';
import { useProjectStore } from '../state/projectStore';
import type { Floor } from '../types/model';
import { Vector3 } from 'three';
import { cameraBridge } from './cameras/cameraBridge';

const INPUT = 'w-full rounded-md border border-transparent bg-field px-2 py-1 outline-none focus:border-accent';

/** Pinned notes over the 3D view: a marker at eye height that opens a small editor. Plain DOM, placed beside the canvas. */
export function Notes3D({ floors }: { floors: Floor[] }) {
  return floors.map((f) => <FloorNotes key={f.id} floor={f} />);
}

function FloorNotes({ floor }: { floor: Floor }) {
  const layer = useRef<HTMLDivElement>(null);
  const updateNote = useProjectStore((s) => s.updateNote);
  const removeNotes = useProjectStore((s) => s.removeNotes);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!floor.notes.length) return;
    const p = new Vector3();
    let frame = 0;
    const place = () => {
      frame = requestAnimationFrame(place);
      const camera = cameraBridge.live?.camera;
      const box = layer.current;
      if (!camera || !box) return;
      floor.notes.forEach((n, i) => {
        const pin = box.children[i] as HTMLElement | undefined;
        if (!pin) return;
        p.set(n.position.x, floor.elevation + 1.5, n.position.y).project(camera);
        pin.style.visibility = p.z < 1 ? '' : 'hidden';
        pin.style.transform = `translate(${((p.x + 1) / 2) * box.clientWidth}px, ${((1 - p.y) / 2) * box.clientHeight}px) translate(-50%, -50%)`;
      });
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [floor.notes, floor.elevation]);

  return (
    <div ref={layer} data-ui-overlay className="pointer-events-none absolute inset-0 overflow-hidden">
      {floor.notes.map((n) => (
        <div key={n.id} className="pointer-events-auto absolute left-0 top-0">
            <div className="relative">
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
        </div>
      ))}
    </div>
  );
}
