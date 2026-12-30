// Writes structure templates as project files, to look at with snap.mjs.
//
//   node scripts/template-project.mjs warehouse football:rows=12,roof=false     -> shots/templates/<id>.json
//   node scripts/template-project.mjs                                           all of them at their usual size
import fs from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { TEMPLATES, findTemplate, buildTemplate } = await vite.ssrLoadModule('/src/structures/templates/index.ts');
  const { projectFrom } = await vite.ssrLoadModule('/src/structures/place.ts');
  fs.mkdirSync('shots/templates', { recursive: true });
  const wanted = process.argv.slice(2);
  for (const arg of wanted.length ? wanted : TEMPLATES.map((t) => t.id)) {
    const [id, params = ''] = arg.split(':');
    const t = findTemplate(id);
    if (!t) throw new Error(`No template "${id}". There are: ${TEMPLATES.map((x) => x.id).join(' ')}`);
    const values = Object.fromEntries(params.split(',').filter(Boolean).map((p) => p.split('=')).map(([k, v]) => [k, v === 'true' ? true : v === 'false' ? false : Number.isNaN(Number(v)) ? v : Number(v)]));
    const p = projectFrom(buildTemplate(t, values), t.name);
    fs.writeFileSync(`shots/templates/${id}.json`, JSON.stringify(p));
    const f = p.building.floors;
    console.log(id, `${f.length} storeys, ${f.reduce((n, x) => n + x.items.length, 0)} items, ${f.reduce((n, x) => n + (x.structure?.length ?? 0), 0)} members, ${p.site.markings.length} markings`);
  }
} finally {
  await vite.close();
}
