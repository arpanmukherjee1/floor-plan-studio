import { useState } from 'react';
import { ClipboardCheck, Footprints, Hammer, Trash2 } from 'lucide-react';
import { formatArea } from '../../geometry/units';
import { useProjectStore } from '../../state/projectStore';
import { reviewSavedWalk } from '../saved/buildWalk';
import { resumeReview } from '../saved/reviewMemory';
import { clearUnfinished, useUnfinished } from '../saved/unfinished';
import { useScanStore } from '../scanStore';
import { PlainButton, PrimaryButton } from './buttons';

/** Offers the scan that was interrupted: check its plan, walk on, or throw it away. */
export function UnfinishedCard({ phoneProblem }: { phoneProblem: string | null | undefined }) {
  const info = useUnfinished((s) => s.info);
  const inMemory = useScanStore((s) => !!s.review);
  const units = useProjectStore((s) => s.settings.units);
  const [sure, setSure] = useState(false);
  if (!info || (!info.walk && !info.review)) return null;
  const { goTo, closeReview } = useScanStore.getState();
  const { walk, review } = info;
  const canWalk = walk && (walk.source === 'demo' || phoneProblem === null);

  const check = () => (inMemory ? goTo({ name: 'review' }) : void resumeReview({ evenIfClosed: true }));
  const discard = () => {
    if (!sure) return setSure(true);
    setSure(false);
    closeReview();
    void clearUnfinished();
  };

  return (
    <section data-testid="scan-unfinished" className="mt-6 rounded-xl border border-sky-300 bg-sky-50 p-5 dark:border-sky-800 dark:bg-sky-950/40">
      <h2 className="font-semibold">Pick up where you left off</h2>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
        {walk?.source === 'demo' ? 'Demo scan' : 'Your scan'}
        {walk && `, ${formatArea(walk.area, units)} of floor so far`}. Last saved {when(info.savedAt)}, on this device only.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {review ? (
          <PrimaryButton testid="unfinished-review" onClick={check}>
            <ClipboardCheck size={17} /> Check the plan
          </PrimaryButton>
        ) : (
          <PrimaryButton testid="unfinished-build" onClick={() => void reviewSavedWalk()}>
            <Hammer size={17} /> Make a plan from it
          </PrimaryButton>
        )}
        {canWalk && (
          <PlainButton testid="unfinished-walk" onClick={() => goTo({ name: 'capture', mode: walk.mode, source: walk.source, resume: true })}>
            <Footprints size={16} /> Keep walking
          </PlainButton>
        )}
        <PlainButton testid="unfinished-discard" onClick={discard} onBlur={() => setSure(false)} className={sure ? 'text-red-700 dark:text-red-300' : ''}>
          <Trash2 size={16} /> {sure ? 'Delete it for good' : 'Discard'}
        </PlainButton>
      </div>
      {canWalk && (
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">
          To keep walking, stand in the part you already scanned. The scan goes on once the phone recognises it
          {review ? ', and the plan is worked out again without your corrections' : ''}.
        </p>
      )}
    </section>
  );
}

function when(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
