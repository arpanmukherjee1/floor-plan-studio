import { useProjectStore } from '../../state/projectStore';
import { PRESETS } from '../presets';
import { applyPreset } from '../siteTools';
import { Section } from './fields';

/** One-click gardens around the current building. */
export function PresetButtons() {
  const hasContent = useProjectStore((s) => s.doc.site.zones.length + s.doc.site.fences.length > 0);
  return (
    <Section title="Gardens">
      {PRESETS.map((p) => (
        <button
          key={p.id}
          data-testid={`site-preset-${p.id}`}
          onClick={() => applyPreset(p.id)}
          className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-left hover:border-sky-400 hover:bg-sky-50 dark:border-neutral-700 dark:hover:border-sky-500 dark:hover:bg-neutral-800"
        >
          <span className="block text-sm font-medium">{p.name}</span>
          <span className="block text-xs text-neutral-500">{p.hint}</span>
        </button>
      ))}
      {hasContent && <p className="text-xs text-neutral-500">Replaces the current garden. Undo brings it back.</p>}
    </Section>
  );
}
