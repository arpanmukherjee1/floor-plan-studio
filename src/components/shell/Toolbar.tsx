// Drawing tools of the plan editor.
import { DoorOpen, Grid2x2, Hand, Magnet, MapPin, MousePointer2, Spline, SquareDashed, type LucideIcon } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore, type Tool } from '../../state/selectionStore';
import { IconButton } from '../ui';

const TOOLS: { tool: Tool; label: string; icon: LucideIcon; shortcut?: string }[] = [
  { tool: 'select', label: 'Select', icon: MousePointer2, shortcut: 'V' },
  { tool: 'pan', label: 'Pan', icon: Hand, shortcut: 'H' },
  { tool: 'wall', label: 'Draw walls', icon: Spline, shortcut: 'W' },
  { tool: 'room', label: 'Draw a room', icon: SquareDashed },
  { tool: 'door', label: 'Place a door', icon: DoorOpen, shortcut: 'D' },
  { tool: 'window', label: 'Place a window', icon: Grid2x2, shortcut: 'N' },
  { tool: 'note', label: 'Pin a note', icon: MapPin, shortcut: 'P' },
];

export function Toolbar() {
  const tool = useSelectionStore((s) => s.tool);
  const setTool = useSelectionStore((s) => s.setTool);
  const snap = useProjectStore((s) => s.settings.snap);
  const setSnap = useProjectStore((s) => s.setSnap);
  const snapOn = snap.grid || snap.endpoint || snap.angle;

  return (
    <div data-testid="toolbar" className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-2">
      {TOOLS.map(({ tool: t, label, icon: Icon, shortcut }, i) => (
        <div key={t} className="contents">
          {i === 2 && <span className="my-1 h-px w-6 bg-line" />}
          <IconButton
            data-testid={`tool-${t}`}
            label={shortcut ? `${label} (${shortcut})` : label}
            active={tool === t}
            onClick={() => setTool(t)}
            className="size-9"
          >
            <Icon size={17} strokeWidth={1.75} />
          </IconButton>
        </div>
      ))}
      <span className="my-1 h-px w-6 bg-line" />
      <IconButton
        data-testid="snap-toggle"
        label={snapOn ? 'Snapping is on' : 'Snapping is off'}
        active={snapOn}
        onClick={() => setSnap({ grid: !snapOn, endpoint: !snapOn, angle: !snapOn })}
        className="size-9"
      >
        <Magnet size={17} strokeWidth={1.75} />
      </IconButton>
    </div>
  );
}
