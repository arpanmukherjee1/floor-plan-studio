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
          className="rounded-md border border-line px-3 py-2 text-left hover:border-accent hover:bg-accent-soft"
        >
          <span className="block font-medium">{p.name}</span>
          <span className="block text-xs text-muted">{p.hint}</span>
        </button>
      ))}
      {hasContent && <p className="text-xs text-muted">Replaces the current garden. Undo brings it back.</p>}
    </Section>
  );
}
