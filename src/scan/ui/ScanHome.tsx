import { useEffect, useRef, useState } from 'react';
import { FileUp, Footprints, History, Play, ScanLine, Smartphone, type LucideIcon } from 'lucide-react';
import { isAppleMobile, phoneScanProblem } from '../capture/phoneSession';
import { lastScan, openScanFile } from '../files/openScan';
import type { UpAxis } from '../files/orientScan';
import { useScanStore } from '../scanStore';
import type { CaptureMode } from '../types';
import { PlainButton, PrimaryButton } from './buttons';
import { UnfinishedCard } from './UnfinishedCard';

const FILE_TYPES = '.fpscan,.glb,.gltf,.obj,.ply,.txt';

/** First scan screen: scan with this phone, open a scan file, or watch the demo. */
export function ScanHome() {
  const goTo = useScanStore((s) => s.goTo);
  const error = useScanStore((s) => s.error);
  const [mode, setMode] = useState<CaptureMode>('room');
  const [problem, setProblem] = useState<string | null | undefined>(undefined); // undefined = still checking
  const [previous, setPrevious] = useState<Blob>();
  const [up, setUp] = useState<UpAxis | 'auto'>('auto');
  const [over, setOver] = useState(false);
  const [apple] = useState(() => isAppleMobile());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void phoneScanProblem().then(setProblem);
    void lastScan().then(setPrevious);
  }, []);

  const open = (file: File | undefined) => file && void openScanFile(file, up === 'auto' ? undefined : up);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-5 py-8 sm:py-12">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">Turn a real room into a plan</h1>
        <p className="mt-2 max-w-prose text-neutral-600 dark:text-neutral-400">
          Walk around with your phone instead of drawing. Walls, doors, windows and furniture come out as normal, editable parts of the plan.
        </p>
        {error && (
          <p role="alert" data-testid="scan-error" className="mt-5 max-w-prose rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
            {error}
          </p>
        )}

        <UnfinishedCard phoneProblem={problem} />

        <div className="mt-7 grid gap-4 md:grid-cols-2">
          {apple ? (
            <IPhoneSteps />
          ) : (
            <Card icon={Smartphone} title="Scan with this phone">
              <div role="radiogroup" aria-label="What to scan" className="grid grid-cols-2 gap-2">
                <ModeOption active={mode === 'room'} onClick={() => setMode('room')} testid="scan-mode-room" title="One room" text="Finest detail" />
                <ModeOption active={mode === 'walkthrough'} onClick={() => setMode('walkthrough')} testid="scan-mode-walkthrough" title="Walkthrough" text="Flat, shop or office" />
              </div>
              <PrimaryButton testid="scan-start" disabled={problem !== null} onClick={() => goTo({ name: 'capture', mode, source: 'phone' })} className="mt-3 w-full">
                <Footprints size={17} /> Start scanning
              </PrimaryButton>
              {problem && <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">{problem}</p>}
            </Card>
          )}

          <Card icon={FileUp} title="Open a scan file">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                open(e.dataTransfer.files[0]);
              }}
              className={`rounded-lg border border-dashed p-3 ${over ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40' : 'border-neutral-300 dark:border-neutral-600'}`}
            >
              <PlainButton testid="scan-open" onClick={() => input.current?.click()} className="w-full">
                Choose a file
              </PlainButton>
              <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
                A scan saved by this app, or a GLB, OBJ or PLY mesh from Polycam, an iPhone LiDAR app or Room LiDAR.
              </p>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
              Up direction in the file
              <select value={up} onChange={(e) => setUp(e.target.value as typeof up)} data-testid="scan-up-axis" className="rounded border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-600 dark:bg-neutral-800">
                <option value="auto">Find out</option>
                <option value="y">Y</option>
                <option value="z">Z</option>
              </select>
            </label>
            <input
              ref={input}
              type="file"
              accept={apple ? undefined : FILE_TYPES} // iOS greys out files whose type it does not know
              hidden
              data-testid="scan-file-input"
              onChange={(e) => {
                open(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </Card>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <PlainButton testid="scan-demo" onClick={() => goTo({ name: 'capture', mode: 'room', source: 'demo' })}>
            <Play size={16} /> Try with a demo scan
          </PlainButton>
          {previous && (
            <PlainButton testid="scan-last" onClick={() => open(new File([previous], 'Last scan.fpscan'))}>
              <History size={16} /> Open the last scan
            </PlainButton>
          )}
        </div>

        {!apple && (
          <div className="mt-6">
            <IPhoneSteps />
          </div>
        )}

        <p className="mt-8 max-w-prose text-sm text-neutral-500 dark:text-neutral-400">
          Scanning on a phone and designing on a computer? Tap Save scan on the phone, send yourself the file, and open it here on the computer. Scans and photos stay on your device until you send them.
        </p>
      </div>
    </div>
  );
}

/** Browsers on iPhone and iPad cannot measure depth, so another app does the scanning. */
function IPhoneSteps() {
  return (
    <Card icon={ScanLine} title="With an iPhone or iPad">
      <ol data-testid="iphone-steps" className="list-decimal space-y-1.5 pl-5 text-sm text-neutral-600 dark:text-neutral-300">
        <li>You need a model with LiDAR: iPhone Pro from the 12 Pro on, or iPad Pro from 2020 on.</li>
        <li>Scan the rooms with a LiDAR app such as Scaniverse, 3d Scanner App or Polycam. Include the floor and the tops of the walls.</li>
        <li>In that app, export the scan as GLB (OBJ and PLY work too) and save it to Files.</li>
        <li>Open this page, tap Choose a file and pick it. The plan is made from it in the same way.</li>
      </ol>
    </Card>
  );
}

function Card({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-700 dark:bg-neutral-800/60">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <Icon size={18} className="text-sky-600 dark:text-sky-400" /> {title}
      </h2>
      {children}
    </section>
  );
}

function ModeOption({ active, onClick, title, text, testid }: { active: boolean; onClick: () => void; title: string; text: string; testid: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      data-testid={testid}
      onClick={onClick}
      className={`rounded-lg border p-3 text-left text-sm ${active ? 'border-sky-500 ring-1 ring-sky-500' : 'border-neutral-300 dark:border-neutral-600'}`}
    >
      <span className="block font-medium">{title}</span>
      <span className="text-neutral-500 dark:text-neutral-400">{text}</span>
    </button>
  );
}
