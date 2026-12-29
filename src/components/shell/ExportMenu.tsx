import { useRef, useState, type ReactNode } from 'react';
import { Box, Download, FileJson, FilePlus2, FileText, FolderOpen } from 'lucide-react';
import { openBlankProject } from '../../lib/sample';

// Export modules pull in Three.js / jsPDF — import them on demand to keep the initial bundle lean.
const doJson = async () => (await import('../../export/exportJson')).exportProjectJson();
const doPdf = async () => (await import('../../export/exportPdf')).exportProjectPdf();
const doGlb = async () => (await import('../../export/exportGltf')).exportProjectGlb();

export function ExportMenu() {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const onImport = async (files: FileList | null) => {
    const f = files?.[0];
    if (inputRef.current) inputRef.current.value = '';
    if (!f) return;
    const { importProjectFromText } = await import('../../export/exportJson');
    const res = importProjectFromText(await f.text());
    if (!res.ok) setErr(res.error ?? 'Import failed');
    else setErr(null);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        data-testid="export-menu-btn"
        title="Export / Import"
        onClick={() => setOpen((o) => !o)}
        className={`rounded p-1.5 ${open ? 'bg-neutral-200 dark:bg-neutral-800' : 'hover:bg-neutral-200 dark:hover:bg-neutral-800'}`}
      >
        <Download size={18} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-9 z-30 w-48 overflow-hidden rounded-md border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-800">
            <Item testid="new-project" icon={<FilePlus2 size={15} />} onClick={() => run(openBlankProject, setOpen)}>
              New project
            </Item>
            <div className="my-1 h-px bg-neutral-200 dark:bg-neutral-700" />
            <Item testid="export-json" icon={<FileJson size={15} />} onClick={() => run(doJson, setOpen)}>
              Export project (JSON)
            </Item>
            <Item testid="export-pdf" icon={<FileText size={15} />} onClick={() => run(doPdf, setOpen)}>
              Export PDF sheet
            </Item>
            <Item testid="export-glb" icon={<Box size={15} />} onClick={() => run(doGlb, setOpen)}>
              Export 3D model (GLB)
            </Item>
            <div className="my-1 h-px bg-neutral-200 dark:bg-neutral-700" />
            <Item testid="import-json" icon={<FolderOpen size={15} />} onClick={() => inputRef.current?.click()}>
              Import project…
            </Item>
          </div>
        </>
      )}
      {err && <div className="absolute right-0 top-9 z-40 w-48 rounded bg-red-500 px-2 py-1 text-xs text-white">{err}</div>}
      <input
        ref={inputRef}
        data-testid="import-input"
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => onImport(e.target.files)}
      />
    </div>
  );
}

function run(fn: () => void | Promise<void>, setOpen: (v: boolean) => void) {
  void Promise.resolve(fn());
  setOpen(false);
}

function Item({ icon, children, onClick, testid }: { icon: ReactNode; children: ReactNode; onClick: () => void; testid: string }) {
  return (
    <button
      data-testid={testid}
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-700"
    >
      {icon}
      {children}
    </button>
  );
}
