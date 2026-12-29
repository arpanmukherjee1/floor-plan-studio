import { useEffect, useState } from 'react';
import { Group, Image } from 'react-konva';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { TopView } from './view/topView';

/** The captured mesh seen from above, under the 2D plan. three.js is only fetched when a floor has a scan. */
export function ScanLayer2D() {
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const scan = useProjectStore((s) => getFloor(s.doc, activeFloorId)?.scan);
  const [view, setView] = useState<{ assetId: string; top: TopView } | null>(null);
  const shown = !!scan?.visible;
  const assetId = scan?.assetId;
  const rotation = scan?.rotationY ?? 0;

  useEffect(() => {
    if (!assetId || !shown) return;
    let live = true;
    void import('./view/scanObject')
      .then((m) => m.storedTopView(assetId, rotation))
      .then((top) => live && setView({ assetId, top }))
      .catch((e: unknown) => console.warn('[scan]', e));
    return () => {
      live = false;
    };
  }, [assetId, rotation, shown]);

  if (!scan || !shown || view?.assetId !== scan.assetId) return null;
  const { top } = view;
  return (
    <Group listening={false} opacity={scan.opacity}>
      <Image image={top.image} x={top.x + scan.offset.x} y={top.y + scan.offset.z} width={top.width} height={top.height} />
    </Group>
  );
}
