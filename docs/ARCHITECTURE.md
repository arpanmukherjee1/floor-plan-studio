# Architecture

## Data flow

`types/model.ts` is the contract. `state/projectStore` holds the document (with undo) and everything else
renders from it: `render2d` draws the plan, `render3d` the building, `export` the files. `persistence`
autosaves it to IndexedDB. Binary data (uploaded GLBs, textures, scans) sits in the `assetBlobs` store
and is referenced by id.

## Module map

| Folder | Owns | Entry points |
| --- | --- | --- |
| `types/` | Data model | `model.ts` |
| `state/` | Stores: document, view, selection, settings | `projectStore.ts`, `viewStore.ts`, `selectionStore.ts` |
| `geometry/` | Pure maths, no three.js, unit-tested | `walls`, `rooms`, `openings`, `subdivide`, `snapping`, `collision` |
| `catalog/` | Material palette, furniture definitions, parametric builders | `materials.ts`, `defs.ts`, `registry.ts`, `builders/` |
| `render2d/` | Konva plan editor | `Canvas2D.tsx`, `layers/` |
| `render3d/` | Live 3D view | `Scene3D.tsx` |
| `render3d/materials/` | MaterialDef -> three material, textures, metric UVs | `index.ts` |
| `render3d/shell/` | Walls, floors, ceilings, trim, doors, windows | `BuildingShell.tsx` |
| `render3d/items/` | Furniture: scanned models, builders, uploads, custom objects | `Items3D.tsx` |
| `render3d/lighting/` | Sun, sky, light probes, fixtures, post effects | `Lighting.tsx` |
| `render3d/photo/` | Path-traced photo mode (WebGPU) | `PhotoView.tsx` |
| `render3d/edit/` | Selecting, moving and re-finishing in 3D | `EditLayer.tsx`, `finishes.ts` (what takes a material) |
| `render3d/cameras/` | Orbit, first-person, camera bridge | `cameraBridge.tsx` |
| `site/` | Outdoors: ground, zones, fences, roof (2D, 3D and panel) | `Site3D.tsx`, `SiteLayer2D.tsx`, `SitePanel.tsx` |
| `objects/` | Object Studio: modeller for custom furniture | `ObjectStudio.tsx`, `buildPart.ts` |
| `scan/` | Phone scan capture, import, mesh -> plan | `ScanStudio.tsx`, `scanToPlan.ts` |
| `components/` | App chrome and panels | `shell/`, `panels/RightPanel.tsx`, `materials/`, `styles/`, `ui/` |
| `export/` | JSON, PDF, GLB | |
| `testbridge/` | `window.__floorplan` used by e2e and snapshots | `handlers.ts` |

## Contracts

- **Items.** An item sits at its transform on the floor, faces +Z, origin at footprint centre. `source.kind` is
  `catalog`, `uploaded` or `custom`. Material slots are named (`body`, `legs`, …) and overridden per item in `materialOverrides`.
- **Wall faces.** `left` is the +perp side of start->end (`geometry/walls.ts`). Unset finish = automatic: room-facing sides
  get interior paint, the rest the site's facade material.
- **Scene readiness.** `cameraBridge.ready` turns true when textures, models and light probes are done. Snapshots wait for it.
- **Photo mode** renders the same three.js scene as the live view. Mark helpers (gizmos, labels, catchers) with
  `userData.helper = true` and it skips them.
- **Picking in 3D.** Tag the outermost object of an entity with `userData.ref = {type, id}`; tag wall faces, floors and
  ceilings with `userData.surface` (`left`, `right`, `floor`, `ceiling`). Optional `userData.slot` names an item's material
  slot, so painting hits that part. An item's tagged object must carry its transform directly: dragging moves that object.

## Editing in 3D (`render3d/edit`)

`EditLayer` wraps the scene. `useEditPointer` turns pointer events into picks (`pick.ts`) and gestures (`sessions.ts`).
A gesture moves the three.js object while dragging and writes the store once at the end, so it is one undo step.
Snapping and overlap maths are in `placement.ts` (pure, tested). `editStore.ts` is shared with the panels and must not import three.js.
`Cutaway` leaves out outer walls between a raised camera and the rooms, only during the main camera's render.

## Interface

Colours are tokens in `index.css`: use `bg-panel`, `bg-field`, `border-line`, `text-muted`, `bg-accent` and skip `dark:`.
Build forms from `components/ui`. The open side-panel tab lives in `components/panels/panelStore.ts`.

## How do I add…

- **a design style**: append to `components/styles/designStyles.ts`.
- **a texture**: add `public/assets/textures/<set>/{diff,nor,rough}.jpg`, run `node scripts/make-swatches.mjs`, add an entry in `catalog/materials.ts`.
- **a plan symbol**: add a drawing and a rule in `render2d/symbols/itemSymbol.ts`; it also serves as the catalog fallback picture.
- **a property**: edit the entity's file in `components/panels/properties/`.
- **something you can do to an item**: add it to `components/panels/itemActions.ts`, then bind it in `useKeyboardShortcuts.ts` or `SelectionBar.tsx`.
