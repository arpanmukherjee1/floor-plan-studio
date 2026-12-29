import type { ComponentType } from 'react';
import { DoorOpen, Hand, Magnet, MapPin, MousePointer2, RectangleHorizontal, Spline, Square } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore, type Tool } from '../../state/selectionStore';

interface ToolDef {
  tool: Tool;
  label: string;
  icon: ComponentType<{ size?: number }>;
  shortcut?: string;
}

const TOOLS: ToolDef[] = [
  { tool: 'select', label: 'Select', icon: MousePointer2, shortcut: 'V' },
  { tool: 'wall', label: 'Draw walls', icon: Spline, shortcut: 'W' },
  { tool: 'room', label: 'Draw room', icon: Square },
  { tool: 'door', label: 'Place door', icon: DoorOpen, shortcut: 'D' },
  { tool: 'window', label: 'Place window', icon: RectangleHorizontal, shortcut: 'N' },
  { tool: 'note', label: 'Add note', icon: MapPin },
  { tool: 'pan', label: 'Pan', icon: Hand, shortcut: 'H' },
];

export function Toolbar() {
  const tool = useSelectionStore((s) => s.tool);
  const setTool = useSelectionStore((s) => s.setTool);
  const snap = useProjectStore((s) => s.settings.snap);
  const setSnap = useProjectStore((s) => s.setSnap);
  const snapOn = snap.grid || snap.endpoint || snap.angle;

  return (
    <div
      data-testid="toolbar"
      className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-neutral-200 bg-neutral-50 py-2 dark:border-neutral-700 dark:bg-neutral-900"
    >
      {TOOLS.map(({ tool: t, label, icon: Icon, shortcut }) => (
        <button
          key={t}
          data-testid={`tool-${t}`}
          aria-pressed={tool === t}
          title={`${label}${shortcut ? ` (${shortcut})` : ''}`}
          onClick={() => setTool(t)}
          className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
            tool === t
              ? 'bg-sky-500 text-white'
              : 'text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800'
          }`}
        >
          <Icon size={18} />
        </button>
      ))}

      <div className="my-1 h-px w-7 bg-neutral-200 dark:bg-neutral-700" />

      <button
        data-testid="snap-toggle"
        aria-pressed={snapOn}
        title="Toggle snapping"
        onClick={() => setSnap({ grid: !snapOn, endpoint: !snapOn, angle: !snapOn })}
        className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
          snapOn
            ? 'bg-emerald-500 text-white'
            : 'text-neutral-600 hover:bg-neutral-200 dark:text-neutral-300 dark:hover:bg-neutral-800'
        }`}
      >
        <Magnet size={18} />
      </button>
    </div>
  );
}
