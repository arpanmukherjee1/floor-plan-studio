import { useState } from 'react';
import { useProjectStore } from '../../state/projectStore';
import { findMaterial } from '../../catalog/materials';
import type { CustomPart } from '../../types/model';
import { editSelected, patchPart, setGlow } from '../state/objectActions';
import { ColorField, NumberField, Section, Slider, TextButton, useLengthUnit } from './controls';

/** Inspector sections that go with the finish of a part: how the texture lies on it, and whether it shines. */

const NEUTRAL: NonNullable<CustomPart['texture']> = { scale: 1, rotation: 0, x: 0, y: 0 };
const DEG = 180 / Math.PI;

/** Placement of the texture on these parts only; the material itself, used elsewhere, stays as it is. */
export function TexturePlacement({ parts }: { parts: CustomPart[] }) {
  const unit = useLengthUnit();
  const t = parts[0].texture ?? NEUTRAL;
  const patch = (change: Partial<typeof t>) => editSelected((all) => all.map((p) => ({ ...p, texture: { ...(p.texture ?? NEUTRAL), ...change } })));
  return (
    <Section
      title="Texture on this part"
      action={parts.some((p) => p.texture) && <TextButton testid="texture-reset" onClick={() => editSelected((all) => all.map((p) => ({ ...p, texture: undefined })))}>Reset</TextButton>}
    >
      <Slider label="Scale" testid="texture-scale" min={0.2} max={4} step={0.05} value={t.scale} onChange={(scale) => patch({ scale })} format={(v) => `${v.toFixed(2)} ×`} />
      <Slider label="Turn" testid="texture-rotation" min={-180} max={180} step={5} value={Math.round(t.rotation * DEG)} onChange={(v) => patch({ rotation: v / DEG })} format={(v) => `${v}°`} />
      <div className="mt-1 grid grid-cols-[76px_1fr_1fr] items-center gap-2 text-xs">
        <span className="text-neutral-500 dark:text-neutral-400">Shift ({unit.suffix})</span>
        <NumberField label="Shift along" testid="texture-x" value={unit.toDisplay(t.x)} step={1} onCommit={(v) => patch({ x: unit.toMetres(v) })} />
        <NumberField label="Shift across" testid="texture-y" value={unit.toDisplay(t.y)} step={1} onCommit={(v) => patch({ y: unit.toMetres(v) })} />
      </div>
    </Section>
  );
}

const WARM = '#ffd6a1';

/** On = the finish glows and, once placed, lights the room (objects/glow.ts). */
export function LightSection({ parts }: { parts: CustomPart[] }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const pbr = findMaterial(materials, parts[0].materialId)?.pbr;
  const strength = pbr?.emissiveIntensity ?? 0;
  const colour = pbr?.emissive ?? WARM;
  return (
    <Section
      title="Light"
      action={<TextButton testid="light-toggle" primary={strength > 0} onClick={() => setGlow(parts, strength > 0 ? null : { color: WARM, strength: 2 })}>{strength > 0 ? 'On' : 'Off'}</TextButton>}
    >
      {strength > 0 ? (
        <>
          <Slider label="Strength" testid="light-strength" min={0.1} max={6} step={0.05} value={strength} onChange={(v) => setGlow(parts, { color: colour, strength: v })} />
          <ColorField label="Colour" testid="light-color" value={colour} onChange={(color) => setGlow(parts, { color, strength })} />
        </>
      ) : (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">Turn on for bulbs and lampshades. The object then lights the room it stands in.</p>
      )}
    </Section>
  );
}

/** Width, height, depth and place, with a heading over each column. */
export function AxisHeads({ names }: { names: [string, string, string] }) {
  return (
    <div className="grid grid-cols-[62px_1fr_1fr_1fr] gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
      <span />
      {names.map((n) => <span key={n} className="px-1.5">{n}</span>)}
    </div>
  );
}

/** Name of the group the selected parts share. */
export function GroupName({ name, onRename }: { name: string; onRename: (to: string) => void }) {
  const [text, setText] = useState(name);
  return (
    <label className="grid grid-cols-[76px_1fr] items-center gap-2 text-xs">
      <span className="text-neutral-500 dark:text-neutral-400">Group</span>
      <input
        data-testid="group-name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (text.trim() ? text.trim() !== name && onRename(text.trim()) : setText(name))}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-full rounded border border-neutral-300 bg-transparent px-1.5 py-1 dark:border-neutral-600"
      />
    </label>
  );
}

/** Softness of upholstery: folds and piping. */
export function PaddingControls({ part, onPiping }: { part: CustomPart; onPiping: () => void }) {
  return (
    <>
      <Slider label="Wrinkles" testid="part-wrinkle" min={0} max={0.012} step={0.0005} value={part.wrinkle ?? 0} onChange={(v) => patchPart(part.id, { wrinkle: v || undefined })} format={(v) => `${(v * 1000).toFixed(1)} mm`} />
      <div className="mt-2 flex"><TextButton testid="part-piping" title="Sew a cord along the hard edges" onClick={onPiping}>Add piping</TextButton></div>
    </>
  );
}
