// Adds the user's own .glb/.gltf models to the project.
import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '../../ui';

export function UploadButton() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    setBusy(true);
    // GLB parsing pulls in three.js, so it loads only when someone uploads
    const { processUploadFile } = await import('../../../lib/upload');
    for (const file of Array.from(files)) {
      const res = await processUploadFile(file);
      if (!res.ok) setError(res.error ?? 'Upload failed');
    }
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  return (
    <div className="relative flex-1">
      <Button className="w-full" disabled={busy} title="Upload a .glb or .gltf model" onClick={() => input.current?.click()}>
        <Upload size={14} /> {busy ? 'Importing…' : 'Upload model'}
      </Button>
      <input
        ref={input}
        data-testid="upload-input"
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        multiple
        hidden
        onChange={(e) => void onFiles(e.target.files)}
      />
      {error && (
        <p role="alert" className="absolute bottom-10 right-0 w-56 rounded-md bg-red-600 px-3 py-2 text-xs text-white shadow-lg">
          {error}
        </p>
      )}
    </div>
  );
}
