import { Footprints, Home, Layers, MapPin, Orbit, Sparkles, Zap } from 'lucide-react';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';

/** Floating controls for the 3D walkthrough: camera mode, quality, and floor stacking. */
export function Walkthrough3DControls() {
  const cameraMode = useViewStore((s) => s.threeD.cameraMode);
  const setCameraMode = useViewStore((s) => s.setCameraMode);
  const quality = useViewStore((s) => s.threeD.quality);
  const setQuality = useViewStore((s) => s.setQuality);
  const showAll = useViewStore((s) => s.threeD.showAllFloors);
  const toggleShowAll = useViewStore((s) => s.toggleShowAllFloors);
  const showRoof = useViewStore((s) => s.threeD.showRoof);
  const toggleRoof = useViewStore((s) => s.toggleRoof);
  const tool = useSelectionStore((s) => s.tool);
  const setTool = useSelectionStore((s) => s.setTool);

  return (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-2">
      <Group>
        <Seg active={cameraMode === 'orbit'} testid="cam-orbit" onClick={() => setCameraMode('orbit')}>
          <Orbit size={15} /> Orbit
        </Seg>
        <Seg active={cameraMode === 'firstPerson'} testid="cam-fp" onClick={() => setCameraMode('firstPerson')}>
          <Footprints size={15} /> Walk
        </Seg>
      </Group>
      <Group>
        <Seg active={quality === 'realistic'} testid="quality-realistic" onClick={() => setQuality('realistic')}>
          <Sparkles size={15} /> Realistic
        </Seg>
        <Seg active={quality === 'flat'} testid="quality-flat" onClick={() => setQuality('flat')}>
          <Zap size={15} /> Fast
        </Seg>
      </Group>
      <Group>
        <Seg active={showAll} testid="show-all-toggle" onClick={toggleShowAll}>
          <Layers size={15} /> All floors
        </Seg>
        <Seg active={showRoof || cameraMode === 'firstPerson'} testid="roof-toggle" onClick={toggleRoof}>
          <Home size={15} /> Roof
        </Seg>
        <Seg active={tool === 'note'} testid="note3d-toggle" onClick={() => setTool(tool === 'note' ? 'select' : 'note')}>
          <MapPin size={15} /> Note
        </Seg>
      </Group>
      {cameraMode === 'firstPerson' && (
        <div className="pointer-events-none rounded bg-neutral-900/75 px-2 py-1 text-xs text-white">
          Click to look · WASD to move
        </div>
      )}
    </div>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return (
    <div className="pointer-events-auto flex overflow-hidden rounded-md border border-neutral-300 bg-white/90 shadow-sm backdrop-blur dark:border-neutral-600 dark:bg-neutral-800/90">
      {children}
    </div>
  );
}

function Seg({
  active,
  testid,
  onClick,
  children,
}: {
  active: boolean;
  testid: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      data-testid={testid}
      aria-pressed={active}
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2.5 py-1 text-sm ${
        active ? 'bg-sky-500 text-white' : 'hover:bg-neutral-200 dark:hover:bg-neutral-700'
      }`}
    >
      {children}
    </button>
  );
}
