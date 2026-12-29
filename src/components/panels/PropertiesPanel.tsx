import type { ReactNode } from 'react';
import { getCatalogItem } from '../../catalog/registry';
import { fromDisplayLength, lengthUnitSuffix, toDisplayLength } from '../../geometry/units';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Units } from '../../types/model';

/** Inspector for the single selected entity. Hidden when nothing (or many) are selected. */
export function PropertiesPanel() {
  const selection = useSelectionStore((s) => s.selection);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const materials = useProjectStore((s) => s.doc.materials);
  const units = useProjectStore((s) => s.settings.units);
  const ps = useProjectStore();

  if (selection.length !== 1 || !floor) return null;
  const ref = selection[0];
  if (ref.type === 'zone' || ref.type === 'fence') return null; // edited in site/SitePanel
  const fid = floor.id;

  let body: ReactNode = null;

  if (ref.type === 'item') {
    const it = floor.items.find((x) => x.id === ref.id);
    if (!it) return null;
    const def = it.source.kind === 'catalog' ? getCatalogItem(it.source.catalogItemId) : undefined;
    const params = def && def.build.kind === 'parametric' ? def.build.params : [];
    body = (
      <>
        <TextRow
          label="Name"
          testid="prop-name"
          value={it.name ?? def?.name ?? 'Item'}
          onChange={(v) => ps.updateItem(fid, it.id, { name: v })}
        />
        <LenRow
          label="Rotation"
          suffix="°"
          raw
          value={Math.round((it.transform.rotationY * 180) / Math.PI)}
          testid="prop-rotation"
          onChange={(deg) => ps.updateItem(fid, it.id, { transform: { ...it.transform, rotationY: (deg * Math.PI) / 180 } })}
        />
        {params.map((p) => {
          const cur = typeof it.params?.[p.key] === 'number' ? (it.params![p.key] as number) : (p.default as number);
          return (
            <LenRow
              key={p.key}
              testid={`prop-param-${p.key}`}
              label={p.label}
              suffix={p.unit === 'length' ? lengthUnitSuffix(units) : ''}
              value={p.unit === 'length' ? round(toDisplayLength(cur, units)) : cur}
              onChange={(v) =>
                ps.updateItem(fid, it.id, {
                  params: { ...it.params, [p.key]: p.unit === 'length' ? fromDisplayLength(v, units) : v },
                })
              }
            />
          );
        })}
        {it.source.kind === 'uploaded' && (
          <LenRow
            label="Scale"
            suffix="×"
            raw
            value={round(it.transform.scale.x)}
            onChange={(v) =>
              ps.updateItem(fid, it.id, { transform: { ...it.transform, scale: { x: v || 1, y: v || 1, z: v || 1 } } })
            }
          />
        )}
        <SelectRow
          label="Material"
          testid="prop-material"
          value={it.materialOverrides?.body ?? def?.defaultMaterials?.body ?? ''}
          options={materials.map((m) => ({ value: m.id, label: m.name }))}
          onChange={(v) => ps.updateItem(fid, it.id, { materialOverrides: { ...it.materialOverrides, body: v } })}
        />
      </>
    );
  } else if (ref.type === 'wall') {
    const w = floor.walls.find((x) => x.id === ref.id);
    if (!w) return null;
    body = (
      <>
        <LenRow label="Thickness" suffix={lengthUnitSuffix(units)} value={round(toDisplayLength(w.thickness, units))} onChange={(v) => ps.updateWall(fid, w.id, { thickness: clamp(fromDisplayLength(v, units), 0.02, 1) })} />
        <LenRow label="Height" suffix={lengthUnitSuffix(units)} value={round(toDisplayLength(w.height, units))} onChange={(v) => ps.updateWall(fid, w.id, { height: clamp(fromDisplayLength(v, units), 0.5, 10) })} />
      </>
    );
  } else if (ref.type === 'room') {
    const r = floor.rooms.find((x) => x.id === ref.id);
    if (!r) return null;
    body = (
      <>
        <TextRow label="Name" testid="prop-name" value={r.name} onChange={(v) => ps.updateRoom(fid, r.id, { name: v })} />
        <SelectRow label="Floor" value={r.floorMaterialId} options={materials.map((m) => ({ value: m.id, label: m.name }))} onChange={(v) => ps.updateRoom(fid, r.id, { floorMaterialId: v })} />
        <SelectRow label="Ceiling" value={r.ceilingMaterialId} options={materials.map((m) => ({ value: m.id, label: m.name }))} onChange={(v) => ps.updateRoom(fid, r.id, { ceilingMaterialId: v })} />
      </>
    );
  } else if (ref.type === 'opening') {
    const o = floor.openings.find((x) => x.id === ref.id);
    if (!o) return null;
    body = (
      <>
        <LenRow label="Width" suffix={lengthUnitSuffix(units)} value={round(toDisplayLength(o.width, units))} onChange={(v) => ps.updateOpening(fid, o.id, { width: clamp(fromDisplayLength(v, units), 0.3, 4) })} />
        <LenRow label="Height" suffix={lengthUnitSuffix(units)} value={round(toDisplayLength(o.height, units))} onChange={(v) => ps.updateOpening(fid, o.id, { height: clamp(fromDisplayLength(v, units), 0.3, 3) })} />
        <LenRow label="Sill" suffix={lengthUnitSuffix(units)} value={round(toDisplayLength(o.sillHeight, units))} onChange={(v) => ps.updateOpening(fid, o.id, { sillHeight: clamp(fromDisplayLength(v, units), 0, 2) })} />
        <CheckRow label="Flip hinge" checked={!!o.flipHinge} onChange={(c) => ps.updateOpening(fid, o.id, { flipHinge: c })} />
        <CheckRow label="Flip facing" checked={!!o.flipFacing} onChange={(c) => ps.updateOpening(fid, o.id, { flipFacing: c })} />
      </>
    );
  } else if (ref.type === 'note') {
    const n = floor.notes.find((x) => x.id === ref.id);
    if (!n) return null;
    body = (
      <>
        <TextRow label="Title" testid="prop-note-title" value={n.title} onChange={(v) => ps.updateNote(fid, n.id, { title: v })} />
        <div className="flex flex-col gap-1">
          <span className="text-sm text-neutral-500">Body</span>
          <textarea
            data-testid="prop-note-body"
            value={n.body}
            rows={4}
            onChange={(e) => ps.updateNote(fid, n.id, { body: e.target.value })}
            className="w-full rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm dark:border-neutral-600"
          />
        </div>
        <CheckRow label="Resolved" checked={!!n.resolved} onChange={(c) => ps.updateNote(fid, n.id, { resolved: c })} />
      </>
    );
  }

  return (
    <div data-testid="properties-panel" className="border-b border-neutral-200 p-3 dark:border-neutral-700">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">{ref.type}</div>
      <div className="flex flex-col gap-2">{body}</div>
      <button
        data-testid="prop-delete"
        onClick={() => {
          ps.deleteEntities(fid, [ref]);
          useSelectionStore.getState().clearSelection();
        }}
        className="mt-3 w-full rounded bg-red-500/90 px-2 py-1 text-sm text-white hover:bg-red-500"
      >
        Delete
      </button>
    </div>
  );
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      <span className="text-neutral-500">{label}</span>
      {children}
    </label>
  );
}

function TextRow({ label, value, onChange, testid }: { label: string; value: string; onChange: (v: string) => void; testid?: string }) {
  return (
    <Field label={label}>
      <input
        data-testid={testid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-32 rounded border border-neutral-300 bg-transparent px-2 py-0.5 dark:border-neutral-600"
      />
    </Field>
  );
}

function LenRow({
  label,
  value,
  onChange,
  suffix,
  testid,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  suffix?: string;
  raw?: boolean;
  testid?: string;
}) {
  return (
    <Field label={label}>
      <span className="flex items-center gap-1">
        <input
          data-testid={testid}
          type="number"
          value={Number.isFinite(value) ? value : 0}
          step="0.05"
          onChange={(e) => {
            const n = parseFloat(e.target.value);
            if (!Number.isNaN(n)) onChange(n);
          }}
          className="w-24 rounded border border-neutral-300 bg-transparent px-2 py-0.5 text-right dark:border-neutral-600"
        />
        {suffix && <span className="w-4 text-xs text-neutral-400">{suffix}</span>}
      </span>
    </Field>
  );
}

function SelectRow({
  label,
  value,
  options,
  onChange,
  testid,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  testid?: string;
}) {
  return (
    <Field label={label}>
      <select
        data-testid={testid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-32 rounded border border-neutral-300 bg-transparent px-1 py-0.5 dark:border-neutral-600"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function CheckRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (c: boolean) => void }) {
  return (
    <Field label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </Field>
  );
}
