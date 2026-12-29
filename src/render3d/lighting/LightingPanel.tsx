/** View panel of the 3D scene: time of day, sky, brightness, field of view, saved viewpoints, photo mode. */
import { useEffect, useState } from 'react';
import { Bookmark, Camera, Plus, SunMedium, Trash2, X } from 'lucide-react';
import { Button, IconButton } from '../../components/ui';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { SkyPreset } from '../../types/model';
import { adoptOldViews, FOV_RANGE, goToViewpoint, removeViewpoint, renameViewpoint, saveViewpoint, useCameraStore } from '../cameras/cameraStore';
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
  return (
    <div data-ui-overlay className="absolute bottom-3 right-3 z-10 flex gap-0.5 rounded-lg border border-line bg-panel p-0.5 shadow-md max-md:bottom-16">
      <Button variant="ghost" data-testid="lighting-open" onClick={() => setPanelOpen(true)} className="h-7 px-2.5">
        <SunMedium size={15} /> Light & views
      </Button>
      {quality === 'realistic' && (
        <Button variant="ghost" data-testid="photo-open" onClick={() => useViewStore.getState().setRender('photo')} className="h-7 px-2.5">
          <Camera size={15} /> Photo
        </Button>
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
        <IconButton label="Close" data-testid="lighting-close" onClick={onClose} className="!size-7">
          <X size={15} />
        </IconButton>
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
  const views = useProjectStore((s) => s.doc.viewpoints);
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(adoptOldViews, []);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>Saved views</span>
        <Button variant="ghost" data-testid="view-save" onClick={saveViewpoint} className="h-7 px-2 text-xs text-accent-ink">
          <Plus size={13} /> Save this view
        </Button>
      </div>
      {!views.length && <p className="text-xs text-muted">Kept with the project, for walkthroughs and photos from the same spot.</p>}
      {views.map((v) => (
        <div key={v.id} className="group flex items-center gap-1 rounded-md hover:bg-hover">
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
              className="min-w-0 flex-1 h-7 rounded-md border border-accent bg-panel px-1.5 outline-none"
            />
          ) : (
            <button data-testid="view-go" title="Double-click to rename" onClick={() => goToViewpoint(v)} onDoubleClick={() => setEditing(v.id)} className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left">
              <Bookmark size={13} className="shrink-0" /> <span className="truncate">{v.name}</span>
            </button>
          )}
          <IconButton label={`Delete ${v.name}`} data-testid="view-delete" onClick={() => removeViewpoint(v.id)} className="!size-7">
            <Trash2 size={13} />
          </IconButton>
        </div>
      ))}
    </div>
  );
}
