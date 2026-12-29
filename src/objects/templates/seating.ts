import type { CustomPart } from '../../types/model';
import { cushionCage, mergeCages, roundedRectPath, tubeCage } from '../geometry/cageShapes';
import { encodeProfile } from '../geometry/profile';
import { makePart, meshPart } from '../model/partFactory';
import { mirrorPart } from '../model/partOps';

const OAK = 'mat.wood.oakveneer';
const LINEN = 'mat.fabric.gray';

/** Part plus its mirror image. */
const pair = (p: CustomPart, left: string, right: string): CustomPart[] => [
  { ...p, name: right },
  { ...mirrorPart(p, 'x'), id: `${p.id}-l`, name: left },
];

/** Dining chair: turned oak frame, upholstered seat, steam-bent back rail. */
export function chair(): CustomPart[] {
  const seatY = 0.435;
  const front = meshPart(tubeCage([[0.225, 0, 0.225], [0.214, 0.15, 0.21], [0.202, 0.32, 0.194], [0.197, 0.43, 0.187]], (t) => 0.0115 + 0.0085 * t ** 0.7), { name: 'Front leg', mat: OAK });
  // the back legs run up into the posts that carry the back rail
  const back = meshPart(
    tubeCage([[0.215, 0, -0.27], [0.206, 0.2, -0.225], [0.2, 0.42, -0.19], [0.2, 0.56, -0.2], [0.198, 0.7, -0.232], [0.194, 0.785, -0.258]], (t) => 0.0115 + 0.0095 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.85)),
    { name: 'Back leg', mat: OAK },
  );
  const sideRail = makePart('box', [0.018, 0.05, 0.36], { name: 'Side rail', mat: OAK, at: [0.198, 0.4, 0], bevel: 0.004 });
  const seat = cushionCage({ w: 0.47, h: 0.062, d: 0.45, crown: 0.5, seed: 3 });
  // narrower at the back
  for (let i = 0; i < seat.positions.length; i += 3) seat.positions[i] *= 0.95 + (0.05 * seat.positions[i + 2]) / 0.225;
  const rail = encodeProfile([
    { x: 0, y: 0.5, corner: false }, { x: 0.06, y: 0.14, corner: false }, { x: 0.3, y: 0.02, corner: false }, { x: 0.7, y: 0.02, corner: false },
    { x: 0.94, y: 0.14, corner: false }, { x: 1, y: 0.5, corner: false }, { x: 0.94, y: 0.88, corner: false }, { x: 0.7, y: 0.99, corner: false },
    { x: 0.3, y: 0.99, corner: false }, { x: 0.06, y: 0.88, corner: false },
  ].map(({ x, y, corner }) => ({ x: y, y: x, corner })).reverse());
  return [
    meshPart(seat, { name: 'Seat pad', mat: LINEN, at: [0, seatY + 0.018, 0.012] }),
    makePart('extrude', [0.43, 0.41, 0.014], { name: 'Seat board', mat: OAK, at: [0, seatY - 0.012, 0.005], rot: [-Math.PI / 2, 0, 0], bevel: 0.004 }),
    ...pair(front, 'Front leg left', 'Front leg right'),
    ...pair(back, 'Back leg left', 'Back leg right'),
    ...pair(sideRail, 'Side rail left', 'Side rail right'),
    makePart('box', [0.375, 0.05, 0.018], { name: 'Front rail', mat: OAK, at: [0, 0.4, 0.187], bevel: 0.004 }),
    makePart('box', [0.375, 0.05, 0.018], { name: 'Back rail', mat: OAK, at: [0, 0.4, -0.19], bevel: 0.004 }),
    // drawn upright, laid on its side; bending over its length hugs the back
    makePart('extrude', [0.15, 0.5, 0.017], { name: 'Backrest', mat: OAK, at: [0, 0.745, -0.246], rot: [-0.24, 0, Math.PI / 2], sub: 2, bevel: 0.006, bend: 0.62, profile: rail }),
  ];
}

const SOFA = { w: 2.1, d: 0.92, seatH: 0.43, arm: 0.17 };

/** Three-seat sofa: boxed seat cushions with piping, loose backs, oak feet. */
export function sofa(): CustomPart[] {
  const { w, d, seatH, arm } = SOFA;
  const inner = w - 2 * arm, seatW = inner / 3;
  const parts: CustomPart[] = [
    makePart('box', [w - 0.04, 0.17, d - 0.1], { name: 'Base', mat: LINEN, at: [0, 0.215, -0.02], sub: 3, bevel: 0.022 }),
    makePart('box', [inner + 0.06, 0.56, 0.17], { name: 'Back frame', mat: LINEN, at: [0, 0.45, -d / 2 + 0.1], rot: [-0.07, 0, 0], sub: 3, bevel: 0.04 }),
    ...pair(makePart('box', [arm, 0.5, d], { name: 'Arm', mat: LINEN, at: [w / 2 - arm / 2, 0.38, 0], sub: 3, bevel: 0.04 }), 'Arm left', 'Arm right'),
  ];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * seatW, side = ['left', 'middle', 'right'][i];
    const cw = seatW - 0.006, cd = 0.67, ch = 0.155;
    parts.push(
      meshPart(cushionCage({ w: cw, h: ch, d: cd, crown: 0.42, seed: i + 2 }), { name: `Seat cushion ${side}`, mat: LINEN, at: [x, seatH - 0.055, 0.115] }),
      meshPart(
        mergeCages([1, -1].map((s) => tubeCage(roundedRectPath(cw - 0.014, cd - 0.014, 0.03, s * ch * 0.285), 0.0042, true, 6))),
        { name: `Piping ${side}`, mat: LINEN, at: [x, seatH - 0.055, 0.115] },
      ),
      meshPart(cushionCage({ w: seatW - 0.01, h: 0.2, d: 0.46, crown: 0.62, seed: i + 7 }), { name: `Back cushion ${side}`, mat: LINEN, at: [x, 0.665, -0.205], rot: [Math.PI / 2 - 0.2, 0, 0] }),
    );
  }
  parts.push(
    meshPart(cushionCage({ w: 0.47, h: 0.17, d: 0.47, crown: 0.95, waist: 0.08, seed: 4 }), { name: 'Pillow green', mat: 'mat.fabric.velvet', at: [-0.66, 0.675, -0.02], rot: [Math.PI / 2 - 0.34, 0.16, 0.1] }),
    meshPart(cushionCage({ w: 0.42, h: 0.15, d: 0.42, crown: 0.95, waist: 0.08, seed: 9 }), { name: 'Pillow fleece', mat: 'mat.fabric.teddy', at: [0.69, 0.655, -0.01], rot: [Math.PI / 2 - 0.4, -0.2, -0.12] }),
  );
  const foot = (z: number) => makePart('cylinder', [0.032, 0.14, 0.032], { name: 'Foot', mat: OAK, at: [w / 2 - 0.13, 0.07, z], taper: -0.45, bevel: 0.002, rot: [z > 0 ? -0.1 : 0.1, 0, 0.1] });
  parts.push(...pair(foot(d / 2 - 0.13), 'Foot front left', 'Foot front right'), ...pair(foot(-d / 2 + 0.16), 'Foot back left', 'Foot back right'));
  return parts;
}
