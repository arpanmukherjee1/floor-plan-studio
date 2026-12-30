// File menu: new, export, import. Export code pulls in three.js / jsPDF, so it is imported on demand.
import { useRef, useState } from 'react';
import { Box, Download, FileJson, Building2, FilePlus2, FileText, FileUp, DraftingCompass, FolderOpen, History, Home, X } from 'lucide-react';
import { openBlankProject, openSampleProject, openStoredProject, otherProjects } from '../../lib/openProject';
import type { ProjectSummary } from '../../types/model';
import { usePlanImport } from '../../planImport/PlanImport';
import { useTemplateDialog } from '../../structures/TemplateDialog';
import { Menu } from '../ui';

export function ExportMenu() {
  const [error, setError] = useState<string | null>(null);
  const [others, setOthers] = useState<ProjectSummary[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const attempt = (job: () => Promise<unknown>) => {
    setError(null);
    job().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Something went wrong'));
  };
  const onImport = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    const { importProjectFromText } = await import('../../export/exportJson');
    const res = importProjectFromText(await file.text());
    setError(res.ok ? null : (res.error ?? 'Import failed'));
  };

  return (
    <div className="relative">
      <Menu
        label="Export and import"
        testid="export-menu-btn"
        onOpen={() => void otherProjects().then((list) => setOthers(list.slice(0, 5)))}
        icon={<Download size={16} />}
        entries={[
          { label: 'New project', testid: 'new-project', icon: <FilePlus2 size={15} />, onClick: openBlankProject },
          { label: 'New building from a template…', testid: 'new-from-template', icon: <Building2 size={15} />, onClick: () => useTemplateDialog.getState().setOpen(true) },
          { label: 'Upload floor plan (image or PDF)…', testid: 'import-plan', icon: <FileUp size={15} />, onClick: () => usePlanImport.getState().start() },
          { label: 'Open sample home', testid: 'open-sample', icon: <Home size={15} />, onClick: openSampleProject },
          { label: 'Open project file…', testid: 'import-json', icon: <FolderOpen size={15} />, onClick: () => input.current?.click() },
          { label: 'Save project file', testid: 'export-json', divider: true, icon: <FileJson size={15} />, onClick: () => attempt(async () => (await import('../../export/exportJson')).exportProjectJson()) },
          { label: 'Export PDF sheet', testid: 'export-pdf', icon: <FileText size={15} />, onClick: () => attempt(async () => (await import('../../export/exportPdf')).exportProjectPdf()) },
          { label: 'Construction drawings (PDF)', testid: 'export-drawings', icon: <DraftingCompass size={15} />, onClick: () => attempt(async () => (await import('../../construction/drawingSet')).exportDrawingSet()) },
          { label: 'Export 3D model (GLB)', testid: 'export-glb', icon: <Box size={15} />, onClick: () => attempt(async () => (await import('../../export/exportGltf')).exportProjectGlb()) },
          // last, because they arrive a moment after the menu opens and would push other entries under the pointer
          ...others.map((p, i) => ({
            label: p.name || 'Untitled',
            detail: new Date(p.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
            testid: `recent-${i}`,
            divider: i === 0,
            icon: <History size={15} />,
            onClick: () => attempt(() => openStoredProject(p.id)),
          })),
        ]}
      />
      {error && (
        <div role="alert" className="absolute right-0 top-10 z-40 flex w-64 items-start gap-2 rounded-md bg-red-600 px-3 py-2 text-xs text-white shadow-lg">
          <span className="flex-1">{error}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
            <X size={14} />
          </button>
        </div>
      )}
      <input ref={input} data-testid="import-input" type="file" accept=".json,application/json" hidden onChange={(e) => void onImport(e.target.files?.[0])} />
    </div>
  );
}
