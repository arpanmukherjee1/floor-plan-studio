import { create } from 'zustand';
import { current, produce, type Draft } from 'immer';
import {
  SCHEMA_VERSION,
  type Building,
  type ChecklistItem,
  type CustomObject,
  type EntityRef,
  type Floor,
  type Id,
  type MaterialDef,
  type Opening,
  type PinnedNote,
  type PlacedItem,
  type Project,
  type ProjectNote,
  type ProjectNoteType,
  type ProjectSettings,
  type Room,
  type SaveStatus,
  type BuildingCode,
  type FenceRun,
  type Film,
  type FloorServices,
  type StructuralMember,
  type SurfaceMarking,
  type Site,
  type SiteZone,
  type ScanRef,
  type SnapSettings,
  type UploadedAsset,
  type Viewpoint,
  type Wall,
} from '../types/model';
import { newId } from '../lib/id';
import { outerShell } from '../geometry/outerShell';
import { createEmptyProject, createFloor, floorName, SLAB_THICKNESS } from '../lib/factory';

const HISTORY_LIMIT = 120;

/** The tracked document slice (what undo/redo operates on). */
export interface ProjectDoc {
  building: Building;
  materials: MaterialDef[];
  projectNotes: ProjectNote[];
  uploadedAssets: UploadedAsset[];
  customObjects: CustomObject[];
  site: Site;
  viewpoints: Viewpoint[];
  films: Film[];
}

/** Untracked metadata. */
export interface ProjectMeta {
  id: Id;
  name: string;
  createdAt: string;
  schemaVersion: number;
}

function toMeta(p: Project): ProjectMeta {
  return { id: p.id, name: p.name, createdAt: p.createdAt, schemaVersion: p.schemaVersion };
}
function toDoc(p: Project): ProjectDoc {
  return {
    building: p.building,
    materials: p.materials,
    projectNotes: p.projectNotes,
    uploadedAssets: p.uploadedAssets,
    customObjects: p.customObjects,
    site: p.site,
    viewpoints: p.viewpoints ?? [],
    films: p.films ?? [],
  };
}

function floorOf(d: Draft<ProjectDoc>, id: Id): Draft<Floor> | undefined {
  return d.building.floors.find((f) => f.id === id);
}

export interface ProjectState {
  meta: ProjectMeta;
  doc: ProjectDoc;
  settings: ProjectSettings;
  past: ProjectDoc[];
  future: ProjectDoc[];
  /** True while a drag/gesture is grouped into a single history entry. */
  grouping: boolean;
  _groupPushed: boolean;
  bootstrapped: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;

  // lifecycle
  loadProject: (p: Project) => void;
  newProject: (name?: string) => void;
  toProject: () => Project;
  setName: (name: string) => void;
  setBootstrapped: (b: boolean) => void;
  setSaveStatus: (status: SaveStatus, lastSavedAt?: string) => void;

  // history
  undo: () => void;
  redo: () => void;
  /** Group all edits until endHistoryGroup() into one undo step (for drags). */
  beginHistoryGroup: () => void;
  endHistoryGroup: () => void;

  // floors
  /** Adds a storey on top. `likeBelow` starts it with the outer walls and windows of the storey underneath. */
  addFloor: (opts?: { likeBelow?: boolean }) => Id;
  removeFloor: (floorId: Id) => void;
  renameFloor: (floorId: Id, name: string) => void;
  setFloorVisible: (floorId: Id, visible: boolean) => void;
  updateFloor: (floorId: Id, patch: Partial<Pick<Floor, 'height'>>) => void;

  // walls
  addWall: (floorId: Id, w: { start: Wall['start']; end: Wall['end']; thickness?: number; height?: number }) => Id;
  updateWall: (floorId: Id, wallId: Id, patch: Partial<Omit<Wall, 'id'>>) => void;
  removeWalls: (floorId: Id, ids: Id[]) => void;
  /** Replace all walls and openings at once, after geometry/moveWalls worked them out. */
  setWalls: (floorId: Id, walls: Wall[], openings: Opening[]) => void;

  // rooms
  setAutoRooms: (floorId: Id, rooms: Room[]) => void;
  addRoom: (floorId: Id, room: Omit<Room, 'id'>) => Id;
  updateRoom: (floorId: Id, roomId: Id, patch: Partial<Omit<Room, 'id'>>) => void;
  removeRooms: (floorId: Id, ids: Id[]) => void;

  // openings
  addOpening: (floorId: Id, opening: Omit<Opening, 'id'>) => Id;
  updateOpening: (floorId: Id, id: Id, patch: Partial<Omit<Opening, 'id'>>) => void;
  removeOpenings: (floorId: Id, ids: Id[]) => void;

  // items
  addItem: (floorId: Id, item: Omit<PlacedItem, 'id'>) => Id;
  updateItem: (floorId: Id, id: Id, patch: Partial<Omit<PlacedItem, 'id'>>) => void;
  removeItems: (floorId: Id, ids: Id[]) => void;
  duplicateItems: (floorId: Id, ids: Id[]) => Id[];

  // pinned notes
  addNote: (floorId: Id, note: Omit<PinnedNote, 'id'>) => Id;
  updateNote: (floorId: Id, id: Id, patch: Partial<Omit<PinnedNote, 'id'>>) => void;
  removeNotes: (floorId: Id, ids: Id[]) => void;

  // project notes
  addProjectNote: (type: ProjectNoteType) => Id;
  updateProjectNote: (id: Id, patch: Partial<Omit<ProjectNote, 'id'>>) => void;
  removeProjectNote: (id: Id) => void;
  addChecklistItem: (noteId: Id, text: string) => void;
  updateChecklistItem: (noteId: Id, itemId: Id, patch: Partial<Omit<ChecklistItem, 'id'>>) => void;
  removeChecklistItem: (noteId: Id, itemId: Id) => void;

  // materials
  addMaterial: (mat: Omit<MaterialDef, 'id'> & { id?: Id }) => Id;
  updateMaterial: (id: Id, patch: Partial<Omit<MaterialDef, 'id'>>) => void;

  // uploaded assets
  addUploadedAsset: (asset: UploadedAsset) => void;
  updateUploadedAsset: (id: Id, patch: Partial<Omit<UploadedAsset, 'id'>>) => void;
  removeUploadedAsset: (id: Id) => void;

  // custom objects (Object Studio)
  upsertCustomObject: (obj: CustomObject) => void;
  /** Removes the object and every placed instance of it. */
  removeCustomObject: (id: Id) => void;

  // site (outdoors)
  updateSite: (patch: Partial<Omit<Site, 'zones' | 'fences'>>) => void;
  addZone: (zone: Omit<SiteZone, 'id'>) => Id;
  updateZone: (id: Id, patch: Partial<Omit<SiteZone, 'id'>>) => void;
  addFence: (fence: Omit<FenceRun, 'id'>) => Id;
  updateFence: (id: Id, patch: Partial<Omit<FenceRun, 'id'>>) => void;
  removeSiteEntities: (ids: Id[]) => void;

  // saved camera positions
  setViewpoints: (views: Viewpoint[]) => void;

  // phone scan underlay
  setFloorScan: (floorId: Id, scan: ScanRef | undefined) => void;

  // construction. Each replaces the whole set: work out the new one with pure functions, then store it.
  setServices: (floorId: Id, services: FloorServices | undefined) => void;
  setStructure: (floorId: Id, members: StructuralMember[]) => void;
  setMarkings: (markings: SurfaceMarking[]) => void;
  setFilms: (films: Film[]) => void;
  setBuildingCode: (code: BuildingCode) => void;

  // settings (not tracked by history)
  setUnits: (u: ProjectSettings['units']) => void;
  setGridSize: (n: number) => void;
  setSnap: (patch: Partial<SnapSettings>) => void;
  setDefaultWall: (patch: { thickness?: number; height?: number }) => void;

  // selection-driven delete (one history entry across mixed types)
  deleteEntities: (floorId: Id, refs: EntityRef[]) => void;
}

const initial = createEmptyProject();

export const useProjectStore = create<ProjectState>()((set, get) => {
  /** Apply an immer recipe to the document and push a history entry. */
  const edit = (recipe: (d: Draft<ProjectDoc>) => void) => {
    const s = get();
    const next = produce(s.doc, recipe);
    if (next === s.doc) return; // no change
    if (s.grouping) {
      if (!s._groupPushed) {
        const past = s.past.length >= HISTORY_LIMIT ? s.past.slice(1) : s.past;
        set({ doc: next, past: [...past, s.doc], future: [], _groupPushed: true });
      } else {
        set({ doc: next });
      }
      return;
    }
    const past = s.past.length >= HISTORY_LIMIT ? s.past.slice(1) : s.past;
    set({ doc: next, past: [...past, s.doc], future: [] });
  };

  /** Apply an edit WITHOUT recording history (for derived data like auto-detected rooms). */
  const editNoHistory = (recipe: (d: Draft<ProjectDoc>) => void) => {
    const s = get();
    const next = produce(s.doc, recipe);
    if (next !== s.doc) set({ doc: next });
  };

  const setSettings = (patch: Partial<ProjectSettings>) =>
    set((s) => ({ settings: { ...s.settings, ...patch } }));

  return {
    meta: toMeta(initial),
    doc: toDoc(initial),
    settings: initial.settings,
    past: [],
    future: [],
    grouping: false,
    _groupPushed: false,
    bootstrapped: false,
    saveStatus: 'idle',
    lastSavedAt: null,

    loadProject: (p) =>
      set({
        meta: toMeta(p),
        doc: toDoc(p),
        settings: p.settings,
        past: [],
        future: [],
        grouping: false,
        _groupPushed: false,
      }),

    newProject: (name) => {
      const p = createEmptyProject(name);
      set({
        meta: toMeta(p),
        doc: toDoc(p),
        settings: p.settings,
        past: [],
        future: [],
        grouping: false,
        _groupPushed: false,
      });
    },

    toProject: () => {
      const { meta, doc, settings } = get();
      return {
        schemaVersion: SCHEMA_VERSION,
        id: meta.id,
        name: meta.name,
        createdAt: meta.createdAt,
        updatedAt: new Date().toISOString(),
        building: doc.building,
        uploadedAssets: doc.uploadedAssets,
        materials: doc.materials,
        projectNotes: doc.projectNotes,
        customObjects: doc.customObjects,
        site: doc.site,
        viewpoints: doc.viewpoints,
        films: doc.films,
        settings,
      };
    },

    setName: (name) => set((s) => ({ meta: { ...s.meta, name } })),
    setBootstrapped: (b) => set({ bootstrapped: b }),
    setSaveStatus: (status, lastSavedAt) =>
      set((s) => ({ saveStatus: status, lastSavedAt: lastSavedAt ?? s.lastSavedAt })),

    undo: () => {
      const s = get();
      if (!s.past.length) return;
      const prev = s.past[s.past.length - 1];
      set({ doc: prev, past: s.past.slice(0, -1), future: [s.doc, ...s.future], grouping: false, _groupPushed: false });
    },
    redo: () => {
      const s = get();
      if (!s.future.length) return;
      const next = s.future[0];
      set({ doc: next, future: s.future.slice(1), past: [...s.past, s.doc] });
    },
    beginHistoryGroup: () => set({ grouping: true, _groupPushed: false }),
    endHistoryGroup: () => set({ grouping: false, _groupPushed: false }),

    addFloor: ({ likeBelow = false } = {}) => {
      const id = newId();
      edit((d) => {
        const floors = d.building.floors;
        const index = floors.length;
        const top = floors[floors.length - 1];
        const height = top?.height ?? get().settings.defaultWallHeight;
        const elevation = top ? top.elevation + top.height + SLAB_THICKNESS : 0;
        floors.push({
          id,
          name: floorName(index),
          index,
          elevation,
          height,
          ...(likeBelow && top ? outerShell(current(top), height) : { walls: [], openings: [] }),
          rooms: [],
          items: [],
          notes: [],
          visible: true,
        });
      });
      return id;
    },
    removeFloor: (floorId) =>
      edit((d) => {
        if (d.building.floors.length <= 1) return; // keep at least one
        d.building.floors = d.building.floors.filter((f) => f.id !== floorId);
        d.building.floors.forEach((f, i) => {
          f.index = i;
          const below = d.building.floors[i - 1];
          f.elevation = below ? below.elevation + below.height + SLAB_THICKNESS : 0;
        });
      }),
    renameFloor: (floorId, name) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.name = name;
      }),
    setFloorVisible: (floorId, visible) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.visible = visible;
      }),
    updateFloor: (floorId, patch) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        if (patch.height != null) {
          for (const w of f.walls) if (Math.abs(w.height - f.height) < 0.01) w.height = patch.height; // full-height walls stay so
          f.height = patch.height;
        }
        // re-stack elevations above this floor
        d.building.floors.forEach((fl, i) => {
          const below = d.building.floors[i - 1];
          fl.elevation = below ? below.elevation + below.height + SLAB_THICKNESS : 0;
        });
      }),

    addWall: (floorId, w) => {
      const id = newId();
      const settings = get().settings;
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        f.walls.push({
          id,
          start: { ...w.start },
          end: { ...w.end },
          thickness: w.thickness ?? settings.defaultWallThickness,
          height: w.height ?? f.height,
        });
      });
      return id;
    },
    updateWall: (floorId, wallId, patch) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        const wall = f?.walls.find((x) => x.id === wallId);
        if (wall) Object.assign(wall, patch);
      }),
    removeWalls: (floorId, ids) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const set2 = new Set(ids);
        f.walls = f.walls.filter((x) => !set2.has(x.id));
        f.openings = f.openings.filter((o) => !set2.has(o.hostWallId)); // cascade
      }),

    setWalls: (floorId, walls, openings) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) Object.assign(f, { walls, openings });
      }),

    setAutoRooms: (floorId, rooms) =>
      editNoHistory((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const manual = f.rooms.filter((r) => !r.auto);
        f.rooms = [...manual, ...rooms];
      }),
    addRoom: (floorId, room) => {
      const id = newId();
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.rooms.push({ ...room, id });
      });
      return id;
    },
    updateRoom: (floorId, roomId, patch) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        const room = f?.rooms.find((x) => x.id === roomId);
        if (room) Object.assign(room, patch);
      }),
    removeRooms: (floorId, ids) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const set2 = new Set(ids);
        f.rooms = f.rooms.filter((x) => !set2.has(x.id));
      }),

    addOpening: (floorId, opening) => {
      const id = newId();
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.openings.push({ ...opening, id });
      });
      return id;
    },
    updateOpening: (floorId, id, patch) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        const o = f?.openings.find((x) => x.id === id);
        if (o) Object.assign(o, patch);
      }),
    removeOpenings: (floorId, ids) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const set2 = new Set(ids);
        f.openings = f.openings.filter((x) => !set2.has(x.id));
      }),

    addItem: (floorId, item) => {
      const id = newId();
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.items.push({ ...item, id });
      });
      return id;
    },
    updateItem: (floorId, id, patch) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        const it = f?.items.find((x) => x.id === id);
        if (it) Object.assign(it, patch);
      }),
    removeItems: (floorId, ids) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const set2 = new Set(ids);
        f.items = f.items.filter((x) => !set2.has(x.id));
      }),
    duplicateItems: (floorId, ids) => {
      const newIds: Id[] = [];
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const set2 = new Set(ids);
        const clones = f.items
          .filter((x) => set2.has(x.id))
          .map((x) => {
            const nid = newId();
            newIds.push(nid);
            // x is an immer draft (Proxy) — snapshot to a plain object before cloning
            const clone: PlacedItem = structuredClone(current(x));
            clone.id = nid;
            clone.transform.position.x += 0.4;
            clone.transform.position.z += 0.4;
            return clone;
          });
        f.items.push(...clones);
      });
      return newIds;
    },

    addNote: (floorId, note) => {
      const id = newId();
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.notes.push({ ...note, id });
      });
      return id;
    },
    updateNote: (floorId, id, patch) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        const n = f?.notes.find((x) => x.id === id);
        if (n) Object.assign(n, patch);
      }),
    removeNotes: (floorId, ids) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const set2 = new Set(ids);
        f.notes = f.notes.filter((x) => !set2.has(x.id));
      }),

    addProjectNote: (type) => {
      const id = newId();
      edit((d) => {
        const order = d.projectNotes.length;
        d.projectNotes.push(
          type === 'checklist'
            ? { id, type, title: 'Checklist', items: [], order }
            : { id, type, title: 'Note', body: '', order },
        );
      });
      return id;
    },
    updateProjectNote: (id, patch) =>
      edit((d) => {
        const n = d.projectNotes.find((x) => x.id === id);
        if (n) Object.assign(n, patch);
      }),
    removeProjectNote: (id) =>
      edit((d) => {
        d.projectNotes = d.projectNotes.filter((x) => x.id !== id);
      }),
    addChecklistItem: (noteId, text) =>
      edit((d) => {
        const n = d.projectNotes.find((x) => x.id === noteId);
        if (n) {
          n.items = n.items ?? [];
          n.items.push({ id: newId(), text, done: false });
        }
      }),
    updateChecklistItem: (noteId, itemId, patch) =>
      edit((d) => {
        const n = d.projectNotes.find((x) => x.id === noteId);
        const it = n?.items?.find((x) => x.id === itemId);
        if (it) Object.assign(it, patch);
      }),
    removeChecklistItem: (noteId, itemId) =>
      edit((d) => {
        const n = d.projectNotes.find((x) => x.id === noteId);
        if (n?.items) n.items = n.items.filter((x) => x.id !== itemId);
      }),

    addMaterial: (mat) => {
      const id = mat.id ?? newId();
      edit((d) => {
        d.materials.push({ ...mat, id });
      });
      return id;
    },
    updateMaterial: (id, patch) =>
      edit((d) => {
        const mat = d.materials.find((x) => x.id === id);
        if (mat) Object.assign(mat, patch);
      }),

    addUploadedAsset: (asset) =>
      edit((d) => {
        d.uploadedAssets.push(asset);
      }),
    updateUploadedAsset: (id, patch) =>
      edit((d) => {
        const a = d.uploadedAssets.find((x) => x.id === id);
        if (a) Object.assign(a, patch);
      }),
    removeUploadedAsset: (id) =>
      edit((d) => {
        d.uploadedAssets = d.uploadedAssets.filter((x) => x.id !== id);
      }),

    upsertCustomObject: (obj) =>
      edit((d) => {
        const i = d.customObjects.findIndex((o) => o.id === obj.id);
        if (i >= 0) d.customObjects[i] = obj;
        else d.customObjects.push(obj);
      }),
    removeCustomObject: (id) =>
      edit((d) => {
        d.customObjects = d.customObjects.filter((o) => o.id !== id);
        for (const f of d.building.floors)
          f.items = f.items.filter((it) => !(it.source.kind === 'custom' && it.source.customObjectId === id));
      }),

    updateSite: (patch) => edit((d) => void Object.assign(d.site, patch)),
    addZone: (zone) => {
      const id = newId();
      edit((d) => void d.site.zones.push({ ...zone, id }));
      return id;
    },
    updateZone: (id, patch) =>
      edit((d) => {
        const z = d.site.zones.find((x) => x.id === id);
        if (z) Object.assign(z, patch);
      }),
    addFence: (fence) => {
      const id = newId();
      edit((d) => void d.site.fences.push({ ...fence, id }));
      return id;
    },
    updateFence: (id, patch) =>
      edit((d) => {
        const f = d.site.fences.find((x) => x.id === id);
        if (f) Object.assign(f, patch);
      }),
    removeSiteEntities: (ids) =>
      edit((d) => {
        const gone = new Set(ids);
        d.site.zones = d.site.zones.filter((z) => !gone.has(z.id));
        d.site.fences = d.site.fences.filter((f) => !gone.has(f.id));
      }),

    setViewpoints: (views) => edit((d) => void (d.viewpoints = views)),

    setFloorScan: (floorId, scan) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.scan = scan;
      }),

    setServices: (floorId, services) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.services = services;
      }),
    setStructure: (floorId, members) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (f) f.structure = members;
      }),
    setMarkings: (markings) => edit((d) => void (d.site.markings = markings)),
    setFilms: (films) => edit((d) => void (d.films = films)),
    setBuildingCode: (buildingCode) => setSettings({ buildingCode }),

    setUnits: (u) => setSettings({ units: u }),
    setGridSize: (n) => setSettings({ gridSize: n }),
    setSnap: (patch) => set((s) => ({ settings: { ...s.settings, snap: { ...s.settings.snap, ...patch } } })),
    setDefaultWall: (patch) =>
      set((s) => ({
        settings: {
          ...s.settings,
          ...(patch.thickness != null ? { defaultWallThickness: patch.thickness } : {}),
          ...(patch.height != null ? { defaultWallHeight: patch.height } : {}),
        },
      })),

    deleteEntities: (floorId, refs) =>
      edit((d) => {
        const f = floorOf(d, floorId);
        if (!f) return;
        const ofType = (t: EntityRef['type']) =>
          new Set(refs.filter((r) => r.type === t).map((r) => r.id));
        const wallIds = ofType('wall');
        if (wallIds.size) {
          f.walls = f.walls.filter((x) => !wallIds.has(x.id));
          f.openings = f.openings.filter((o) => !wallIds.has(o.hostWallId));
        }
        const openIds = ofType('opening');
        if (openIds.size) f.openings = f.openings.filter((x) => !openIds.has(x.id));
        const itemIds = ofType('item');
        if (itemIds.size) f.items = f.items.filter((x) => !itemIds.has(x.id));
        const noteIds = ofType('note');
        if (noteIds.size) f.notes = f.notes.filter((x) => !noteIds.has(x.id));
        const roomIds = ofType('room');
        if (roomIds.size) f.rooms = f.rooms.filter((x) => !roomIds.has(x.id));
        const pointIds = ofType('servicePoint');
        if (pointIds.size && f.services) {
          f.services.points = f.services.points.filter((x) => !pointIds.has(x.id));
          f.services.runs = f.services.runs.filter((r) => !(r.fromId && pointIds.has(r.fromId)) && !(r.toId && pointIds.has(r.toId)));
        }
        const memberIds = ofType('member');
        if (memberIds.size && f.structure) f.structure = f.structure.filter((x) => !memberIds.has(x.id));
        const markIds = ofType('marking');
        if (markIds.size && d.site.markings) d.site.markings = d.site.markings.filter((x) => !markIds.has(x.id));
      }),
  };
});

/** Convenience selector for the active floor (combines project + view stores at call sites). */
export function getFloor(doc: ProjectDoc, floorId: Id | null): Floor | undefined {
  if (!floorId) return doc.building.floors[0];
  return doc.building.floors.find((f) => f.id === floorId);
}
