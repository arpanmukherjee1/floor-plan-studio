# Object Studio

| Folder / file | Job |
| --- | --- |
| `buildPart.ts` | `CustomPart` -> three geometry. The pipeline is described at the top |
| `geometry/` | Pure maths behind it: `shapes`, `profile` (outlines), `cage` + `cageOps` (mesh editing), `deform`, `triangulate` (UVs, normals), `cageShapes` (cushion, tube, leaf), `piping`, `wrinkle`, `toMesh` |
| `glow.ts` | Light a placed object gives off, from the glow of its materials |
| `model/` | `partFactory` (new parts, presets), `partOps` (mirror, array, align, copy names, groups), `snapParts` (lining up while dragging) |
| `templates/` | Starter furniture. Add a function, list it in `index.ts`, then run `node scripts/template-pictures.mjs <id>` |
| `state/` | `studioStore` = what is selected and which tool; `objectActions` = every change to the document |
| `viewport/` | 3D view: lighting, camera, part gizmo, mesh cage editor |
| `panels/` | 2D interface |
| `materials/` | Picker and `MaterialEditor` (reusable: `{ materialId, onChange? }`), texture upload, `pictures.ts` (relief from a photo) |
| `preview/` | Off-screen pictures for swatches and thumbnails |
| `io/` | JSON and GLB in and out |

Good to know

- The object being edited is the one in the project document, not a draft. Undo, autosave and placed copies follow each edit.
- Storage tricks inside the existing data model: a two-vertex face in `mesh.faces` is a sharp edge; a profile point stored twice is a corner. Read and write them through `cageOf` / `storeCage` and `decodeProfile` / `encodeProfile`.
- Texture U runs along the part's longest side, so wood grain follows it. `textureOffset` varies the start per wooden part.
- Lengths in the studio are shown in cm or inches.
- A group is just a shared `group` name on parts. Clicks select the group, a double click the part inside it.
- `part.texture` places the texture on one part; tile size and rotation in the material apply wherever it is used.
- Objects are modelled standing on y = 0. `mountLift` (bounds.ts) raises wall and ceiling objects to where they hang.
