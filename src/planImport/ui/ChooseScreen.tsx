import { useRef, useState } from 'react';
import { Camera, FileUp, TriangleAlert } from 'lucide-react';
import { Button } from '../../components/ui';
import { ACCEPT } from '../files';
import { useImport } from '../importStore';
import { chooseFile } from '../runImport';
import { ClaudeHint } from './ClaudeHint';

export function ChooseScreen() {
  const error = useImport((s) => s.error);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const take = (files: FileList | null) => {
    const file = files?.[0];
    if (file) void chooseFile(file);
  };

  return (
    <div
      className="h-full overflow-y-auto p-4 md:p-8"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
    >
      <div className="mx-auto max-w-2xl">
        <div className={`flex flex-col items-center rounded-2xl border-2 border-dashed px-5 py-10 text-center md:py-16 ${over ? 'border-accent bg-accent-soft' : 'border-line bg-panel'}`}>
          <FileUp size={34} strokeWidth={1.5} className="text-accent" />
          <h2 className="mt-4 text-lg font-semibold">
            <span className="max-md:hidden">Drop a floor plan here</span>
            <span className="md:hidden">Add a floor plan</span>
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted">PDF, PNG, JPEG or WebP. It becomes walls, doors and windows you can edit and walk through. The file stays on this device unless you ask Claude to read it.</p>
          <div className="mt-6 flex w-full flex-col justify-center gap-2.5 sm:w-auto sm:flex-row">
            <Button variant="primary" className="h-11 px-6 text-sm" data-testid="import-choose" onClick={() => picker.current?.click()}>
              <FileUp size={17} /> Choose a file
            </Button>
            <Button className="h-11 px-6 text-sm md:hidden" data-testid="import-camera" onClick={() => camera.current?.click()}>
              <Camera size={17} /> Photograph a paper plan
            </Button>
          </div>
          <input ref={picker} type="file" accept={ACCEPT} hidden data-testid="import-file" onChange={(e) => (take(e.target.files), (e.target.value = ''))} />
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (take(e.target.files), (e.target.value = ''))} />
        </div>
        {error && (
          <p role="alert" data-testid="import-error" className="mt-4 flex gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
            <TriangleAlert size={17} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}
        <dl className="mt-6 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-3">
          {(
            [
              ['PDF from an architect', 'Best. Lines, dimensions and room names are read exactly.'],
              ['Picture or scan', 'At least 1000 pixels wide, with the whole plan in view.'],
              ['Photo of paper', 'Lay it flat in even light and hold the phone straight above it.'],
            ] as const
          ).map(([title, text]) => (
            <div key={title}>
              <dt className="font-medium">{title}</dt>
              <dd className="mt-0.5 text-muted">{text}</dd>
            </div>
          ))}
        </dl>
        <ClaudeHint className="mt-6" />
      </div>
    </div>
  );
}
