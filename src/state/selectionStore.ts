import { create } from 'zustand';
import type { EntityRef, Id, PlacedItem, Vec2 } from '../types/model';

export type Tool = 'select' | 'pan' | 'wall' | 'room' | 'door' | 'window' | 'place' | 'note' | 'zone' | 'fence';

function sameRef(a: EntityRef, b: EntityRef): boolean {
  return a.type === b.type && a.id === b.id;
}

export interface SelectionStore {
  tool: Tool;
  /** Catalog item id queued for placement (tool === 'place'). */
  placingCatalogId: Id | null;
  /** Uploaded asset id queued for placement (tool === 'place'). */
  placingAssetId: Id | null;
  /** Custom object id queued for placement (tool === 'place'). */
  placingCustomId: Id | null;
  selection: EntityRef[];
  hovered: EntityRef | null;
  /** In-progress wall polyline vertices (plan space). Committed on each click. */
  draftWall: Vec2[] | null;

  setTool: (tool: Tool) => void;
  startPlacing: (opts: { catalogId?: Id; assetId?: Id; customId?: Id }) => void;
  stopPlacing: () => void;

  select: (refs: EntityRef[], additive?: boolean) => void;
  toggleSelect: (ref: EntityRef) => void;
  clearSelection: () => void;
  isSelected: (ref: EntityRef) => boolean;
  setHovered: (ref: EntityRef | null) => void;

  setDraftWall: (pts: Vec2[] | null) => void;

  clipboard: PlacedItem[];
  setClipboard: (items: PlacedItem[]) => void;
}

export const useSelectionStore = create<SelectionStore>()((set, get) => ({
  tool: 'select',
  placingCatalogId: null,
  placingAssetId: null,
  placingCustomId: null,
  selection: [],
  hovered: null,
  draftWall: null,

  setTool: (tool) =>
    set((s) => ({
      tool,
      // leaving a placement/draw tool clears transient state
      placingCatalogId: tool === 'place' ? s.placingCatalogId : null,
      placingAssetId: tool === 'place' ? s.placingAssetId : null,
      placingCustomId: tool === 'place' ? s.placingCustomId : null,
      draftWall: tool === 'wall' || tool === 'zone' || tool === 'fence' ? s.draftWall : null,
      selection: tool === 'select' ? s.selection : [],
    })),

  startPlacing: ({ catalogId, assetId, customId }) =>
    set({
      tool: 'place',
      placingCatalogId: catalogId ?? null,
      placingAssetId: assetId ?? null,
      placingCustomId: customId ?? null,
      selection: [],
    }),
  stopPlacing: () => set({ tool: 'select', placingCatalogId: null, placingAssetId: null, placingCustomId: null }),

  select: (refs, additive = false) =>
    set((s) => {
      if (!additive) return { selection: refs };
      const merged = [...s.selection];
      for (const r of refs) if (!merged.some((x) => sameRef(x, r))) merged.push(r);
      return { selection: merged };
    }),
  toggleSelect: (ref) =>
    set((s) => {
      const exists = s.selection.some((x) => sameRef(x, ref));
      return { selection: exists ? s.selection.filter((x) => !sameRef(x, ref)) : [...s.selection, ref] };
    }),
  clearSelection: () => set({ selection: [] }),
  isSelected: (ref) => get().selection.some((x) => sameRef(x, ref)),
  setHovered: (ref) => set({ hovered: ref }),

  setDraftWall: (pts) => set({ draftWall: pts }),

  clipboard: [],
  setClipboard: (items) => set({ clipboard: items }),
}));
