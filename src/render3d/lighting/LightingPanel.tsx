/** View panel of the 3D scene: time of day, sky, brightness, field of view, saved viewpoints, photo mode. */
import { useState } from 'react';
import { Bookmark, Camera, Plus, SunMedium, Trash2, X } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { SkyPreset } from '../../types/model';
import { FOV_RANGE, goToViewpoint, NO_VIEWS, removeViewpoint, renameViewpoint, saveViewpoint, useCameraStore } from '../cameras/cameraStore';
import { ExposureSlider } from './ExposureSlider';
import { useLightingStore } from './lightingStore';
import { Choice, Panel, Row, Slider } from './panelParts';

/** Choosing a sky also picks an hour that suits it. */
const SKIES: Record<SkyPreset, { label: string; hour: number }> = {
  day: { label: 'Clear', hour: 15 },
  garden: { label: 'Garden', hour: 11 },
  sunset: { label: 'Sunset', hour: 18 },
  night: { label: 'Night', hour: 22 },
};

const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

export function LightingPanel() {
  const { panelOpen, setPanelOpen } = useLightingStore();
  const { quality, render } = useViewStore((s) => s.threeD);
  if (render === 'photo') return null; // PhotoPanel takes the corner
  if (panelOpen) return <OpenPanel onClose={() => setPanelOpen(false)} />;
  const button = 'flex items-center gap-1.5 px-2.5 py-1.5 text-sm hover:bg-neutral-200 dark:hover:bg-neutral-700';
  return (
    <div
      data-ui-overlay
      className="absolute bottom-3 right-3 z-10 flex max-md:bottom-16 overflow-hidden rounded-md border border-neutral-300 bg-white/90 text-neutral-800 shadow-sm backdrop-blur dark:border-neutral-600 dark:bg-neutral-800/90 dark:text-neutral-100"
    >
      <button data-testid="lighting-open" onClick={() => setPanelOpen(true)} className={button}>
        <SunMedium size={15} /> Light & views
      </button>
      {quality === 'realistic' && (
        <button data-testid="photo-open" onClick={() => useViewStore.getState().setRender('photo')} className={`${button} border-l border-neutral-300 dark:border-neutral-600`}>
          <Camera size={15} /> Photo
        </button>
      )}
    </div>
  );
}

function OpenPanel({ onClose }: { onClose: () => void }) {
  const site = useProjectStore((s) => s.doc.site);
  const { updateSite, beginHistoryGroup, endHistoryGroup } = useProjectStore.getState();
  const { fov, setFov } = useCameraStore();
  return (
    <Panel
      testid="lighting-panel"
      title={
        <>
          <SunMedium size={15} /> Light & views
        </>
      }
      action={
        <button data-testid="lighting-close" aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-neutral-200 dark:hover:bg-neutral-700">
          <X size={15} />
        </button>
      }
    >
      <Row label="Sky">
        <Choice<SkyPreset>
          testid="sky"
          value={site.sky}
          options={(Object.keys(SKIES) as SkyPreset[]).map((k) => [k, SKIES[k].label])}
          onChange={(sky) => updateSite({ sky, timeOfDay: SKIES[sky].hour })}
        />
      </Row>
      <Slider
        label="Time of day"
        testid="time-of-day"
        value={site.timeOfDay}
        shown={clock(site.timeOfDay)}
        min={0}
        max={23.75}
        step={0.25}
        onStart={beginHistoryGroup}
        onEnd={endHistoryGroup}
        onChange={(timeOfDay) => updateSite({ timeOfDay })}
      />
      <Slider
        label="North"
        testid="north"
        value={site.northDeg}
        shown={`${Math.round(site.northDeg)}°`}
        min={0}
        max={359}
        step={1}
        onStart={beginHistoryGroup}
        onEnd={endHistoryGroup}
        onChange={(northDeg) => updateSite({ northDeg })}
      />
      <ExposureSlider />
      <Slider label="Field of view" testid="fov" value={fov} shown={`${fov}°`} {...FOV_RANGE} step={1} onChange={setFov} />
      <Viewpoints />
    </Panel>
  );
}

function Viewpoints() {
  const projectId = useProjectStore((s) => s.meta.id);
  const views = useCameraStore((s) => s.views[projectId] ?? NO_VIEWS);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
        <span>Saved views</span>
        <button data-testid="view-save" onClick={saveViewpoint} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-sky-600 hover:bg-neutral-200 dark:text-sky-400 dark:hover:bg-neutral-700">
          <Plus size={13} /> Save this view
        </button>
      </div>
      {views.map((v) => (
        <div key={v.id} className="group flex items-center gap-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700/60">
          {editing === v.id ? (
            <input
              autoFocus
              aria-label="View name"
              defaultValue={v.name}
              onBlur={(e) => {
                renameViewpoint(v.id, e.target.value.trim() || v.name);
                setEditing(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="min-w-0 flex-1 rounded border border-sky-500 bg-transparent px-1.5 py-0.5"
            />
          ) : (
            <button data-testid="view-go" title="Double-click to rename" onClick={() => goToViewpoint(v)} onDoubleClick={() => setEditing(v.id)} className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left">
              <Bookmark size={13} className="shrink-0" /> <span className="truncate">{v.name}</span>
            </button>
          )}
          <button aria-label={`Delete ${v.name}`} data-testid="view-delete" onClick={() => removeViewpoint(v.id)} className="rounded p-1 text-neutral-500 hover:text-red-500">
            <Trash2 size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
