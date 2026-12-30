import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere, Vector3, type Group } from 'three';
import type { SiteZone, Vec2 } from '../../types/model';
import { GROUND_Y, isLawn } from '../constants';
import { boundsOf, edgeDistance, pointInPolygon, type Bounds } from '../geometry/polygon';
import { seeded } from '../geometry/random';
import { foliageMaterial } from '../planting/foliageMaterial';
import { grassTufts } from './grassGeometry';

/**
 * Real grass blades around the building and garden, in square patches. Each patch thins out and
 * switches to coarser tufts with distance; beyond the last patch only the lawn texture is left.
 */

const PATCH = 5; // m
const DENSITY = 120; // tufts per m² close by
const REACH = 26; // m of grass around the garden
const FULL_REACH = 9; // … of which this much at full density

export interface Grass3DProps {
  /** Outlines the garden is centred on (buildings, zones); empty = a patch around the origin. */
  focus: Vec2[][];
  /** Surfaces without grass. */
  blocked: Vec2[][];
  zones: SiteZone[];
  /** False when the ground itself is not a lawn; blades then grow in lawn zones only. */
  everywhere: boolean;
}

export function Grass3D({ focus, blocked, zones, everywhere }: Grass3DProps) {
  const group = useRef<Group>(null);
  const patches = useMemo(() => buildPatches({ focus, blocked, zones, everywhere }), [focus, blocked, zones, everywhere]);
  useEffect(() => () => patches.forEach((p) => p.dispose()), [patches]);

  useFrame(({ camera }) => {
    for (const patch of patches) {
      const centre = patch.boundingSphere!.center;
      const d = Math.max(0, centre.distanceTo(camera.position) - PATCH * 0.6);
      const near = d < 7;
      const { near: fine, far } = grassTufts();
      patch.geometry = near ? fine : far;
      const share = near ? 1 : d < 14 ? 0.62 : Math.max(0.16, 0.62 - (d - 14) * 0.02);
      patch.count = Math.ceil((patch.userData.total as number) * share);
      patch.visible = d < 60;
    }
  });

  return (
    <group ref={group}>
      {patches.map((p) => (
        <primitive key={p.uuid} object={p} />
      ))}
    </group>
  );
}

const inside = (p: Vec2, polys: Shape[]) =>
  polys.some(({ poly, b }) => p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY && pointInPolygon(p, poly));

interface Shape {
  poly: Vec2[];
  b: Bounds;
}
const shape = (poly: Vec2[]): Shape => ({ poly, b: boundsOf(poly) });

function buildPatches({ focus, blocked, zones, everywhere }: Grass3DProps): InstancedMesh[] {
  const lawns = zones.filter(isLawn).map((z) => shape(z.boundary));
  const solid = blocked.map(shape);
  const centres = focus.length ? focus : [[{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }]];
  const all = boundsOf(everywhere ? centres.flat() : lawns.flatMap((l) => l.poly));
  // blades only matter close by: round a large hall a narrower strip keeps their number down
  const share = Math.min(1, 45 / Math.max(all.maxX - all.minX, all.maxY - all.minY));
  const [wide, full] = [REACH * share, FULL_REACH * share];
  const reach = everywhere ? wide : 0;
  const material = foliageMaterial('realistic');
  const out: InstancedMesh[] = [];
  const m = new Matrix4();
  const size = new Vector3();
  const tint = new Color();

  for (let px = Math.floor((all.minX - reach) / PATCH); px * PATCH < all.maxX + reach; px++)
    for (let py = Math.floor((all.minY - reach) / PATCH); py * PATCH < all.maxY + reach; py++) {
      const mid = { x: (px + 0.5) * PATCH, y: (py + 0.5) * PATCH };
      const away = Math.min(...centres.map((c) => (pointInPolygon(mid, c) ? 0 : edgeDistance(mid, c))));
      if (everywhere && away > wide) continue;
      const density = !everywhere || away < full ? DENSITY : DENSITY * Math.max(0.12, 0.55 - ((away - full) / share) * 0.03);
      const r = seeded(`${px},${py}`);
      const matrices: number[] = [];
      const colors: number[] = [];
      for (let i = 0; i < density * PATCH * PATCH; i++) {
        const p = { x: (px + r()) * PATCH, y: (py + r()) * PATCH };
        const turn = r() * Math.PI * 2;
        const scale = 0.75 + r() * 0.6;
        const shade = r();
        const onLawn = inside(p, lawns);
        if (!(onLawn || everywhere) || inside(p, solid)) continue;
        m.makeRotationY(turn).scale(size.set(scale, scale * (0.85 + shade * 0.3), scale));
        m.setPosition(p.x, GROUND_Y + (onLawn ? 0.01 : 0), p.y);
        matrices.push(...m.elements);
        // slow drift between lush and slightly dry, like the ground shader
        const drift = 0.5 + 0.5 * Math.sin(p.x * 0.31 + 1.7 * Math.sin(p.y * 0.23)) * Math.cos(p.y * 0.27 + p.x * 0.11);
        const k = 0.8 + 0.25 * drift + 0.2 * (shade - 0.5);
        tint.setRGB(k * (0.96 + 0.18 * drift), k, k * 0.92);
        colors.push(tint.r, tint.g, tint.b);
      }
      const total = matrices.length / 16;
      if (!total) continue;
      const mesh = new InstancedMesh(grassTufts().far, material, 0);
      mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(matrices), 16);
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(colors), 3);
      mesh.count = total;
      mesh.userData.total = total;
      mesh.userData.lod = true;
      mesh.boundingSphere = new Sphere(new Vector3(mid.x, GROUND_Y, mid.y), PATCH * 0.75);
      mesh.receiveShadow = true;
      mesh.raycast = () => {}; // clicks go to the ground and zones beneath
      out.push(mesh);
    }
  return out;
}
