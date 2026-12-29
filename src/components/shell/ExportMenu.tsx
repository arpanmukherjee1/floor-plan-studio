// File menu: new, export, import. Export code pulls in three.js / jsPDF, so it is imported on demand.
import { useRef, useState } from 'react';
import { Box, Download, FileJson, FilePlus2, FileText, FolderOpen, Home, X } from 'lucide-react';
import { openBlankProject, openSampleProject } from '../../lib/sample';
import { Menu } from '../ui';

export function ExportMenu() {
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const attempt = (job: () => Promise<unknown>) => {
    setError(null);
    job().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Export failed'));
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
        icon={<Download size={16} />}
        entries={[
          { label: 'New project', testid: 'new-project', icon: <FilePlus2 size={15} />, onClick: openBlankProject },
          { label: 'Open sample home', testid: 'open-sample', icon: <Home size={15} />, onClick: openSampleProject },
          { label: 'Open project file…', testid: 'import-json', icon: <FolderOpen size={15} />, onClick: () => input.current?.click() },
          { label: 'Save project file', testid: 'export-json', divider: true, icon: <FileJson size={15} />, onClick: () => attempt(async () => (await import('../../export/exportJson')).exportProjectJson()) },
          { label: 'Export PDF sheet', testid: 'export-pdf', icon: <FileText size={15} />, onClick: () => attempt(async () => (await import('../../export/exportPdf')).exportProjectPdf()) },
          { label: 'Export 3D model (GLB)', testid: 'export-glb', icon: <Box size={15} />, onClick: () => attempt(async () => (await import('../../export/exportGltf')).exportProjectGlb()) },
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
