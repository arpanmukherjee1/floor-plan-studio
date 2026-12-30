import { z } from 'zod';
import { getCatalog } from '../../catalog/registry';
import { DESIGN_STYLES } from '../../components/styles/designStyles';
import { defineTool } from './define';
import { doc, short } from './lookup';

export const findCatalog = defineTool({
  name: 'find_catalog',
  description:
    'Lists what is ready to use: furniture and fittings (id, name, width x depth in metres, where it is mounted, which parts take a material, adjustable sizes), or materials, or design styles for whole rooms. ' +
    'Without words it returns everything of that kind.',
  input: z.object({
    kind: z.enum(['items', 'materials', 'styles']),
    words: z.string().max(100).optional().describe('One or a few words, any of which may match: "sofa armchair", "wood"'),
  }),
  readOnly: true,
  run: ({ kind, words }) => {
    const wanted = words?.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean) ?? [];
    const match = (text: string) => !wanted.length || wanted.some((w) => text.toLowerCase().includes(w.replace(/s$/, '')));
    if (kind === 'styles') return DESIGN_STYLES.map(({ id, name, tagline }) => ({ id, name, tagline }));
    if (kind === 'materials')
      return doc().materials.filter((m) => match(`${m.id} ${m.name} ${m.category}`)).map((m) => `${short(m.id)}: ${m.name} (${m.category ?? 'other'}, ${m.flatColor})`);
    const own = doc().customObjects.filter((o) => match(o.name)).map((o) => `${short(o.id)}: ${o.name} (own object)`);
    const hits = getCatalog().filter((c) => match(`${c.id} ${c.name} ${c.category} ${c.tags?.join(' ') ?? ''}`)).map((c) => {
      const { footprint: f, ...build } = c.build;
      const params = 'params' in build ? build.params.map((p) => `${p.key} ${p.min ?? ''}-${p.max ?? ''}`).join(', ') : '';
      return [`${c.id}: ${c.name}, ${f.w} x ${f.d}`, c.mount && c.mount !== 'floor' && `on ${c.mount}`, c.surfaceHeight && `top at ${c.surfaceHeight}`, c.defaultMaterials && `parts ${Object.keys(c.defaultMaterials).join('/')}`, params && `sizes ${params}`]
        .filter(Boolean).join('; ');
    });
    const all = [...own, ...hits];
    return all.length ? all : `Nothing matches "${words}". Try another word, or build it with make_object.`;
  },
});
