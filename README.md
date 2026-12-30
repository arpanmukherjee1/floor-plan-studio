# Floor Plan Studio

Design interiors and gardens in the browser: draw a plan or scan a room with a phone, furnish it, walk through it in
realistic 3D and render photos. Everything stays on your computer; there is no account and no server.

## What it does

- **Plan**: walls with snapping, automatic rooms, doors and windows, furniture, several storeys, metric or imperial.
- **3D**: walk or orbit in a lit, textured house. Move furniture, repaint walls and floors, add doors and windows right there.
- **Photo**: path-traced pictures of the same scene, up to 4K. Needs a browser with WebGPU.
- **Objects**: model your own furniture from soft or hard parts, with your own photo textures, seams, and parts that give light.
- **Scan**: walk around a room with an Android phone, or import a LiDAR scan (GLB) from an iPhone app, and get an editable plan.
- **Site**: lawn, beds with a choice of plants, paving, deck, pool, fences, facade and roof, with ready-made gardens.
- **Styles**: restyle the whole home in one step.
- **Picks up where you left off**: reload or close the tab and the plan, the view and an unfinished scan are still there.
- **Export**: project file (JSON), printable plan (PDF), 3D model (GLB).

## Start

```bash
npm install
npm run dev                       # http://localhost:5173
npx playwright install chromium   # only for the end-to-end tests
```

Choose **Open sample home** to see a furnished house.

## Limits to know about

- Scanning live on a phone needs Chrome on an Android phone with ARCore depth, and the app served over https. It has been
  tested with simulated scans only, not on a real phone.
- The first 3D view of a furnished house takes 15 to 20 seconds on a laptop with integrated graphics, and the light keeps improving for
  about 15 more. A photo takes minutes there.
- Projects are stored in the browser. Use **Save project file** for a backup.

## Putting it online

It is a static site. `npm run deploy` builds it and uploads it to Cloudflare with the account wrangler is logged in to.
Projects and scans stay in the visitor's browser, so every device and every address has its own.

## Working on the code

`CLAUDE.md` has the commands and rules, `docs/ARCHITECTURE.md` the module map, the contracts and "how do I add…" recipes.
Models and textures are CC0 from [Poly Haven](https://polyhaven.com).
