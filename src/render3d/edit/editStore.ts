import { create } from 'zustand';
import type { EntityRef, Id, Opening } from '../../types/model';

/**
 * Transient state shared by the side panels and the 3D EditLayer (never saved, no three.js here).
 * The selected entity itself lives in selectionStore; this adds which face of it is meant.
 */
export type Surface = 'left' | 'right' | 'floor' | 'ceiling';

export interface EditStore {
  /** Face of the selected wall or room that finishes apply to. */
  surface: Surface | null;
  /** Where along that wall face, in metres from its start: a long wall has a stretch per room. */
  along: number | null;
  /** Material held as a brush: every surface clicked in 3D gets it until Escape. */
  brushMaterialId: Id | null;
  /** Material swatch being dragged from the panel (dataTransfer is unreadable during dragover). */
  dragMaterialId: Id | null;
  /** Item waiting for a replacement to be picked in the catalog. */
  replacingItemId: Id | null;
  /** Orientation of the item being placed, turned with R. */
  placingRotation: number;
  /** The item being placed or dragged overlaps something. */
  blocked: boolean;
  /** Door or window being placed or dragged in 3D, drawn as a frame on its wall until it is let go. */
  openingPreview: Pick<Opening, 'hostWallId' | 'offset' | 'width' | 'height' | 'sillHeight'> | null;
  /** Leave out outer walls that stand between a raised camera and the rooms. */
  cutaway: boolean;
  /** Textures and models have arrived at least once since the 3D view opened. */
  sceneShown: boolean;

  /** Select a wall side, floor or ceiling as the finish target. */
  setSurface: (s: Surface | null, along?: number | null) => void;
  setBrush: (id: Id | null) => void;
  setDragMaterial: (id: Id | null) => void;
  setReplacing: (id: Id | null) => void;
  setPlacingRotation: (r: number) => void;
  setBlocked: (b: boolean) => void;
  setOpeningPreview: (o: EditStore['openingPreview']) => void;
  toggleCutaway: () => void;
  setSceneShown: (b: boolean) => void;
}

export const useEditStore = create<EditStore>()((set, get) => ({
  surface: null,
  along: null,
  brushMaterialId: null,
  dragMaterialId: null,
  replacingItemId: null,
  placingRotation: 0,
  blocked: false,
  openingPreview: null,
  cutaway: true,
  sceneShown: false,

  setSurface: (surface, along = null) => set({ surface, along }),
  setBrush: (brushMaterialId) => set({ brushMaterialId }),
  setDragMaterial: (dragMaterialId) => set({ dragMaterialId }),
  setReplacing: (replacingItemId) => set({ replacingItemId }),
  setPlacingRotation: (placingRotation) => set({ placingRotation }),
  setOpeningPreview: (openingPreview) => set({ openingPreview }),
  setSceneShown: (sceneShown) => set({ sceneShown }),
  toggleCutaway: () => set((s) => ({ cutaway: !s.cutaway })),
  setBlocked: (blocked) => {
    if (get().blocked !== blocked) set({ blocked });
  },
}));

export const sameRef = (a: EntityRef | null | undefined, b: EntityRef | null | undefined): boolean =>
  !!a && !!b && a.type === b.type && a.id === b.id;
