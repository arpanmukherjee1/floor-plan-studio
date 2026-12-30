import { useEffect, useState, type FormEvent } from 'react';
import { Button, SelectField, TextField } from '../components/ui';
import { DEFAULTS, GROUPS, type SetOptions, type SheetGroup } from './options';

const REMEMBER = 'floorplan.drawingSet';

function remembered(): SetOptions {
  try {
    const old = JSON.parse(localStorage.getItem(REMEMBER) ?? '{}') as Partial<SetOptions>;
    const groups = old.groups?.filter((g) => GROUPS.some((x) => x.id === g));
    return { ...DEFAULTS, ...(old.paper && ['A1', 'A2', 'A3'].includes(old.paper) && { paper: old.paper }), ...(typeof old.scale === 'number' && { scale: old.scale }), ...(groups?.length && { groups }) };
  } catch {
    return DEFAULTS;
  }
}

/** Paper, scale and sheets of the construction drawings. */
export function DrawingSetDialog({ onDone }: { onDone: (o: SetOptions | null) => void }) {
  const [o, setO] = useState(remembered);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onDone(null);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onDone]);
  const toggle = (g: SheetGroup) => setO({ ...o, groups: GROUPS.map((x) => x.id).filter((x) => (x === g ? !o.groups.includes(g) : o.groups.includes(x))) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      localStorage.setItem(REMEMBER, JSON.stringify(o));
    } catch {
      // private window: the choice is just not remembered
    }
    // let the button change before the drawing work blocks the page
    setTimeout(() => onDone(o), 30);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4" onClick={() => onDone(null)}>
      <form role="dialog" aria-modal="true" aria-label="Construction drawings" data-testid="drawing-set-dialog" onSubmit={submit} onClick={(e) => e.stopPropagation()} className="flex max-h-full w-full max-w-md flex-col overflow-y-auto rounded-xl bg-panel p-5 text-[13px] text-ink shadow-xl">
        <h2 className="text-base font-semibold">Construction drawings</h2>
        <p className="mb-3 mt-1 text-xs text-muted">One PDF to print at 100 %. It is a generated draft: a qualified engineer or architect has to check and sign it before building.</p>
        <div className="flex flex-col gap-1.5">
          <SelectField label="Paper" testid="set-paper" value={o.paper} options={['A3', 'A2', 'A1'].map((p) => ({ value: p, label: p }))} onChange={(p) => setO({ ...o, paper: p as SetOptions['paper'] })} />
          <SelectField
            label="Scale of plans" testid="set-scale" value={String(o.scale ?? '')}
            options={[{ value: '', label: 'Best fit' }, ...[50, 100, 200].map((n) => ({ value: String(n), label: `1:${n}` }))]}
            onChange={(s) => setO({ ...o, scale: s ? Number(s) : null })}
          />
          <TextField label="Revision" testid="set-revision" value={o.revision} onChange={(revision) => setO({ ...o, revision: revision.slice(0, 6) })} />
        </div>
        <fieldset className="mt-3 border-t border-line pt-2">
          <legend className="sr-only">Sheets</legend>
          {GROUPS.map((g) => (
            <label key={g.id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-1 py-1 hover:bg-hover">
              <input type="checkbox" data-testid={`set-${g.id}`} checked={o.groups.includes(g.id)} onChange={() => toggle(g.id)} className="size-4 accent-accent" />
              <span className="flex-1">{g.name}</span>
              <span className="text-2xs text-muted">{g.hint}</span>
            </label>
          ))}
        </fieldset>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onDone(null)}>Cancel</Button>
          <Button variant="primary" type="submit" data-testid="set-export" disabled={busy || !o.groups.length}>{busy ? 'Drawing…' : 'Save PDF'}</Button>
        </div>
      </form>
    </div>
  );
}
