# Architecture

## Data flow

`types/model.ts` is the contract. `state/projectStore` holds the document (with undo) and everything else
renders from it: `render2d` draws the plan, `render3d` the building, `export` the files. `persistence`
autosaves it to IndexedDB. Binary data (uploaded GLBs, textures, scans) sits in the `assetBlobs` store
and is referenced by id.

What a reload brings back, and where it is kept:

| What | Where | Code |
| --- | --- | --- |
| The project | IndexedDB `projects` | `persistence/autosave.ts` |
| Screen, storey, zoom, 3D camera, half-drawn wall, open object | localStorage | `persistence/workspace.ts`, `render3d/cameras/RememberCamera.tsx` |
| Unfinished plan import | IndexedDB `settings`, keys `planImport:*` | `planImport/saved.ts` |
| Half-finished walk, unfinished review with its corrections | IndexedDB `settings`, keys `scan:*` | `scan/saved/` |

Publishing replaces the script files. A page opened earlier reloads itself when it misses one (`lib/newVersion.ts`). For about a
minute after `npm run deploy` Cloudflare serves old and new files mixed: wait before testing the site.

## Module map

| Folder | Owns | Entry points |
| --- | --- | --- |
| `types/` | Data model | `model.ts` |
| `state/` | Stores: document, view, selection, settings | `projectStore.ts`, `viewStore.ts`, `selectionStore.ts` |
| `geometry/` | Pure maths, no three.js, unit-tested | `walls`, `rooms`, `openings`, `subdivide`, `snapping`, `collision` |
| `catalog/` | Material palette, furniture definitions, parametric builders | `materials.ts`, `defs/`, `registry.ts`, `placement.ts`, `builders/` |
| `render2d/` | Konva plan editor | `Canvas2D.tsx`, `layers/` |
| `render3d/` | Live 3D view | `Scene3D.tsx` |
| `render3d/materials/` | MaterialDef -> three material, textures, metric UVs | `index.ts` |
| `render3d/shell/` | Walls, floors, ceilings, trim, doors, windows | `buildShell.ts` (geometry), `BuildingShell.tsx` (view) |
| `render3d/items/` | Furniture: scanned models, builders, uploads, custom objects | `Items3D.tsx`, `buildItemObject.ts`, `thumbnails.ts`, `fixtures.ts` |
| `render3d/lighting/` | Sun, sky, light probes, fixtures, post effects | `Lighting.tsx` |
| `render3d/photo/` | Path-traced photo mode (WebGPU) | `PhotoView.tsx` |
| `render3d/edit/` | Selecting, moving and re-finishing in 3D | `EditLayer.tsx`, `finishes.ts` (what takes a material) |
| `render3d/cameras/` | Orbit, first-person, camera bridge | `cameraBridge.tsx` |
| `site/` | Outdoors: ground, zones, planting, fences, facade trim, roof (2D, 3D and panel). Plant species: `planting/plants.ts` | `Site3D.tsx`, `SiteLayer2D.tsx`, `SitePanel.tsx` |
| `structures/` | Buildings and sports grounds from templates, structural members, painted markings (2D, 3D, dialog, assistant tools) | `templates/`, `place.ts`, `Structure3D.tsx`, `StructureLayer2D.tsx` |
| `objects/` | Object Studio: modeller for custom furniture (map in `objects/README.md`) | `ObjectStudio.tsx`, `buildPart.ts` |
| `animation/` | Moving objects and films (three.js only in `FilmRunner`, `StageScene`, the movers) | `AnimationDriver.tsx`, `FilmBar.tsx`, `assistantTools.ts` |
| `scan/` | Phone scan capture, import, mesh -> plan | `ScanStudio.tsx`, `scanToPlan.ts` |
| `assistant/` | Claude in the app: panel, voice, conversation loop, and `tools/`, everything Claude can do | `AssistantDock.tsx`, `conversation.ts`, `tools/index.ts` |
| `connector/` | The same tools for Claude's own apps: browser side of the relay, Allow page | `connector.ts`, `AllowPage.tsx`, `protocol.ts` |
| `../worker/` | The relay on Cloudflare: OAuth, MCP, socket to the open tab. The only server code | `index.ts`, `relay.ts`, `grants.ts` |
| `services/` | Wiring, water, drains, air, heating: rules per country, planner, 2D/3D view, panel, assistant tools | `generate/index.ts` (`planServices`), `codes.ts`, `kinds.ts`, `edit.ts`, `report.ts`, `ServicesPanel.tsx` |
| `construction/` | Structure proposal and the construction drawing set (PDF) | `drawingSet.ts` (menu entry), `buildSet.ts` (sheet list), `sheets/`, `kit/`, `structure.ts`, `quantities.ts` |
| `planImport/` | Floor plan picture or PDF -> plan | `PlanImport.tsx` (`usePlanImport.start(file?)`), `analyse.ts` |
| `components/` | App chrome and panels | `shell/`, `panels/RightPanel.tsx`, `materials/`, `styles/`, `ui/` |
| `export/` | JSON, PDF, GLB | |
| `testbridge/` | `window.__floorplan` used by e2e and snapshots | `handlers.ts` |

## Contracts

- **Items.** An item sits at its transform on the floor, faces +Z, origin at footprint centre. `source.kind` is
  `catalog`, `uploaded` or `custom`. Material slots are named (`body`, `legs`, …) and overridden per item in `materialOverrides`.
- **Item objects.** `buildItemObject` makes the one three.js object used by the live view, the GLB export and the thumbnails.
  The group carries `userData.ref`, every mesh `userData.slot`.
- **Item height.** `catalog/placement.ts` `itemElevation` is the only place that works it out. `y = 0` always means "where it
  belongs": wall and ceiling items have their height baked in, small `surface` items rest on the furniture below them. Custom objects
  follow the same rule through `objects/bounds.ts` (`mountLift`, `surfaceHeightAt`).
- **Lamps.** `getFixture(item, …)` in `render3d/items/fixtures.ts` gives the light of a lamp, item-local: catalog lamps carry it in their
  definition, custom objects get it from parts with a glowing material (`objects/glow.ts`). `lighting/` renders it.
- **Light bake.** `lighting/probeBaker.ts` works out each room's indirect light once, with that room's own lamps, and again only when
  `sceneSignature` says the scene changed. Anything that changes merely because the viewer moves (the pool of real lamp lights,
  `lampPool.ts`; plant detail, `userData.lod`) must stay out of that signature, or walking recalculates the light on every step.
  `userData.skipBake` leaves out things too small or far to matter.
- **Mirrors.** Glass in the slot `mat.fixed.mirror` gets a true reflection in the live view (`lighting/mirrors.ts`), drawn only
  while it can be seen. Photo mode and exports use the plain mirror material.
- **Film look.** Tone mapping, contrast and highlight recovery have one set of numbers, `lighting/filmLook.ts`, used by the
  live view (`FrameLoop.tsx`) and photo mode (`photo/filmTone.ts`). Change both shaders together.
- **Wall faces.** `left` is the +perp side of start->end (`geometry/walls.ts`). Unset finish = automatic: room-facing sides
  get interior paint, the rest the site's facade material. A side that passes several rooms can have a finish per
  room: `Wall.stretches`. Always read with `finishOf` and write with `paintFace` from `geometry/wallFinishes.ts`.
- **Shell.** `buildShell(floor, options)` turns a storey into nodes of `{ ref, position, parts: [{ geometry, materialId, surface }] }`.
  The live view and the GLB export both draw those nodes, so change geometry there and nowhere else. How walls meet
  is solved once in `geometry/wallJoints.ts`; doors and windows get a frame-local builder (`doors.ts`, `windows.ts`).
- **Picking.** Tag the outermost object of an entity with `userData.ref = { type, id }`; an item's tagged object carries its
  transform directly, because dragging moves that object. Meshes with an editable finish have `userData.surface = 'left' | 'right' |
  'floor' | 'ceiling'`; `userData.slot` names an item's material slot, so painting hits that part.
- **Storeys.** `addFloor({ likeBelow })` copies the outer walls and windows (`geometry/outerShell.ts`). Stairs as tall as the
  storey cut a hole in the floor above; `geometry/stairwell.ts` `wellsOf` gives the holes to the shell, the site and the export.
- **Rooms** are found again after every wall edit; `geometry/reconcileRooms.ts` decides which old name and finish each one keeps.
- **Moving walls** goes through `geometry/moveWalls.ts`, so joined walls follow and doors, windows and paint stay in place.
- **Things on furniture** (`ridersOf` in `catalog/placement.ts`) come along when it moves: use `moveItems` from `itemActions.ts`.
- **Doors.** The 2D arc and the 3D leaf share one rule: hinges at the wall-start side, opening to `left`; `flipHinge` / `flipFacing`
  mirror it. For `roller` and `sectional` doors `flipFacing` means raised. Outside doors are drawn shut on the wall's centre line, inside doors ajar. An unset `style` picks one from the size (`geometry/openings.ts`).
- **Structures.** A template (`structures/templates/`) is pure: parameters in, a `Layout` out, put together from `structures/blocks/` (frame
  grid, hall, stands, racking, parking, sports markings). `place.ts` gives it ids and writes it to a project. Walls, rooms, items
  and zones it makes are ordinary ones. Templates never import three.js or a store.
- **Members and markings** are drawn merged: one mesh per material or colour. Such a mesh has `userData.refAt(faceIndex)` instead of `ref`, so
  picking still finds the single column. Footings are only drawn on the plan. Paint lies a few millimetres above whatever
  `surfaceUnder` finds and uses `decalMaterial`, so it never flickers.
- **Room height.** `geometry/roomHeight.ts`: a room is as high as its walls, so an office box in a 10 m hall has a 3 m ceiling. A room with the
  ceiling `OPEN_CEILING_ID` has none: the roof's underside shows, lined with the walls' inside finish.
- **Size of the site.** `structures/extent.ts` measures the project. Camera range, orbit distance, walking pace, shadow box, haze and
  background (`site/scale.ts`) all follow it; up to 70 m everything is as it was for houses.
- **Wood grain** follows U in every wood material, so builders only choose the grain axis.
- **Scene readiness.** `cameraBridge.ready` turns true when textures, models and light probes are done. Snapshots wait for it.
- **Viewpoints** are part of the project (`Project.viewpoints`), so they travel with the file.
- **Speed of the live view.** Most of a frame on built-in graphics goes into corner points, so finished geometry goes through
  `materials/shareCorners.ts`. `lighting/FrameLoop.tsx` lowers the quality while moving and refines the still picture over 16 frames;
  `shadowKeeper.ts` redraws only the shadows of lamps that changed; the light bake waits while the camera moves.
  `frameQueue.ts` allows three unfinished frames: when more pile up, the graphics driver blocks for seconds until all are drawn.
- **Speed of opening.** Things overlap: `items/prepareItems.ts` builds furniture in short slices while files load, and the shaders
  (`lighting/gettingReady.ts`), which take longest, start as soon as the sky is there. `LightProbes.tsx` uses the wait for them to upload
  textures and draw shadows; `idleWork.ts` takes more such work (picking trees, the still picture's effects).
  Light probes see `bakeStandIn.ts`, a few coarse meshes in average colours, not the scene; a material with a shader of its own that is an
  even surface from afar says so with `userData.evenFromAfar`. Switching from "Fast" keeps the bake if the project is the same.
- **GLB export** draws shell and items itself and lets `buildExportSite.tsx` render the site's own React parts off screen.
  Leaves and pebbles are left out and other instanced meshes become plain ones.
- **Photo mode** renders the same three.js scene as the live view. Mark helpers (gizmos, labels, catchers) with
  `userData.helper = true` and it skips them. `photoScene.ts` makes the tracer's copy (only plants in view, leaves that let
  light through), `lightSampling.ts` aims at windows and lamps, `grainFilter.ts` removes the grain. Leaf materials carry
  `userData.translucent`; meshes that swap geometry with distance carry `userData.lod`, so that is not taken for an edit.

## Animation (`animation`)

Everything that moves is data in the project (`CustomObject.animation`, `Project.films`), never generated code.

- **Frame order.** `AnimationDriver` runs before `FrameLoop` draws: first the film sets camera, hour and stage, then every mover
  (`objects/movers.ts`) advances. Nothing goes through React per frame. Video capture reads the canvas after the draw.
- **Objects.** `objects/timing.ts` and `pose.ts` are the maths; `ObjectMover` applies them to the parts already built. Its root carries
  `userData.animated`, so `sceneSignature` reads it at rest and a turning fan does not restart the light bake. Doors are movers too:
  `buildShell` keeps leaves apart from their frames in `ShellNode.leaves` (`MovingLeaf.tsx`).
- **Films.** `films/readyMade.ts` makes films from the project with the shots in `films/shots.ts`; `path.ts` turns a shot and a time into a
  camera, `plan.ts` finds ways through doors and clear of furniture. A film never edits the project: hour and garden pass through
  `useFilmSite`, and `StageScene` moves and hides what is on screen and puts it back.
- **Building up.** `films/stages.ts` gives the order. Objects are recognised by `userData.ref` or `userData.stage`: tag new outdoor or roof parts.
- **Light during a film.** `lightingState.hold` keeps the bake while the sun or the stage changes; `roomUniforms.fpIndoorLevel` dims it with the sky.
- **Video.** `films/video/` encodes with WebCodecs at a steady 30 frames a second (MP4, else WebM) and falls back to `MediaRecorder`.

Look at one with `node scripts/film-sheet.mjs --film building --out shots/x.png`, or at moving things with `--live 2`.

## Scan to plan (`scan`)

`scanToPlan.ts` runs the steps in `convert/` (levels, wall faces, walls, openings, furniture, finishes) and gives a draft that the
review screen edits. `review/createPlan.ts` writes it into the project as one undo step; `completeRooms.ts` adds what a scan never
holds (lamps, curtains, rug, chairs). 
`saved/` keeps the walk and the review until the plan is created. `walkSaver.ts` stores the recorder every few seconds; new
state in `ScanRecorder` or `DepthFusion` must be added to their `save` / `restore`. A new AR session has new axes, so a continued
walk first runs `capture/relocate.ts`, which finds the phone in the saved surface and refuses to guess where a room looks alike from two
sides. Until then nothing is added to the scan (`recorder.finding`).

`testing/` has simulated walks; `accuracy.test.ts` states the errors we accept, in metres.

## Services and construction drawings (`services`, `construction`)

- `planServices(project)` is pure and deterministic. It plans all storeys together, since stacks, risers and the board serve
  all of them. Points without `auto` were placed or moved by hand and survive planning again; circuits and runs are derived anew.
- Heights, cable, pipe and air figures live in `services/codes.ts`, one record per building code. A kind of point (symbol,
  usual height, on a wall or not) is one entry in `services/kinds.ts`; its 3D body is in `BODIES` in `Services3D.tsx`.
- Hand edits go through `services/edit.ts` (`editServices`): snap, join a circuit, route again, one undo step.
- `Services3D` is an unlit x-ray made of helpers, so photo mode, exports, picking and the light bake skip it.
- Drawings: `buildSet.ts` collects sheets from `sheets/*`; each draws in paper millimetres through `kit/pen.ts` at a
  standard scale. Labels go through `Labels` in `kit/paper.ts`, which keeps them apart. jsPDF loads only on export.
- Without `Floor.structure` the drawings contain a proposal from `structure.ts`; it is saved only from the Services panel.
- To add a sheet: return it from a file in `sheets/`, add it in `buildSet.ts`, then look at the rendered page.

## Floor plan files to plan (`planImport`)

`runImport.ts` opens the file, `readSheet.ts` turns each page into a `Sheet` (draft, room names, scale, picture), the screens in `ui/`
correct it with the scan's `PlanEditor` and `draftOps`, and `createStoreys.ts` writes all sheets as one undo step.

- `analyse.ts` runs in a worker: `detect/ink` (paper or ink), `detect/straighten` (tilt, sheet seen at an angle), `detect/findPlan`
  (thick bars and pairs of lines -> walls -> gaps -> doors and windows). One pass finds horizontal walls; the same code on the transposed
  picture finds vertical ones. Slanted walls are not found.
- A PDF with line work is not photographed: `pdf/pageLines.ts` reads its lines and text, draws them without hatching at a known size, and
  `pdf/readScale.ts` finds the scale by matching written lengths to the lines beside them. `scale.trusted` false means the person is asked.
- `improve.ts` merges what Claude read. Measured walls never move: Claude's points only say which wall or room it means.
- The review components get their store from `DraftEditingContext` (`scan/review/editing.ts`); the default is the scan.
- `testing/` draws plans with known sizes in several styles, as pictures, photos and PDFs; `accuracy.test.ts` states the errors we accept, in cm.

## Editing in 3D (`render3d/edit`)

`EditLayer` wraps the scene. `useEditPointer` turns pointer events into picks (`pick.ts`) and gestures (`sessions.ts`).
A gesture moves the three.js object while dragging and writes the store once at the end, so it is one undo step.
Snapping and overlap maths are in `placement.ts` (pure, tested). `editStore.ts` is shared with the panels and must not import three.js.
Doors and windows slide on their wall as an `OpeningPreview`; the wall is rebuilt on release.
`Cutaway` leaves out outer walls between a raised camera and the rooms, only during the main camera's render.

## Editing on the plan (`render2d`)

`planPlacement.ts` decides where furniture lands, with the snapping rules of the 3D view. `dragging.ts` says what can be
dragged (on touch screens only what is selected). `usePanZoom.ts` has wheel, middle button and touch gestures.

## Claude (`assistant`, `connector`, `worker`)

One list of tools, `assistant/tools/index.ts`, serves both ways in:

| Way in | Who pays | Path |
| --- | --- | --- |
| Panel in the app | The user's own API key, kept in their browser | `AssistantPanel` -> `conversation.ts` -> api.anthropic.com |
| Claude's apps (any plan) | Their Claude subscription | Claude -> `/mcp` (Worker) -> `Relay` (one Durable Object per browser) -> socket -> `connector.ts` in the open tab |

- Third-party sites may not sign people in with their Claude plan; the connector is the supported way to use one. Don't work around that.
- A tool works on the open project through the normal store actions, checks its input with zod (`defineTool`), returns little, and throws a
  sentence that says what to do instead. Modules outside add theirs in `<folder>/assistantTools.ts`.
- `state/historyStep.ts` makes one undo step of a request, however many tools it took. What the user edits meanwhile stays separate.
- The conversation is only ever added to: Claude's thinking is bound to what came before. A failed request is cut off the end.
- The system prompt and the tool list are cached by the API. Put nothing in them that changes; the current screen and selection go in `situation()`.
- The relay stores hashes of tokens and the tool list, never project data. Permissions go only to Claude's own callback address or a program on
  the same computer (`redirectHost`). The browser proves itself with a secret in localStorage; the relay knows only its hash.
- `node scripts/connector-check.mjs` (after a build) plays Claude against the real Worker on this computer; `--url` checks a published site.
- `public/_headers` has a strict Content-Security-Policy. The dev server doesn't send it: after adding a new kind
  of resource, build and run its browser tests through `node scripts/on-worker.mjs`.

## Interface

Colours are tokens in `index.css`: use `bg-panel`, `bg-field`, `border-line`, `text-muted`, `bg-accent` and skip `dark:`.
Build forms from `components/ui`. The open side-panel tab lives in `components/panels/panelStore.ts`.

## How do I add…

- **something Claude can do**: a `defineTool` in `assistant/tools/`, or in your folder's `assistantTools.ts`; append it to the list.
- **a design style**: append to `components/styles/designStyles.ts`.
- **a texture**: add `public/assets/textures/<set>/{diff,nor,rough}.jpg`, run `node scripts/make-swatches.mjs`, add an entry in `catalog/materials.ts`.
- **a plan symbol**: add a drawing and a rule in `render2d/symbols/itemSymbol.ts`; it also serves as the catalog fallback picture.
- **a property**: edit the entity's file in `components/panels/properties/`.
- **something you can do to an item**: add it to `components/panels/itemActions.ts`, then bind it in `useKeyboardShortcuts.ts` or `SelectionBar.tsx`.

**A ready-made structure**
1. Add a `Template` to a file in `structures/templates/` and to the list in its `index.ts`; the dialog and the assistant take it from there.
   `templates.test.ts` runs over all of them.
2. Look at it: `node scripts/template-project.mjs my-id` writes `shots/templates/my-id.json`; pass that to `snap.mjs --project`, with `--roof`.
3. Save its picture as `public/assets/templates/<id>.webp` (400 × 250).

**A furniture item**
1. From a scan: put the glTF under `public/assets/models/<name>/` and add a `scanned(...)` line to the matching `catalog/defs/*.ts`.
   `slots` rules split its single mesh into parts that can be refinished.
2. Generated: write a builder in `catalog/builders/<category>.ts` using `kit.ts` and `shapes.ts`, export it in that file's
   `...Builders` object, and add a `built(...)` line to the defs.
3. Look at it: `node scripts/catalog-sheet.mjs --ids my.item --turn 0,2.6 --out shots/x.png`. Add `--set body=mat.fabric.blue` to try a finish.
4. Save its thumbnail: `node scripts/catalog-sheet.mjs --ids my.item --write`.

Never rename or remove a catalog id: saved projects refer to it.

**A material.** Add a line to `catalog/materials.ts`. Greyscale texture sets are made by `scripts/make-textures.py`.
