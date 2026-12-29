// Header: project, mode switch, floor, and project-wide actions. Secondary actions fold into a menu on phones.
import { Box, HelpCircle, Moon, MoreHorizontal, PencilRuler, Plus, Redo2, Ruler, ScanLine, Shapes, StickyNote, Sun, Undo2 } from 'lucide-react';
import { useIsDark } from '../../render2d/colors';
import { useProjectStore } from '../../state/projectStore';
import { useSettingsStore } from '../../state/settingsStore';
import { useViewStore } from '../../state/viewStore';
import type { EditorMode } from '../../types/model';
import { IconButton, Menu, Segmented, type SegmentOption } from '../ui';
import { ExportMenu } from './ExportMenu';

const MODES: SegmentOption<EditorMode>[] = [
  { value: 'design', label: 'Plan', icon: <PencilRuler size={14} />, testid: 'mode-design', title: 'Draw and furnish the floor plan' },
  { value: 'walkthrough', label: '3D', icon: <Box size={14} />, testid: 'mode-walkthrough', title: 'See and edit the home in 3D' },
  { value: 'objects', label: 'Objects', icon: <Shapes size={14} />, testid: 'mode-objects', title: 'Build your own furniture' },
  { value: 'scan', label: 'Scan', icon: <ScanLine size={14} />, testid: 'mode-scan', title: 'Turn a phone scan into a plan' },
];

const SAVE_LABEL = { idle: '', saving: 'Saving…', saved: 'Saved', error: 'Not saved' };

export function TopBar() {
  const { undo, redo } = useProjectStore.getState();
  const canUndo = useProjectStore((s) => s.past.length > 0);
  const canRedo = useProjectStore((s) => s.future.length > 0);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const units = useProjectStore((s) => s.settings.units);
  const mode = useViewStore((s) => s.mode);
  const setMode = useViewStore((s) => s.setMode);
  const notesOpen = useViewStore((s) => s.notesPanelOpen);
  const { toggleNotesPanel, toggleHelp } = useViewStore.getState();
  const dark = useIsDark();

  const toggleTheme = () => useSettingsStore.getState().setTheme(dark ? 'light' : 'dark');
  const toggleUnits = () => useProjectStore.getState().setUnits(units === 'metric' ? 'imperial' : 'metric');

  return (
    <header data-testid="top-bar" className="relative z-30 flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-2 md:px-3">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Logo />
        <ProjectName />
        <span
          data-testid="save-status"
          className={`hidden whitespace-nowrap text-xs lg:inline ${saveStatus === 'error' ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}
        >
          {SAVE_LABEL[saveStatus]}
        </span>
      </div>

      <Segmented compact value={mode} options={MODES} onChange={setMode} />

      <div className="flex flex-1 items-center justify-end gap-0.5">
        <FloorSwitcher />
        <span className="mx-1.5 hidden h-5 w-px bg-line md:block" />
        <IconButton label="Undo (Ctrl+Z)" data-testid="undo-btn" disabled={!canUndo} onClick={undo}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton label="Redo (Ctrl+Shift+Z)" data-testid="redo-btn" disabled={!canRedo} onClick={redo} className="max-md:hidden">
          <Redo2 size={16} />
        </IconButton>
        <span className="mx-1.5 hidden h-5 w-px bg-line md:block" />
        <button
          type="button"
          data-testid="units-toggle"
          title="Switch between metres and feet"
          onClick={toggleUnits}
          className="hidden h-8 items-center gap-1 rounded-md px-2 text-muted hover:bg-hover hover:text-ink md:flex"
        >
          <Ruler size={15} />
          <span data-testid="units-label">{units === 'metric' ? 'm' : 'ft'}</span>
        </button>
        <IconButton label="Project notes" data-testid="notes-toggle" active={notesOpen} onClick={toggleNotesPanel} className="max-md:hidden">
          <StickyNote size={16} />
        </IconButton>
        <ExportMenu />
        <IconButton label="Keyboard shortcuts" data-testid="help-btn" onClick={toggleHelp} className="max-md:hidden">
          <HelpCircle size={16} />
        </IconButton>
        <IconButton label={dark ? 'Light theme' : 'Dark theme'} data-testid="theme-toggle" onClick={toggleTheme} className="max-md:hidden">
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </IconButton>
        <Menu
          className="md:hidden"
          label="More"
          testid="more-menu"
          icon={<MoreHorizontal size={16} />}
          entries={[
            { label: 'Redo', icon: <Redo2 size={15} />, onClick: redo },
            { label: 'Project notes', icon: <StickyNote size={15} />, onClick: toggleNotesPanel },
            { label: units === 'metric' ? 'Use feet' : 'Use metres', icon: <Ruler size={15} />, onClick: toggleUnits },
            { label: dark ? 'Light theme' : 'Dark theme', icon: dark ? <Sun size={15} /> : <Moon size={15} />, onClick: toggleTheme },
          ]}
        />
      </div>
    </header>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" role="img" aria-label="Floor Plan Studio">
      <rect width="24" height="24" rx="6" fill="var(--accent)" />
      <path d="M6 6.5h12v11h-4.5M6 6.5v11h4.5M6 12h5.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ProjectName() {
  const name = useProjectStore((s) => s.meta.name);
  return (
    <input
      data-testid="project-name"
      aria-label="Project name"
      value={name}
      size={Math.max(8, Math.min(24, name.length + 1))}
      onChange={(e) => useProjectStore.getState().setName(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className="hidden h-7 min-w-0 truncate rounded-md bg-transparent px-1.5 font-semibold outline-none hover:bg-hover focus:bg-field sm:block"
    />
  );
}

function FloorSwitcher() {
  const floors = useProjectStore((s) => s.doc.building.floors);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const setActiveFloor = useViewStore((s) => s.setActiveFloor);
  return (
    <div className="hidden items-center sm:flex">
      <select
        data-testid="floor-select"
        aria-label="Floor"
        value={activeFloorId ?? ''}
        onChange={(e) => setActiveFloor(e.target.value)}
        className="h-8 max-w-32 rounded-md bg-transparent px-1.5 hover:bg-hover"
      >
        {floors.map((f) => (
          <option key={f.id} value={f.id} className="bg-panel">
            {f.name}
          </option>
        ))}
      </select>
      <IconButton label="Add floor" data-testid="add-floor-btn" onClick={() => setActiveFloor(useProjectStore.getState().addFloor())}>
        <Plus size={16} />
      </IconButton>
    </div>
  );
}
