import type { ReactNode } from 'react';
import { Box, HelpCircle, Moon, PencilRuler, Plus, Redo2, Ruler, ScanLine, StickyNote, Sun, Undo2 } from 'lucide-react';
import { useProjectStore } from '../../state/projectStore';
import { useSettingsStore } from '../../state/settingsStore';
import { useViewStore } from '../../state/viewStore';
import { ExportMenu } from './ExportMenu';

export function TopBar() {
  const name = useProjectStore((s) => s.meta.name);
  const units = useProjectStore((s) => s.settings.units);
  const setUnits = useProjectStore((s) => s.setUnits);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const canUndo = useProjectStore((s) => s.past.length > 0);
  const canRedo = useProjectStore((s) => s.future.length > 0);
  const saveStatus = useProjectStore((s) => s.saveStatus);

  const mode = useViewStore((s) => s.mode);
  const setMode = useViewStore((s) => s.setMode);
  const notesOpen = useViewStore((s) => s.notesPanelOpen);
  const toggleNotes = useViewStore((s) => s.toggleNotesPanel);

  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const dark = theme !== 'light';

  return (
    <header
      data-testid="top-bar"
      className="flex h-12 shrink-0 items-center gap-3 border-b border-neutral-200 px-3 dark:border-neutral-700"
    >
      <span className="font-semibold">Floor Plan Studio</span>
      <span data-testid="project-name" className="hidden truncate text-sm text-neutral-500 sm:inline">
        {name}
      </span>

      {/* mode toggle */}
      <div className="ml-2 flex overflow-hidden rounded-md border border-neutral-300 dark:border-neutral-600">
        <ModeBtn active={mode === 'design'} testid="mode-design" onClick={() => setMode('design')}>
          <PencilRuler size={15} /> Design
        </ModeBtn>
        <ModeBtn active={mode === 'walkthrough'} testid="mode-walkthrough" onClick={() => setMode('walkthrough')}>
          <Box size={15} /> Walkthrough
        </ModeBtn>
        <ModeBtn active={mode === 'scan'} testid="mode-scan" onClick={() => setMode('scan')}>
          <ScanLine size={15} /> Scan
        </ModeBtn>
      </div>

      <FloorSwitcher />

      <div className="ml-auto flex items-center gap-1">
        <IconBtn label="Undo" testid="undo-btn" disabled={!canUndo} onClick={undo}>
          <Undo2 size={18} />
        </IconBtn>
        <IconBtn label="Redo" testid="redo-btn" disabled={!canRedo} onClick={redo}>
          <Redo2 size={18} />
        </IconBtn>
        <button
          data-testid="units-toggle"
          onClick={() => setUnits(units === 'metric' ? 'imperial' : 'metric')}
          className="flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-neutral-200 dark:hover:bg-neutral-800"
          title="Toggle units"
        >
          <Ruler size={16} />
          <span data-testid="units-label">{units === 'metric' ? 'm' : 'ft'}</span>
        </button>
        <span data-testid="save-status" className="w-14 text-right text-xs text-neutral-400">
          {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'saved' ? 'Saved' : saveStatus === 'error' ? 'Error' : ''}
        </span>
        <button
          data-testid="notes-toggle"
          aria-pressed={notesOpen}
          title="Project notes"
          onClick={toggleNotes}
          className={`rounded p-1.5 ${notesOpen ? 'bg-sky-500 text-white' : 'hover:bg-neutral-200 dark:hover:bg-neutral-800'}`}
        >
          <StickyNote size={18} />
        </button>
        <ExportMenu />
        <IconBtn label="Keyboard shortcuts" testid="help-btn" onClick={() => useViewStore.getState().toggleHelp()}>
          <HelpCircle size={18} />
        </IconBtn>
        <IconBtn label="Toggle theme" testid="theme-toggle" onClick={() => setTheme(dark ? 'light' : 'dark')}>
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </IconBtn>
      </div>
    </header>
  );
}

function FloorSwitcher() {
  const floors = useProjectStore((s) => s.doc.building.floors);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const setActiveFloor = useViewStore((s) => s.setActiveFloor);
  const addFloor = useProjectStore((s) => s.addFloor);

  return (
    <div className="flex items-center gap-1">
      <select
        data-testid="floor-select"
        value={activeFloorId ?? ''}
        onChange={(e) => setActiveFloor(e.target.value)}
        className="rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm dark:border-neutral-600"
      >
        {floors.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <IconBtn
        label="Add floor"
        testid="add-floor-btn"
        onClick={() => {
          const id = addFloor();
          setActiveFloor(id);
        }}
      >
        <Plus size={16} />
      </IconBtn>
    </div>
  );
}

function ModeBtn({
  active,
  testid,
  onClick,
  children,
}: {
  active: boolean;
  testid: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      data-testid={testid}
      aria-pressed={active}
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2.5 py-1 text-sm ${
        active ? 'bg-sky-500 text-white' : 'hover:bg-neutral-200 dark:hover:bg-neutral-800'
      }`}
    >
      {children}
    </button>
  );
}

function IconBtn({
  children,
  label,
  testid,
  onClick,
  disabled,
}: {
  children: ReactNode;
  label: string;
  testid?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      data-testid={testid}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="rounded p-1.5 hover:bg-neutral-200 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-neutral-800"
    >
      {children}
    </button>
  );
}
