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
      ['Scroll', 'Zoom · drag with Pan tool'],
    ],
  },
  {
    title: '3D walkthrough',
    rows: [
      ['Click', 'Lock pointer (look around)'],
      ['W A S D', 'Move'],
      ['Esc', 'Release pointer'],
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
        className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl dark:bg-neutral-800"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Keyboard shortcuts</h2>
          <button data-testid="help-close" onClick={() => setHelp(false)} className="rounded p-1 hover:bg-neutral-200 dark:hover:bg-neutral-700">
            <X size={18} />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">{g.title}</h3>
              <ul className="flex flex-col gap-1.5">
                {g.rows.map(([key, desc]) => (
                  <li key={key} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-neutral-600 dark:text-neutral-300">{desc}</span>
                    <kbd className="rounded border border-neutral-300 bg-neutral-100 px-1.5 py-0.5 font-mono text-xs dark:border-neutral-600 dark:bg-neutral-700">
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
