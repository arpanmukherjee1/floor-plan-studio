# Floor Plan Studio

Design buildings and gardens in the browser: draw a plan, upload one, scan a room with a phone, or tell Claude what you want.
Furnish it, walk through it in realistic 3D, render photos and films, and print construction drawings. Projects stay in
your browser; there is no account.

## What it does

- **Plan**: walls with snapping, automatic rooms, doors and windows, furniture, several storeys, metric or imperial.
- **Upload a plan**: a PDF, picture or photo of a floor plan becomes editable walls, doors, windows and rooms, one storey per page.
- **Any structure**: warehouse, school, stadium, pitches, car parks and more from templates with your own sizes.
- **Construction**: wiring, water, drains, air and heating planned by European, Indian or US rules, and a set of construction drawings
  (plans, elevations, sections, details, schedules, quantities) as a PDF. They are drafts: a qualified engineer has to check and sign them.
- **Ask Claude**: build a whole home or make a small change by typing, talking, or attaching a file. One undo per request.
- **3D**: walk or orbit in a lit, textured house. Move furniture, repaint walls and floors, add doors and windows right there.
- **Photo**: path-traced pictures of the same scene, up to 4K. Needs a browser with WebGPU.
- **Films**: fly-through, how it's built, day to night, inside the walls, or your own shots; saved as a video.
- **Objects**: model your own furniture from soft or hard parts, with your own photo textures, seams, light and movement.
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

## Using Claude

- **With a Claude plan** (Pro, Max and others): in Claude, open Customize, Connectors, Add custom connector, and paste `https://<your site>/mcp`.
  Press Connect, then Allow. Claude then works on the project open in that browser, while its tab is open. Works on the published site only.
- **Chat in the app**: press Ask Claude and paste an API key from the Claude Console. Max, Ultra and Team plans include monthly API credit for
  this, claimed in Claude under Settings, Billing. It is kept in your browser and sent to Anthropic only.

Nothing is sent to Claude unless you use one of these. Voice input uses the browser's own speech service.

## Limits to know about

- Plan upload finds straight walls only, not slanted or curved ones. The size is a guess when the drawing gives no scale: check it.
- Large halls and stadiums run less smoothly than a house on a laptop with integrated graphics.

- Scanning live on a phone needs Chrome on an Android phone with ARCore depth, and the app served over https. It has been
  tested with simulated scans only, not on a real phone.
- The first 3D view of a furnished house takes 15 to 20 seconds on a laptop with integrated graphics, and the light keeps improving for
  about 15 more. A photo takes minutes there.
- Projects are stored in the browser. Use **Save project file** for a backup.

## Putting it online

Static files plus one small Worker (`worker/`), which connects Claude's apps to the open tab and stores no project data. `npm run deploy`
builds and uploads both to Cloudflare with the account wrangler is logged in to.
Projects and scans stay in the visitor's browser, so every device and every address has its own.

## Working on the code

`CLAUDE.md` has the commands and rules, `docs/ARCHITECTURE.md` the module map, the contracts and "how do I add…" recipes.
Models and textures are CC0 from [Poly Haven](https://polyhaven.com).
