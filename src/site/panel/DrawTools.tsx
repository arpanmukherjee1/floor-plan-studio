import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { FENCE_DEFAULTS, FENCE_STYLES, ZONE_DEFAULTS, ZONE_KINDS } from '../constants';
import { startFence, startZone, useSiteTool } from '../siteTools';
import { Section } from './fields';

/** Buttons that start drawing an area or a fence on the plan. */

function ToolChip({ active, onClick, testid, children }: { active: boolean; onClick: () => void; testid: string; children: string }) {
  return (
    <button
      data-testid={testid}
      aria-pressed={active}
      onClick={() => {
        useViewStore.getState().setMode('design'); // drawing happens on the plan
        onClick();
      }}
      className={`rounded-md px-2.5 py-1.5 text-xs ${
        active
          ? 'bg-accent text-white'
          : 'bg-field hover:bg-hover'
      }`}
    >
      {children}
    </button>
  );
}

export function ZoneTools() {
  const tool = useSelectionStore((s) => s.tool);
  const kind = useSiteTool((s) => s.zoneKind);
  return (
    <Section title="Draw area">
      <div className="flex flex-wrap gap-1">
        {ZONE_KINDS.map((k) => (
          <ToolChip key={k} testid={`site-zone-${k}`} active={tool === 'zone' && kind === k} onClick={() => startZone(k)}>
            {ZONE_DEFAULTS[k].name}
          </ToolChip>
        ))}
      </div>
      {tool === 'zone' && <Hint text="Click the corners, double-click to finish." />}
    </Section>
  );
}

export function FenceTools() {
  const tool = useSelectionStore((s) => s.tool);
  const style = useSiteTool((s) => s.fenceStyle);
  return (
    <Section title="Draw fence">
      <div className="flex flex-wrap gap-1">
        {FENCE_STYLES.map((s) => (
          <ToolChip key={s} testid={`site-fence-${s}`} active={tool === 'fence' && style === s} onClick={() => startFence(s)}>
            {FENCE_DEFAULTS[s].label}
          </ToolChip>
        ))}
      </div>
      {tool === 'fence' && <Hint text="Click along the line, double-click to finish." />}
    </Section>
  );
}

const Hint = ({ text }: { text: string }) => <p className="text-xs text-accent-ink">{text}</p>;
