import { useProjectStore } from '../state/projectStore';
import { useSelectionStore } from '../state/selectionStore';
import { FenceShape2D } from './plan2d/FenceShape2D';
import { RoofOutline2D } from './plan2d/RoofOutline2D';
import { VertexHandles } from './plan2d/VertexHandles';
import { ZoneShape2D } from './plan2d/ZoneShape2D';

/** Zones, fences and the roof outline on the 2D plan (rendered beneath the walls). */
export function SiteLayer2D() {
  const site = useProjectStore((s) => s.doc.site);
  const selection = useSelectionStore((s) => s.selection);
  const tool = useSelectionStore((s) => s.tool);
  const update = useProjectStore.getState;
  const selected = (type: 'zone' | 'fence', id: string) => selection.some((r) => r.type === type && r.id === id);

  return (
    <>
      {site.zones.map((z) => (
        <ZoneShape2D key={z.id} zone={z} selected={selected('zone', z.id)} />
      ))}
      <RoofOutline2D />
      {site.fences.map((f) => (
        <FenceShape2D key={f.id} fence={f} selected={selected('fence', f.id)} />
      ))}
      {tool === 'select' && (
        <>
          {site.zones.filter((z) => selected('zone', z.id)).map((z) => (
            <VertexHandles key={z.id} points={z.boundary} closed onChange={(boundary) => update().updateZone(z.id, { boundary })} />
          ))}
          {site.fences.filter((f) => selected('fence', f.id)).map((f) => (
            <VertexHandles key={f.id} points={f.points} onChange={(points) => update().updateFence(f.id, { points })} />
          ))}
        </>
      )}
    </>
  );
}
