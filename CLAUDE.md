# Floor Plan Studio

Local-first web studio for interiors and exteriors: 2D plan editor, realistic 3D walkthrough, path-traced
photo renders, a custom object modeller, phone scans and floor plan files turned into editable plans, construction drawings,
films, and Claude as an assistant (own key) or connector (`worker/`).
React 19, TypeScript, Vite, Konva (2D), three.js / react-three-fiber (3D), zustand, IndexedDB.

Read `docs/ARCHITECTURE.md` before changing anything that spans folders. It has the module map, the
contracts between modules and "how do I add…" recipes.

## Commands

| Task | Command |
| --- | --- |
| Dev server | `npm run dev` |
| Typecheck / unit tests | `npx tsc -b` / `npx vitest run` |
| End-to-end tests | `node scripts/gpu-lock.mjs npx playwright test [file]` |
| Look at the result | `node scripts/snap.mjs --out shots/x.png --cam 1,1.6,1:4,1.1,5.5` (options at the top of the file) |
| Look at furniture | `node scripts/catalog-sheet.mjs --ids sofa.3seat,vase --out shots/x.png` (also writes thumbnails) |
| Look at a film | `node scripts/film-sheet.mjs --film building --out shots/x.png` (also `--live` for moving objects) |
| Connector end to end | `node scripts/connector-check.mjs` after a build; `--url https://…` for a published site |
| Browser tests with the site's real headers | `node scripts/on-worker.mjs node scripts/gpu-lock.mjs npx playwright test plan-import` after a build |
| Publish (ask first) | `npm run deploy` (Cloudflare; `public/_headers` sets caching and camera rights) |

Second checkout or parallel agent: set `FP_PORT` to a free port first.

## Rules that aren't obvious from the code

- Units are metres. Plan `(x, y)` is world `(x, 0, y)`, +Y up. Furniture faces local **+Z**. Plan rotation `r` is world `rotation.y = -r`.
- Every visible surface gets its material from `render3d/materials` (`getMaterial` / `SurfaceMaterial`) and its geometry has **UVs in metres** (`metricBoxUV`). Never hand-build materials elsewhere, never mutate a shared one.
- Document edits go through `state/projectStore.ts` actions so undo works; wrap drags in `beginHistoryGroup` / `endHistoryGroup`. Never `structuredClone` an immer draft.
- three.js must stay out of the first bundle: anything importing `three` is reached through `lazy()` / `import()`.
- Changing the saved shape means: `types/model.ts`, `validation/projectSchema.ts`, `SCHEMA_VERSION` and a new `persistence/migrations/vN.ts`.
- Assets are bundled under `public/assets` (CC0, Poly Haven). No runtime CDN fetches: the app works offline.
- The site has a strict Content-Security-Policy (`public/_headers`) that the dev server does not send.
- What Claude can do is one list, `assistant/tools/index.ts`. Change nothing in the project from a tool except through store actions.
- UI elements floating over the 3D view carry `data-ui-overlay` so snapshots can hide them.
- Judge visual work by looking at snapshots, not by reading code. "Done" needs unit tests, the Playwright suite and a look at the images.
