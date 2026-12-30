import { useEffect, useMemo, useState } from 'react';
import { MousePointer2, PencilLine, RotateCw, Ruler, TriangleAlert, Undo2 } from 'lucide-react';
import { IconButton } from '../../components/ui';
import { dist } from '../../geometry/vec';
import { DraftEditingContext } from '../../scan/review/editing';
import { addWall, removeFromDraft } from '../../scan/review/draftOps';
import { MeasureDialog } from '../../scan/review/MeasureDialog';
import { PlanEditor, type Layers, type Selection } from '../../scan/review/PlanEditor';
import { useProjectStore } from '../../state/projectStore';
import type { Vec2 } from '../../types/model';
import { importEditing, setScale, useImport } from '../importStore';
import { turnSheet } from '../runImport';
import { nameIn, nameIsDrawn, type Sheet } from '../sheet';
import { CheckPanel } from './CheckPanel';

/** What was found, drawn over the faded picture: check, correct, set the scale, create. */
export function CheckScreen() {
  const sheet = useImport((s) => s.sheets[s.current]);
  return sheet ? <Check key={sheet.id + sheet.quarters} sheet={sheet} /> : null;
}

export type Tool = 'select' | 'wall' | 'ruler';

function Check({ sheet }: { sheet: Sheet }) {
  const { sheets, current, error } = useImport();
  const units = useProjectStore((s) => s.settings.units);
  const [selection, setSelection] = useState<Selection>(null);
  const [tool, setTool] = useState<Tool>(sheet.empty && !sheet.draft.walls.length ? 'wall' : 'select');
  const [measured, setMeasured] = useState<{ length: number } | null>(null);
  const [opacity, setOpacity] = useState(0.45);
  const { draft, names } = sheet;
  const layers: Layers = { scan: opacity > 0, walls: true, openings: true, items: true, path: false };

  const href = useMemo(() => URL.createObjectURL(sheet.picture), [sheet.picture]);
  useEffect(() => () => URL.revokeObjectURL(href), [href]);
  const picture = useMemo(() => ({ href, x: 0, y: 0, ...sheet.size }), [href, sheet.size]);

  useEffect(() => {
    const onKey = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (key === 'Escape') {
        setTool('select');
        setSelection(null);
        setMeasured(null);
      } else if (selection) {
        importEditing.edit((d) => removeFromDraft(d, selection));
        setSelection(null);
      }
    };
    window.addEventListener('plan-import-key', onKey);
    return () => window.removeEventListener('plan-import-key', onKey);
  }, [selection]);

  const onDraw = (from: Vec2, to: Vec2) => {
    if (tool === 'ruler') return setMeasured({ length: dist(from, to) });
    const added = addWall(draft, from, to);
    if (!added) return;
    importEditing.edit(() => added.draft);
    setSelection({ type: 'wall', id: added.id });
  };

  const tools = [['select', 'Select and move', MousePointer2], ['wall', 'Draw a wall', PencilLine], ['ruler', 'Mark a known length', Ruler]] as const;
  return (
    <DraftEditingContext.Provider value={importEditing}>
      <div data-testid="import-check" className="relative flex h-full flex-col md:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1">
          <PlanEditor
            key={draft.placement.scale}
            draft={draft}
            picture={picture}
            layers={layers}
            scanOpacity={opacity}
            units={units}
            selection={selection}
            onSelect={setSelection}
            onMeasure={setMeasured}
            nameOf={(outline) => (opacity > 0.2 && nameIsDrawn(names, outline) ? undefined : nameIn(names, outline))}
            draw={tool === 'select' ? null : tool}
            onDraw={onDraw}
            farthest={Math.max(60, sheet.size.width * draft.placement.scale * 1.5)}
          />
          <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start gap-2 *:pointer-events-auto">
            {sheets.length > 1 && (
              <select
                aria-label="Page"
                data-testid="import-sheet"
                value={current}
                onChange={(e) => useImport.setState({ current: Number(e.target.value) })}
                className="h-10 rounded-lg border border-line bg-panel px-2.5 text-sm font-medium shadow-sm"
              >
                {sheets.map((s, i) => (
                  <option key={s.id} value={i}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}
            <div className="flex rounded-lg border border-line bg-panel p-0.5 shadow-sm">
              {tools.map(([id, label, Icon]) => (
                <IconButton key={id} label={label} active={tool === id} data-testid={`import-tool-${id}`} onClick={() => setTool(id)} className="size-9">
                  <Icon size={17} />
                </IconButton>
              ))}
            </div>
            <div className="flex rounded-lg border border-line bg-panel p-0.5 shadow-sm">
              <IconButton label="Undo" data-testid="import-undo" disabled={!sheet.history.length} onClick={() => useImport.getState().undo()} className="size-9">
                <Undo2 size={17} />
              </IconButton>
              <IconButton label="Turn the page a quarter" data-testid="import-turn" onClick={() => void turnSheet()} className="size-9">
                <RotateCw size={16} />
              </IconButton>
            </div>
          </div>
          {(sheet.empty || error || tool !== 'select') && (
            <div className="pointer-events-none absolute bottom-3 left-3 right-16 flex flex-col items-start gap-2 text-sm">
              {error && <Notice>{error}</Notice>}
              {sheet.empty && !draft.walls.length && !error && (
                <Notice testid="import-empty">
                  No floor plan was recognised here. Use a sharper or larger picture with dark walls on light paper, turn the page if it lies on its side, or draw the walls over the picture.
                </Notice>
              )}
              {tool !== 'select' && <p className="rounded-lg bg-neutral-900/85 px-3 py-2 text-white">{tool === 'wall' ? 'Drag to draw a wall. It snaps to the others.' : 'Drag along something whose length you know.'}</p>}
            </div>
          )}
        </div>
        <CheckPanel sheet={sheet} units={units} selection={selection} onSelect={setSelection} opacity={opacity} onOpacity={setOpacity} onRuler={() => setTool('ruler')} />
        {measured && (
          <MeasureDialog
            dimension={measured}
            units={units}
            subject="drawing"
            onApply={(k) => {
              setScale(k);
              setTool('select');
            }}
            onClose={() => setMeasured(null)}
          />
        )}
      </div>
    </DraftEditingContext.Provider>
  );
}

function Notice({ children, testid }: { children: string; testid?: string }) {
  return (
    <p role="alert" data-testid={testid} className="flex max-w-lg gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      <TriangleAlert size={16} className="mt-0.5 shrink-0" /> {children}
    </p>
  );
}

