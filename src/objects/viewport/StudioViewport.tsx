import { useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { useProjectStore } from '../../state/projectStore';
import { useIsDark } from '../../render2d/colors';
import type { CustomObject } from '../../types/model';
import { usePreviewStore } from '../../animation/objects/previewStore';
import { StudioPreview } from '../../animation/objects/StudioPreview';
import { CustomObject3D } from '../CustomObject3D';
import { selectGrouped } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';
import { CageEditor3D } from './CageEditor3D';
import { PartGizmo } from './PartGizmo';
import { SelectionOutline } from './SelectionOutline';
import { StudioCamera } from './StudioCamera';
import { StudioEffects, StudioLighting } from './StudioLighting';

/** The modelling view: object, studio light, selection and handles. */
export function StudioViewport({ object }: { object: CustomObject }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const { selected, select, showGrid, scope } = useStudioStore();
  const atRest = usePreviewStore((s) => s.time === null);
  const lastClick = useRef(0);
  const parts = object.parts.filter((p) => selected.includes(p.id));
  const cagePart = scope === 'cage' && parts.length === 1 && parts[0].shape === 'mesh' ? parts[0] : null;

  return (
    <div data-testid="studio-viewport" className="h-full w-full">
      <Canvas
        shadows="percentage"
        frameloop="demand"
        dpr={[1, 2]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        onPointerMissed={(e) => e.type === 'click' && !cagePart && select([])}
      >
        <StudioCamera object={object} />
        <StudioLighting object={object} dark={useIsDark()} grid={showGrid} />
        <StudioPreview object={object}>
          <CustomObject3D
            object={object}
            materials={materials}
            quality="realistic"
            onPartClick={(id, e) => {
              if (cagePart || e.delta > 4) return;
              e.stopPropagation();
              const add = e.nativeEvent.shiftKey || e.nativeEvent.ctrlKey || e.nativeEvent.metaKey;
              // a click takes the whole group, a double click the part inside it
              if (e.timeStamp - lastClick.current < 350) select([id]);
              else selectGrouped([id], add);
              lastClick.current = e.timeStamp;
            }}
          />
        </StudioPreview>
        {/* handles belong to the object at rest */}
        {!atRest ? null : cagePart ? <CageEditor3D part={cagePart} /> : (
          <>
            <SelectionOutline parts={parts} />
            <PartGizmo parts={parts.filter((p) => !p.hidden)} others={object.parts.filter((p) => !p.hidden && !parts.includes(p))} />
          </>
        )}
        <StudioEffects />
      </Canvas>
    </div>
  );
}
