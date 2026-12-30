// Floating controls over the 3D view: camera, rendering, what is shown, and the bar for the selected item.
import { Aperture, Clapperboard, DoorOpen, Footprints, Grid2x2, Home, Layers, MapPin, Orbit, PanelTopOpen, PencilLine, Sparkles, Zap } from 'lucide-react';
import { isRunning, useFilmStore } from '../../animation/films/filmStore';
import { useEditStore } from '../../render3d/edit/editStore';
import { ServicesToggle } from '../../services/ServicesToggle';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { IconButton, Segmented } from '../ui';
import { SelectionBar } from './SelectionBar';

const FLOATING = 'pointer-events-auto rounded-lg border border-line bg-panel shadow-md';

export function Walkthrough3DControls() {
  const { cameraMode, quality, showAllFloors, showRoof, editing, render } = useViewStore((s) => s.threeD);
  const { setCameraMode, setQuality, toggleShowAllFloors, toggleRoof, setEditing3D, setRender } = useViewStore.getState();
  const tool = useSelectionStore((s) => s.tool);
  const setTool = useSelectionStore((s) => s.setTool);
  const { cutaway, toggleCutaway } = useEditStore();
  const walking = cameraMode === 'firstPerson';
  const photo = render === 'photo';
  const films = useFilmStore((s) => s.open);
  const filming = useFilmStore((s) => isRunning(s.status));
  if (filming) return <LoadingVeil />;

  return (
    <>
      <LoadingVeil />
      <div data-ui-overlay className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start gap-2">
        <Segmented
          className={`${FLOATING} !bg-panel`}
          value={cameraMode}
          onChange={setCameraMode}
          compact
          options={[
            { value: 'orbit', label: 'Orbit', icon: <Orbit size={14} />, testid: 'cam-orbit', title: 'Look from outside and edit' },
            { value: 'firstPerson', label: 'Walk', icon: <Footprints size={14} />, testid: 'cam-fp', title: 'Walk through at eye level' },
          ]}
        />
        <Segmented
          className={`${FLOATING} !bg-panel`}
          value={photo ? 'photo' : quality}
          onChange={(v) => {
            setRender(v === 'photo' ? 'photo' : 'live');
            if (v !== 'photo') setQuality(v);
          }}
          compact
          options={[
            { value: 'flat', label: 'Fast', icon: <Zap size={14} />, testid: 'quality-flat', title: 'Plain colours, for slow machines' },
            { value: 'realistic', label: 'Realistic', icon: <Sparkles size={14} />, testid: 'quality-realistic', title: 'Real materials and light' },
            { value: 'photo', label: 'Photo', icon: <Aperture size={14} />, testid: 'render-photo', title: 'Path-traced picture of this view' },
          ]}
        />
        {!walking && !photo && editing && (
          <div className={`${FLOATING} flex p-0.5`}>
            <IconButton label="Add a door (D)" active={tool === 'door'} data-testid="door3d" onClick={() => setTool(tool === 'door' ? 'select' : 'door')} className="!size-7">
              <DoorOpen size={15} />
            </IconButton>
            <IconButton label="Add a window (N)" active={tool === 'window'} data-testid="window3d" onClick={() => setTool(tool === 'window' ? 'select' : 'window')} className="!size-7">
              <Grid2x2 size={15} />
            </IconButton>
          </div>
        )}
        <div className={`${FLOATING} flex p-0.5`}>
          {!walking && (
            <IconButton label="Edit in 3D" active={editing} data-testid="edit3d-toggle" onClick={() => setEditing3D(!editing)} className="!size-7">
              <PencilLine size={15} />
            </IconButton>
          )}
          <IconButton label="Show all floors" active={showAllFloors} data-testid="show-all-toggle" onClick={toggleShowAllFloors} className="!size-7">
            <Layers size={15} />
          </IconButton>
          {!walking && (
            <IconButton label="Show ceilings and roof" active={showRoof} data-testid="roof-toggle" onClick={toggleRoof} className="!size-7">
              <Home size={15} />
            </IconButton>
          )}
          {!walking && !showRoof && (
            <IconButton label="Hide walls that are in the way" active={cutaway} data-testid="cutaway-toggle" onClick={toggleCutaway} className="!size-7">
              <PanelTopOpen size={15} />
            </IconButton>
          )}
          {!photo && <ServicesToggle />}
          <IconButton label="Pin a note" active={tool === 'note'} data-testid="note3d-toggle" onClick={() => setTool(tool === 'note' ? 'select' : 'note')} className="!size-7">
            <MapPin size={15} />
          </IconButton>
          {!photo && (
            <IconButton label="Films" active={films} data-testid="films-toggle" onClick={() => useFilmStore.getState().set({ open: !films })} className="!size-7">
              <Clapperboard size={15} />
            </IconButton>
          )}
        </div>
      </div>
      <div data-ui-overlay className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
        {films ? null : walking ? <Hint>Click to look around, W A S D to walk, Esc to let go</Hint> : editing && !photo && <SelectionBar />}
      </div>
    </>
  );
}

/** Covers the first seconds of the 3D view, while textures load, then fades. */
function LoadingVeil() {
  const shown = useEditStore((s) => s.sceneShown);
  return (
    <div
      data-ui-overlay
      data-testid="loading-veil"
      aria-hidden={shown}
      className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-app text-muted transition-opacity duration-300 ${shown ? 'opacity-0' : 'opacity-100'}`}
    >
      Loading materials…
    </div>
  );
}

export function Hint({ children }: { children: React.ReactNode }) {
  return <div className="rounded-full bg-neutral-900/75 max-md:hidden px-3.5 py-1.5 text-xs text-white shadow">{children}</div>;
}
