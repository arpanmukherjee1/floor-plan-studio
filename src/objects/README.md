# Object Studio

| Folder / file | Job |
| --- | --- |
| `buildPart.ts` | `CustomPart` -> three geometry. The pipeline is described at the top |
| `geometry/` | Pure maths behind it: `shapes`, `profile` (outlines), `cage` + `cageOps` (mesh editing), `deform`, `triangulate` (UVs, normals), `cageShapes` (cushion, tube, leaf), `toMesh` |
| `model/` | `partFactory` (new parts, presets), `partOps` (mirror, array, align) |
| `templates/` | Starter furniture. Add a function and list it in `index.ts` |
| `state/` | `studioStore` = what is selected and which tool; `objectActions` = every change to the document |
| `viewport/` | 3D view: lighting, camera, part gizmo, mesh cage editor |
| `panels/` | 2D interface |
| `materials/` | Picker and `MaterialEditor` (reusable: `{ materialId, onChange? }`), texture upload |
| `preview/` | Off-screen pictures for swatches and thumbnails |
| `io/` | JSON and GLB in and out |

Good to know

- The object being edited is the one in the project document, not a draft. Undo, autosave and placed copies follow each edit.
- Storage tricks inside the existing data model: a two-vertex face in `mesh.faces` is a sharp edge; a profile point stored twice is a corner. Read and write them through `cageOf` / `storeCage` and `decodeProfile` / `encodeProfile`.
- Texture U runs along the part's longest side, so wood grain follows it. `textureOffset` varies the start per wooden part.
- Lengths in the studio are shown in cm or inches.
