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
| `render3d/shell/` | Walls, floors, ceilings, trim, doors, windows | `buildShell.ts` (geometry), `BuildingShell.tsx` (view) |
| `render3d/items/` | Furniture: scanned models, builders, uploads, custom objects | `Items3D.tsx` |
| `render3d/lighting/` | Sun, sky, light probes, fixtures, post effects | `Lighting.tsx` |
| `render3d/photo/` | Path-traced photo mode (WebGPU) | `PhotoView.tsx` |
| `render3d/edit/` | Selecting, moving and re-finishing in 3D | `EditLayer.tsx` |
| `render3d/cameras/` | Orbit, first-person, camera bridge | `cameraBridge.tsx` |
| `site/` | Outdoors: ground, zones, fences, roof (2D, 3D and panel) | `Site3D.tsx`, `SiteLayer2D.tsx`, `SitePanel.tsx` |
| `objects/` | Object Studio: modeller for custom furniture | `ObjectStudio.tsx`, `buildPart.ts` |
| `scan/` | Phone scan capture, import, mesh -> plan | `ScanStudio.tsx`, `scanToPlan.ts` |
| `components/` | App chrome and panels | `shell/`, `panels/` |
| `export/` | JSON, PDF, GLB | |
| `testbridge/` | `window.__floorplan` used by e2e and snapshots | `handlers.ts` |

## Contracts

- **Items.** An item sits at its transform on the floor, faces +Z, origin at footprint centre. `source.kind` is
  `catalog`, `uploaded` or `custom`. Material slots are named (`body`, `legs`, …) and overridden per item in `materialOverrides`.
- **Wall faces.** `left` is the +perp side of start->end (`geometry/walls.ts`). Unset finish = automatic: room-facing sides
  get interior paint, the rest the site's facade material.
- **Shell.** `buildShell(floor, options)` turns a storey into nodes of `{ ref, position, parts: [{ geometry, materialId, surface }] }`.
  The live view and the GLB export both draw those nodes, so change geometry there and nowhere else. How walls meet
  is solved once in `geometry/wallJoints.ts`; doors and windows get a frame-local builder (`doors.ts`, `windows.ts`).
- **Picking.** A shell group has `userData.ref = { type: 'wall' | 'room' | 'opening', id }`; its meshes have
  `userData.surface = 'left' | 'right' | 'floor' | 'ceiling'` when they carry an editable finish.
- **Doors.** The 2D arc and the 3D leaf share one rule: hinges at the wall-start side, opening to `left`; `flipHinge` / `flipFacing`
  mirror it. Outside doors are drawn shut, inside doors ajar. An unset `style` picks one from the size (`geometry/openings.ts`).
- **Wood grain** follows U in every wood material, so builders only choose the grain axis.
- **Scene readiness.** `cameraBridge.ready` turns true when textures, models and light probes are done. Snapshots wait for it.
- **Photo mode** renders the same three.js scene as the live view. Mark helpers (gizmos, labels, catchers) with
  `userData.helper = true` and it skips them.
