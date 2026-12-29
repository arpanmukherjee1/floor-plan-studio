import { useMemo } from 'react';
import { BoxGeometry, EdgesGeometry } from 'three';
import type { CustomPart } from '../../types/model';

const BOX = new EdgesGeometry(new BoxGeometry(1, 1, 1));

/** Thin blue box around each selected part. */
export function SelectionOutline({ parts }: { parts: CustomPart[] }) {
  const pad = 0.004;
  const items = useMemo(() => parts.filter((p) => !p.hidden), [parts]);
  return (
    <>
      {items.map((p) => (
        <lineSegments
          key={p.id}
          geometry={BOX}
          position={[p.position.x, p.position.y, p.position.z]}
          rotation={[p.rotation.x, p.rotation.y, p.rotation.z]}
          scale={[p.size.x + pad, p.size.y + pad, p.size.z + pad]}
          raycast={() => null}
          userData={{ helper: true }}
        >
          <lineBasicMaterial color="#0ea5e9" toneMapped={false} />
        </lineSegments>
      ))}
    </>
  );
}
