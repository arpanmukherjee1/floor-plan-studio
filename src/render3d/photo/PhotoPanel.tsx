/** Controls and progress of photo mode. */
import { useState } from 'react';
import { Camera, Download, X } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { ExposureSlider } from '../lighting/ExposureSlider';
import { Choice, Panel, Row } from '../lighting/panelParts';
import { RESOLUTIONS, SAMPLE_STEPS, usePhotoStore, type Blur, type PhotoStage, type Resolution } from './photoStore';

const STAGES: Record<PhotoStage, string> = {
  starting: 'Starting…',
  building: 'Reading the scene…',
  compiling: 'Preparing the graphics card…',
  rendering: 'Rendering',
  cleaning: 'Removing grain…',
  done: 'Finished',
  unsupported: '',
  failed: '',
};
const SAMPLE_LABELS = ['Draft', 'Good', 'Fine', 'Best'];

export function PhotoPanel({ save }: { save: (() => Promise<Blob>) | null }) {
  const { resolution, samples, blur, denoise, stage, done, message, set } = usePhotoStore();
  const close = () => useViewStore.getState().setRender('live');
  const [saving, setSaving] = useState(false);

  if (stage === 'unsupported' || stage === 'failed')
    return (
      <div data-testid="photo-problem" className="pointer-events-auto absolute inset-0 m-auto flex h-fit w-80 flex-col gap-3 rounded-xl border border-line bg-panel p-4 shadow-xl">
        <p className="font-medium">{stage === 'unsupported' ? 'Photo mode needs WebGPU' : 'The photo could not be rendered'}</p>
        <p className="text-muted">
          {stage === 'unsupported'
            ? 'This browser or graphics card does not offer it yet. A current Chrome or Edge on a computer usually does. If photos worked here before, reload the page. The live view keeps working.'
            : message || 'Try a smaller size, or close other tabs that use the graphics card.'}
        </p>
        <button data-testid="photo-close" onClick={close} className="self-end rounded-md bg-accent px-3 py-1.5 text-white hover:bg-accent-strong">
          Back to live view
        </button>
      </div>
    );

  const download = async () => {
    if (!save) return;
    setSaving(true);
    try {
      const [blob, { saveAs }] = await Promise.all([save(), import('file-saver')]);
      const name = useProjectStore.getState().meta.name.replace(/[^\w\- ]+/g, '').trim() || 'photo';
      saveAs(blob, `${name} ${new Date().toLocaleString('sv').slice(0, 16).replace(/[: ]/g, '-')}.png`);
    } catch (e) {
      set({ stage: 'failed', message: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  const share = stage === 'done' || stage === 'cleaning' ? 1 : Math.min(1, done / samples);
  return (
    <Panel
      testid="photo-panel"
      title={
        <>
          <Camera size={15} /> Photo
        </>
      }
      action={
        <button data-testid="photo-close" aria-label="Close photo mode" onClick={close} className="rounded p-1 hover:bg-hover">
          <X size={15} />
        </button>
      }
    >
      <div>
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span data-testid="photo-stage">{STAGES[stage]}</span>
          <span className="tabular-nums">{stage === 'rendering' ? `${Math.floor(done)} / ${samples}` : ''}</span>
        </div>
        <div className="h-1 overflow-hidden rounded bg-field">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${share * 100}%` }} />
        </div>
      </div>
      <Row label="Size">
        <Choice<Resolution>
          testid="photo-size"
          value={resolution}
          options={(Object.keys(RESOLUTIONS) as Resolution[]).map((k) => [k, RESOLUTIONS[k].label])}
          onChange={(v) => set({ resolution: v })}
        />
      </Row>
      <Row label="Quality">
        <Choice<number>
          testid="photo-samples"
          value={samples}
          options={SAMPLE_STEPS.map((s, i) => [s, SAMPLE_LABELS[i]])}
          onChange={(v) => set({ samples: v })}
        />
      </Row>
      <Row label="Blur">
        <Choice<Blur>
          testid="photo-blur"
          value={blur}
          options={[
            ['off', 'Off'],
            ['soft', 'Soft'],
            ['strong', 'Strong'],
          ]}
          onChange={(v) => set({ blur: v })}
        />
      </Row>
      <ExposureSlider />
      <label className="flex items-center justify-between text-xs">
        Remove grain
        <input data-testid="photo-denoise" type="checkbox" checked={denoise} onChange={(e) => set({ denoise: e.target.checked })} className="accent-accent" />
      </label>
      <button
        data-testid="photo-save"
        onClick={() => void download()}
        disabled={!save || saving || done < 1}
        className="flex items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-white hover:bg-accent-strong disabled:opacity-50"
      >
        <Download size={15} /> Save PNG
      </button>
    </Panel>
  );
}
