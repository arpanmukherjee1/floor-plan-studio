const MAX_BYTES = 25 * 1024 * 1024; // 25 MB
const EXTS = ['.glb', '.gltf'];

export function validateUploadFile(file: File): { ok: boolean; error?: string } {
  const name = file.name.toLowerCase();
  if (!EXTS.some((e) => name.endsWith(e))) return { ok: false, error: 'Only .glb or .gltf files are supported' };
  if (file.size > MAX_BYTES) return { ok: false, error: 'File too large (max 25 MB)' };
  if (file.size === 0) return { ok: false, error: 'File is empty' };
  return { ok: true };
}
