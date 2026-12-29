import { useMemo } from 'react';
import { useSelectionStore, type SelectionStore } from './selectionStore';
import type { ItemSource } from '../types/model';

/** What the user is about to place, in the plan or in 3D. */
export function placingSource(s: SelectionStore): ItemSource | null {
  if (s.tool !== 'place') return null;
  if (s.placingCatalogId) return { kind: 'catalog', catalogItemId: s.placingCatalogId };
  if (s.placingAssetId) return { kind: 'uploaded', assetId: s.placingAssetId };
  return s.placingCustomId ? { kind: 'custom', customObjectId: s.placingCustomId } : null;
}

export function usePlacingSource(): ItemSource | null {
  const key = useSelectionStore((s) => JSON.stringify(placingSource(s)));
  return useMemo(() => JSON.parse(key), [key]);
}
