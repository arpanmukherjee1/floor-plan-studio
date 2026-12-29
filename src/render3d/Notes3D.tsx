import { useState, type CSSProperties } from 'react';
import { Html } from '@react-three/drei';
import { useProjectStore } from '../state/projectStore';
import type { Floor } from '../types/model';

/** Clickable, editable pinned-note markers in the 3D scene (note-taking in demo mode). */
export function Notes3D({ floor }: { floor: Floor }) {
  const updateNote = useProjectStore((s) => s.updateNote);
  const removeNotes = useProjectStore((s) => s.removeNotes);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <group>
      {floor.notes.map((n) => (
        <group key={n.id} position={[n.position.x, floor.elevation + 1.5, n.position.y]}>
          <Html center zIndexRange={[120, 0]}>
            <div style={{ position: 'relative' }}>
              <button
                data-testid={`note3d-${n.id}`}
                onClick={() => setOpenId((id) => (id === n.id ? null : n.id))}
                style={pinStyle(n.resolved)}
                title={n.title}
              >
                ●
              </button>
              {openId === n.id && (
                <div style={cardStyle}>
                  <input
                    data-testid="note3d-title"
                    value={n.title}
                    onChange={(e) => updateNote(floor.id, n.id, { title: e.target.value })}
                    style={inputStyle}
                  />
                  <textarea
                    value={n.body}
                    rows={3}
                    placeholder="Note…"
                    onChange={(e) => updateNote(floor.id, n.id, { body: e.target.value })}
                    style={{ ...inputStyle, resize: 'vertical' }}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={!!n.resolved}
                      onChange={(e) => updateNote(floor.id, n.id, { resolved: e.target.checked })}
                    />
                    Resolved
                  </label>
                  <button
                    onClick={() => {
                      removeNotes(floor.id, [n.id]);
                      setOpenId(null);
                    }}
                    style={deleteStyle}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
}

const pinStyle = (resolved?: boolean): CSSProperties => ({
  width: 22,
  height: 22,
  borderRadius: '50%',
  border: '2px solid #fff',
  background: resolved ? '#22c55e' : '#f59e0b',
  color: '#fff',
  fontSize: 10,
  lineHeight: '18px',
  cursor: 'pointer',
  boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
  padding: 0,
});

const cardStyle: CSSProperties = {
  position: 'absolute',
  top: 26,
  left: '50%',
  transform: 'translateX(-50%)',
  width: 200,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: 8,
  borderRadius: 8,
  background: 'rgba(23,23,23,0.95)',
  color: '#fff',
  boxShadow: '0 6px 20px rgba(0,0,0,0.5)',
};

const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '4px 6px',
  borderRadius: 4,
  border: '1px solid #444',
  background: '#111',
  color: '#fff',
  fontSize: 13,
};

const deleteStyle: CSSProperties = {
  padding: '4px 6px',
  borderRadius: 4,
  border: 'none',
  background: '#ef4444',
  color: '#fff',
  fontSize: 12,
  cursor: 'pointer',
};
