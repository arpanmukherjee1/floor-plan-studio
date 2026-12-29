// Keyboard shortcut reference.
import { X } from 'lucide-react';
import { useViewStore } from '../state/viewStore';

const GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Tools',
    rows: [
      ['V', 'Select'],
      ['W', 'Draw walls'],
      ['D', 'Door'],
      ['N', 'Window'],
      ['P', 'Pin a note'],
      ['H', 'Pan'],
    ],
  },
  {
    title: 'Edit',
    rows: [
      ['Ctrl/⌘ Z', 'Undo'],
      ['Ctrl/⌘ Shift Z', 'Redo'],
      ['Ctrl/⌘ C / V', 'Copy / paste items'],
      ['Ctrl/⌘ D', 'Duplicate'],
      ['R / Shift R', 'Rotate item ±15°'],
      ['Delete', 'Delete selection'],
      ['Esc', 'Cancel / deselect'],
    ],
  },
  {
    title: 'Drawing',
    rows: [
      ['Click', 'Place wall / room point'],
      ['Double-click', 'Finish wall / room'],
      ['Shift (while drawing)', 'Lock to 90°'],
      ['Scroll', 'Zoom'],
      ['Middle button / H', 'Move the plan'],
    ],
  },
  {
    title: 'Editing on the plan',
    rows: [
      ['Drag furniture', 'Move it (Alt: no snapping)'],
      ['Drag a wall', 'Push it sideways'],
      ['Drag a door or window', 'Slide it along the wall'],
      ['Drag a frame', 'Select several (Shift: add)'],
      ['Shift while placing', 'Place several'],
    ],
  },
  {
    title: 'Editing in 3D',
    rows: [
      ['Click', 'Select furniture, a wall side or a floor'],
      ['Drag selected item', 'Move it (Alt: no snapping)'],
      ['D / N', 'Add a door / window'],
      ['Drag the ring', 'Turn it (Shift: 1° steps)'],
      ['Arrow keys', 'Nudge 5 cm (Shift: 1 cm)'],
    ],
  },
  {
    title: 'Walking in 3D',
    rows: [
      ['Click', 'Look around'],
      ['W A S D', 'Walk'],
      ['Esc', 'Release the pointer'],
    ],
  },
];

export function HelpOverlay() {
  const open = useViewStore((s) => s.helpOpen);
  const setHelp = useViewStore((s) => s.setHelp);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => setHelp(false)}
    >
      <div
        data-testid="help-overlay"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-panel p-6 shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Keyboard shortcuts</h2>
          <button data-testid="help-close" aria-label="Close" onClick={() => setHelp(false)} className="rounded p-1 hover:bg-hover">
            <X size={18} />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <h3 className="mb-2 font-semibold">{g.title}</h3>
              <ul className="flex flex-col gap-1.5">
                {g.rows.map(([key, desc]) => (
                  <li key={key} className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-muted">{desc}</span>
                    <kbd className="whitespace-nowrap rounded border border-line bg-field px-1.5 py-0.5 text-xs">
                      {key}
                    </kbd>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
