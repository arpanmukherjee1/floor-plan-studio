import { defaultSettings } from '../../lib/factory';

/** Normalize any pre-v1 / loosely-shaped project into the v1 baseline shape. */
export function toV1(p: Record<string, unknown>): Record<string, unknown> {
  const building = (p.building as Record<string, unknown> | undefined) ?? { id: 'building', floors: [] };
  return {
    ...p,
    building,
    uploadedAssets: p.uploadedAssets ?? [],
    materials: p.materials ?? [],
    projectNotes: p.projectNotes ?? [],
    settings: p.settings ?? defaultSettings(),
  };
}
