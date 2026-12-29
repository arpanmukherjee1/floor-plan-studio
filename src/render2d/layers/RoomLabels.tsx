import { useMemo } from 'react';
import { Group, Text } from 'react-konva';
import { getCatalogItem } from '../../catalog/registry';
import { formatArea } from '../../geometry/units';
import { halfExtent } from '../../render3d/edit/placement';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { useCanvasColors } from '../colors';
import { itemFootprint } from '../itemFootprint';
import { labelSpot, type Blocker } from '../labelSpot';
import { symbolLayer } from '../symbols/itemSymbol';

/** Room name and area, written in the clearest part of each room, above the furniture. */
export function RoomLabels() {
  const zoom = useViewStore((s) => s.twoD.zoom);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const floor = useProjectStore((s) => getFloor(s.doc, activeFloorId));
  const uploadedAssets = useProjectStore((s) => s.doc.uploadedAssets);
  const customObjects = useProjectStore((s) => s.doc.customObjects);
  const units = useProjectStore((s) => s.settings.units);
  const colors = useCanvasColors();

  const labels = useMemo(() => {
    const blockers: Blocker[] = (floor?.items ?? [])
      .filter((it) => it.source.kind !== 'catalog' || symbolLayer(getCatalogItem(it.source.catalogItemId)) > 0)
      .map((it) => {
        const { w, d } = itemFootprint(it, { uploadedAssets, customObjects });
        const center = { x: it.transform.position.x, y: it.transform.position.z };
        const f = { center, rotation: it.transform.rotationY, w, d };
        return { center, halfW: halfExtent(f, { x: 1, y: 0 }), halfD: halfExtent(f, { x: 0, y: 1 }) };
      });
    for (const n of floor?.notes ?? []) blockers.push({ center: n.position, halfW: 0.25, halfD: 0.25 });
    return (floor?.rooms ?? []).filter((r) => r.boundary.length >= 3).map((r) => ({ room: r, at: labelSpot(r.boundary, blockers) }));
  }, [floor?.items, floor?.notes, floor?.rooms, uploadedAssets, customObjects]);

  const width = 160;
  // drawn at 1/zoom so text keeps its size on screen
  return (
    <>
      {labels.map(({ room, at }) => (
        <Group key={room.id} x={at.x} y={at.y} scaleX={1 / zoom} scaleY={1 / zoom} listening={false}>
          <Text text={room.name} x={-width / 2} y={-16} width={width} align="center" fontSize={13} fontStyle="600" fontFamily="Segoe UI, sans-serif" fill={colors.text} />
          <Text text={formatArea(room.areaSqm, units)} x={-width / 2} y={2} width={width} align="center" fontSize={11.5} fontFamily="Segoe UI, sans-serif" fill={colors.dimText} />
        </Group>
      ))}
    </>
  );
}
