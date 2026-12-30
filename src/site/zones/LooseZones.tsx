import { useEffect, useMemo } from 'react';
import { BufferAttribute, Color, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { findMaterial } from '../../catalog/materials';
import { getMaterial, metricBoxUV } from '../../render3d/materials';
import { longAxisAngle } from '../../geometry/polygon';
import { GROUND_Y, zoneLift } from '../constants';
import { borderPieces } from '../geometry/paving';
import { area, boundsOf, edgeDistance, orient, pointInPolygon } from '../geometry/polygon';
import { between, seeded } from '../geometry/random';
import { groundMaterial, isGrass } from '../ground/groundMaterial';
import { SolidBuilder } from '../mesh/solid';
import { SolidMesh } from '../mesh/SolidMesh';
import { smoothAsphalt } from './PavedZone';
import type { ZoneProps } from './Zones3D';

/** Soft surfaces: lawn (Grass3D adds the blades), sports turf and courts, and gravel with loose stones. */

function Surface({ zone, def, quality, lift }: ZoneProps & { lift: number }) {
  const geometry = useMemo(() => {
    const b = new SolidBuilder();
    b.flat(orient(zone.boundary), GROUND_Y + lift);
    return b.build();
  }, [zone.boundary, lift]);
  return <mesh geometry={geometry} material={groundMaterial(def, quality)} receiveShadow />;
}

function SteelEdge({ zone, quality }: ZoneProps) {
  return (
    <SolidMesh
      def={findMaterial([], 'mat.metal.black')}
      quality={quality}
      deps={[zone.boundary]}
      build={(b) => borderPieces(zone.boundary, -0.008, 0, 3).forEach((p) => b.prism(p, GROUND_Y - 0.05, GROUND_Y + 0.035))}
    />
  );
}

export function LawnZone(props: ZoneProps) {
  return (
    <>
      <Surface {...props} lift={0.01} />
      {!isGrass(props.def) && <SteelEdge {...props} />}
    </>
  );
}

/** Sports turf mown in stripes across its long side. */
export function PitchZone({ zone, def, quality }: ZoneProps) {
  const geometry = useMemo(() => {
    const outline = orient(zone.boundary);
    const angle = longAxisAngle(outline);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const { minX, maxX, minY, maxY } = boundsOf(outline);
    const [mx, my] = [(minX + maxX) / 2, (minY + maxY) / 2];
    const b = new SolidBuilder();
    b.flat(outline, GROUND_Y + zoneLift(zone));
    const g = b.build();
    const { position } = g.attributes;
    g.setAttribute('mow', new BufferAttribute(Float32Array.from({ length: position.count }, (_, i) => (position.getX(i) - mx) * c + (position.getZ(i) - my) * s), 1));
    return g;
  }, [zone]);
  return <mesh geometry={geometry} material={groundMaterial(def, quality, 'pitch')} receiveShadow />;
}

/** Hard court or running track: one seamless surface without kerbs. */
export function CourtZone(props: ZoneProps) {
  const def = useMemo(() => smoothAsphalt(props.def), [props.def]);
  return <Surface {...props} def={def} lift={zoneLift(props.zone)} />;
}

export function GravelZone(props: ZoneProps) {
  return (
    <>
      <Surface {...props} lift={0.015} />
      <SteelEdge {...props} />
      {props.quality === 'realistic' && <LooseStones {...props} />}
    </>
  );
}

/** Real pebbles over the photo, enough to break the flat look from eye level. */
function LooseStones({ zone, def }: ZoneProps) {
  const mesh = useMemo(() => {
    const r = seeded('gravel');
    const poly = orient(zone.boundary);
    const b = boundsOf(poly);
    const pebble = metricBoxUV(new IcosahedronGeometry(0.5, 1));
    const n = Math.min(14000, Math.round(area(poly) * 420));
    const m = new InstancedMesh(pebble, getMaterial(def, 'realistic'), n);
    const matrix = new Matrix4();
    const q = new Quaternion();
    const axis = new Vector3();
    let k = 0;
    for (let i = 0; i < n; i++) {
      const p = { x: between(r, b.minX, b.maxX), y: between(r, b.minY, b.maxY) };
      if (!pointInPolygon(p, poly) || edgeDistance(p, poly) < 0.02) continue;
      const s = between(r, 0.009, 0.026);
      q.setFromAxisAngle(axis.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), r() * 6.28);
      matrix.compose(new Vector3(p.x, GROUND_Y + 0.017, p.y), q, new Vector3(s, s * between(r, 0.5, 0.8), s * between(r, 0.7, 1.1)));
      m.setMatrixAt(k, matrix);
      m.setColorAt(k++, new Color().setScalar(between(r, 0.5, 0.95)));
    }
    m.count = k;
    m.receiveShadow = true;
    m.raycast = () => {};
    return m;
  }, [zone.boundary, def]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
}
