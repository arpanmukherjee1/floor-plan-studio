import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Box, Info, Map as MapIcon, TriangleAlert, Undo2 } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useScanStore, type ScanReview } from '../scanStore';
import { PlainButton } from '../ui/buttons';
import { cutHeight, loadScanObject } from '../view/scanObject';
import { ScanView3D } from '../view/ScanView3D';
import { renderTopView, type TopView } from '../view/topView';
import type { Dimension } from './draftOps';
import { MeasureDialog } from './MeasureDialog';
import { PlanEditor, type Layers, type Selection } from './PlanEditor';
import { ReviewPanel } from './ReviewPanel';

/** Check what was detected, correct it, then create the plan. */
export function ReviewScreen() {
  const review = useScanStore((s) => s.review);
  return review ? <Review review={review} /> : null;
}

function Review({ review }: { review: ScanReview }) {
  const { scan, file, draft, notes } = review;
  const units = useProjectStore((s) => s.settings.units);
  const canUndo = useScanStore((s) => s.history.length > 0);
  const { goTo, undo } = useScanStore.getState();
  const [view, setView] = useState<'plan' | '3d'>('plan');
  const [selection, setSelection] = useState<Selection>(null);
  const [measuring, setMeasuring] = useState<Dimension | null>(null);
  const [layers, setLayers] = useState<Layers>({ scan: true, walls: true, openings: true, items: true, path: false });
  const [opacity, setOpacity] = useState(1);
  const top = useTopView(file, draft.placement.rotation);
  const picture = useMemo(() => top && { ...top, href: top.image.toDataURL('image/webp', 0.9) }, [top]);
  const messages = [...notes, ...draft.warnings];

  return (
    <div data-testid="scan-review" className="flex h-full flex-col md:flex-row">
      <div className="relative min-h-0 min-w-0 flex-1">
        {view === 'plan' ? (
          <PlanEditor {...{ draft, picture, layers, units, selection }} path={scan.path} scanOpacity={opacity} onSelect={setSelection} onMeasure={setMeasuring} />
        ) : (
          <ScanView3D file={file} markers={scan.markers} />
        )}

        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start gap-2 *:pointer-events-auto">
          <PlainButton onClick={() => goTo({ name: 'home' })} aria-label="Back" testid="review-back" className="px-3">
            <ArrowLeft size={17} />
          </PlainButton>
          <div className="flex overflow-hidden rounded-lg border border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-800">
            {([['plan', 'Plan', MapIcon], ['3d', '3D scan', Box]] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                data-testid={`review-view-${id}`}
                onClick={() => setView(id)}
                className={`flex min-h-10 items-center gap-1.5 px-3 text-sm font-medium ${view === id ? 'bg-sky-600 text-white' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700'}`}
              >
                <Icon size={16} /> {label}
              </button>
            ))}
          </div>
          <PlainButton onClick={undo} disabled={!canUndo} aria-label="Undo" testid="review-undo" className="px-3">
            <Undo2 size={17} />
          </PlainButton>
        </div>

        {messages.length > 0 && view === 'plan' && (
          <ul className="absolute bottom-3 left-3 max-w-sm space-y-1.5 text-sm">
            {messages.map((m) => (
              <li key={m} className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
                {draft.warnings.includes(m) ? <TriangleAlert size={16} className="mt-0.5 shrink-0" /> : <Info size={16} className="mt-0.5 shrink-0" />} {m}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ReviewPanel
        review={review}
        units={units}
        selection={selection}
        onSelect={setSelection}
        layers={layers}
        onLayers={setLayers}
        opacity={opacity}
        onOpacity={setOpacity}
      />
      {measuring && <MeasureDialog dimension={measuring} units={units} onClose={() => setMeasuring(null)} />}
    </div>
  );
}

function useTopView(file: Blob, rotation: number): TopView | null {
  const [top, setTop] = useState<TopView | null>(null);
  useEffect(() => {
    let live = true;
    void loadScanObject(file).then((o) => live && setTop(renderTopView(o, rotation, cutHeight(o))));
    return () => {
      live = false;
    };
  }, [file, rotation]);
  return top;
}
