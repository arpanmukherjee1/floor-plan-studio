import { useState } from 'react';
import { Check } from 'lucide-react';
import type { CustomPart } from '../../types/model';
import { cageOf, type EditCage } from '../geometry/cage';
import {
  bevelFaces, deleteElements, extrudeFaces, fillHole, insetFaces, loopCut, selectedEdges, sewSeam, toggleCrease, type CageMode,
} from '../geometry/cageOps';
import { addPiping, patchPart, saveCage } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { NumberField, Section, Segmented, Slider, TextButton, useLengthUnit } from './controls';

const MODES: { value: CageMode; label: string }[] = [
  { value: 'vertex', label: 'Points' }, { value: 'edge', label: 'Edges' }, { value: 'face', label: 'Faces' },
];

/** Mesh editing: what is selected and what can be done to it. The gizmo in the view moves it. */
export function CageTools({ part }: { part: CustomPart }) {
  const { cageMode, cageSelection, setCageMode, setScope, set } = useStudioStore();
  const unit = useLengthUnit();
  const [amount, setAmount] = useState(0.03);
  const cage = cageOf(part);
  const faces = cageMode === 'face' ? [...cageSelection].map(Number) : [];
  const edges = selectedEdges(cage, cageMode, cageSelection);
  const run = (next: EditCage, selection: Iterable<string> = cageSelection) => {
    if (next.faces.length) saveCage(part, next);
    set({ cageSelection: new Set(selection) });
  };
  const all = () =>
    set({
      cageSelection: new Set(
        cageMode === 'face' ? cage.faces.map((_, i) => String(i))
        : cageMode === 'vertex' ? cage.positions.flatMap((_, i) => (i % 3 ? [] : [String(i / 3)]))
        : cage.faces.flatMap((f) => f.map((v, i) => { const w = f[(i + 1) % f.length]; return v < w ? `${v}_${w}` : `${w}_${v}`; })),
      ),
    });

  return (
    <>
      <Section title={`Mesh of ${part.name}`} action={<TextButton testid="cage-done" primary onClick={() => setScope('parts')}><Check size={13} /> Done</TextButton>}>
        <Segmented testid="cage-mode" value={cageMode} options={MODES} onChange={setCageMode} />
        <div className="mt-2 flex items-center gap-1.5 text-xs">
          <span data-testid="cage-count" className="mr-auto text-neutral-500 dark:text-neutral-400">{cageSelection.size} selected</span>
          <TextButton testid="cage-all" onClick={all}>All</TextButton>
          <TextButton testid="cage-none" onClick={() => set({ cageSelection: new Set() })}>None</TextButton>
        </div>
        <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">Shift adds to the selection. In Edges, Alt picks the whole loop.</p>
      </Section>
      <Section title="Tools">
        <label className="mb-2 grid grid-cols-[1fr_72px] items-center text-xs">
          Amount ({unit.suffix})
          <NumberField testid="cage-amount" label="Amount" value={unit.toDisplay(amount)} step={0.5} onCommit={(v) => setAmount(unit.toMetres(v))} />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <TextButton testid="cage-extrude" disabled={!faces.length} onClick={() => run(extrudeFaces(cage, faces, amount))}>Extrude</TextButton>
          <TextButton testid="cage-inset" disabled={!faces.length} onClick={() => run(insetFaces(cage, faces, Math.abs(amount)))}>Inset</TextButton>
          <TextButton testid="cage-bevel" disabled={!faces.length} onClick={() => run(bevelFaces(cage, faces, Math.abs(amount)))}>Bevel face</TextButton>
          <TextButton
            testid="cage-loopcut"
            disabled={cageMode !== 'edge' || cageSelection.size !== 1}
            onClick={() => {
              const cut = loopCut(cage, [...cageSelection][0]);
              run(cut.cage, cut.edges);
            }}
          >
            Loop cut
          </TextButton>
          <TextButton testid="cage-crease" disabled={!edges.length} onClick={() => run(toggleCrease(cage, edges))}>Sharp edge</TextButton>
          <TextButton testid="cage-seam" title="Pull the edges into the padding, like a sewn channel" disabled={!edges.length} onClick={() => run(sewSeam(cage, edges, amount))}>Sewn seam</TextButton>
          <TextButton testid="cage-piping" title="Add a cord along the edges" disabled={!edges.length} onClick={() => addPiping(part, edges)}>Piping</TextButton>
          <TextButton testid="cage-fill" disabled={cageMode !== 'edge' || cageSelection.size !== 1} onClick={() => run(fillHole(cage, [...cageSelection][0]), [])}>Fill hole</TextButton>
          <TextButton testid="cage-delete" disabled={!cageSelection.size} onClick={() => run(deleteElements(cage, cageMode, cageSelection), [])}>Delete</TextButton>
        </div>
      </Section>
      <Section title="Surface">
        <Slider label="Smoothing" testid="cage-subdivision" min={0} max={3} step={1} value={part.subdivision} onChange={(subdivision) => patchPart(part.id, { subdivision })} format={(v) => String(v)} />
      </Section>
    </>
  );
}
