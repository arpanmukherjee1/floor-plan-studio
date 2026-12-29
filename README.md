# Floor Plan Studio

A web-based **floor-plan designer** with a **3D walkthrough**. Draw walls and rooms in a 2D editor,
furnish from a built-in catalog (or your own uploaded 3D models), then walk through the result in 3D —
in first person or doll-house orbit. Take notes in both modes. Everything is stored **locally** in your
browser and can be exported to JSON, a printable PDF, or a GLB 3D model.

Built with **React 19 + TypeScript + Vite 8**, **Konva** for the 2D editor, **Three.js / react-three-fiber**
for 3D, **Zustand** for state, and **IndexedDB** for local-first persistence.

## Features

- **2D editor** — draw walls with smart snapping (endpoint / on-wall / angle / grid), automatic room
  detection with live area, doors & windows that cut into walls, furniture placement, multi-select,
  move/rotate/duplicate, undo/redo, and live dimensions. Metric ⇄ imperial toggle.
- **3D walkthrough** — first-person navigation (WASD + mouse-look) with wall collision, plus an
  orbit/doll-house camera. Quality toggle between **Realistic** (PBR materials, soft shadows) and
  **Fast** (flat shading).
- **Multi-floor** buildings — add levels, switch between them, stack them in 3D.
- **Asset catalog** — dozens of parametric items across seating, tables, beds, storage, kitchen,
  appliances, bathroom, office, lighting, outdoor, decor, and structural categories. Some expose
  size parameters. **Upload your own .glb / .gltf** models too.
- **Notes** — drop pinned markers (clickable in both 2D and 3D) and keep a project notes panel with
  free text and checklists.
- **Materials** — per-room floor/ceiling and per-item material overrides.
- **Local-first** — autosaves to IndexedDB and restores on reload. No account, no server.
- **Export** — full project as JSON (re-importable), a printable **PDF** sheet (plan + dimensions +
  title block + scale bar), and the 3D scene as **GLB**.

## Quick start

```bash
npm install
npx playwright install chromium   # for the e2e tests
npm run dev                       # http://localhost:5173
```

Open the app and click **Open sample apartment**, or pick the **Wall** tool and start drawing.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck (`tsc -b`) + production build |
| `npm run preview` | Serve the production build |
| `npm run test` | Unit tests (Vitest) — geometry, units, persistence |
| `npm run test:e2e` | End-to-end tests (Playwright, Chromium) |

## Keyboard shortcuts

`V` select · `W` walls · `D` door · `N` window · `P` note · `H` pan · `R`/`Shift+R` rotate item ·
`Delete` remove · `Esc` cancel · `Ctrl/⌘+Z` undo · `Ctrl/⌘+Shift+Z` redo · `Ctrl/⌘+C`/`V` copy/paste ·
`Ctrl/⌘+D` duplicate · `?` shortcut help. In 3D: click to look, `WASD` to move.

## Architecture

```
src/
  types/model.ts        data model (the contract) — meters; plan (x,y) → world (x,0,y)
  state/                zustand stores: projectStore (doc + undo/redo), viewStore, selectionStore, settingsStore
  persistence/          Repository interface + IndexedDB impl + autosave + migrations
  geometry/             pure, unit-tested: snapping, walls, rooms (auto-detect), openings, collision, units, buildScene
  catalog/              materials, parametric item defs + 3D builders
  render2d/             Konva editor (Canvas2D + layers + tools)
  render3d/             react-three-fiber scene (walls/rooms/openings/items/notes, cameras, materials)
  components/           shell (top bar, toolbar, controls) + panels (catalog, properties, notes)
  export/               JSON / PDF (jsPDF) / GLB (GLTFExporter)
e2e/                    Playwright specs (drive the app via window.__floorplan + data-testid)
```

State is split so undo/redo only tracks the document; settings and auto-detected rooms are non-history
edits, and drags are grouped into single undo steps. The persistence layer is behind a `Repository`
interface so a backend could be added without touching the UI.

## Testing

Unit tests cover the pure geometry/units/persistence logic. End-to-end Playwright tests drive the real
app in Chromium — wall drawing, rooms/openings/furniture, undo/redo, reload persistence, the 3D
walkthrough (including collision), notes, catalog uploads, and all three exports — asserting against the
live store state via a small debug bridge plus `data-testid` hooks.

## Notes & limitations

- Built-in furniture is procedural (built from primitives), so the catalog ships without large model
  files; upload GLBs for higher-fidelity pieces.
- Uploaded-model bytes live in IndexedDB; very large models count against browser storage quota.
