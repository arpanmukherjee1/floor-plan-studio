import type { CustomPart } from '../../types/model';
import { cushionCage, mergeCages, tubeCage, type CushionOptions } from '../geometry/cageShapes';
import { hardEdges, pipingCages } from '../geometry/piping';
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
  const seat = cushionCage({ w: 0.47, h: 0.072, d: 0.45, crown: 0.6, seed: 3 });
  // narrower at the back
  for (let i = 0; i < seat.positions.length; i += 3) seat.positions[i] *= 0.95 + (0.05 * seat.positions[i + 2]) / 0.225;
  const rail = encodeProfile([
    { x: 0, y: 0.5, corner: false }, { x: 0.06, y: 0.14, corner: false }, { x: 0.3, y: 0.02, corner: false }, { x: 0.7, y: 0.02, corner: false },
    { x: 0.94, y: 0.14, corner: false }, { x: 1, y: 0.5, corner: false }, { x: 0.94, y: 0.88, corner: false }, { x: 0.7, y: 0.99, corner: false },
    { x: 0.3, y: 0.99, corner: false }, { x: 0.06, y: 0.88, corner: false },
  ].map(({ x, y, corner }) => ({ x: y, y: x, corner })).reverse());
  return [
    meshPart(seat, { name: 'Seat pad', mat: LINEN, wrinkle: 0.003, at: [0, seatY + 0.018, 0.012] }),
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

type Triple = [number, number, number];

/** Boxed cushion with a cord along both seams, as one group. */
function piped(name: string, mat: string, cushion: CushionOptions, at: Triple, rot: Triple = [0, 0, 0], wrinkle = 0.004): CustomPart[] {
  const cage = { creases: new Set<string>(), ...cushionCage(cushion) };
  const seams = hardEdges(cage);
  return [
    meshPart(cage, { name, mat, at, rot, wrinkle, group: name }),
    meshPart(mergeCages(pipingCages(cage, seams, 2, 0.0042)), { name: `${name} piping`, mat, at, rot, sub: 0, group: name }),
  ];
}

const SOFA = { w: 2.14, d: 0.94, seatH: 0.44, arm: 0.2 };

/** Three-seat sofa: padded frame, piped seat cushions, loose backs, oak feet. */
export function sofa(): CustomPart[] {
  const { w, d, seatH, arm } = SOFA;
  const inner = w - 2 * arm, seatW = inner / 3;
  const parts: CustomPart[] = [
    makePart('box', [w - 0.05, 0.19, d - 0.08], { name: 'Base', mat: LINEN, at: [0, 0.225, -0.02], sub: 2, bevel: 0.03 }),
    makePart('box', [inner + 0.08, 0.56, 0.2], { name: 'Back frame', mat: LINEN, at: [0, 0.45, -d / 2 + 0.12], rot: [-0.07, 0, 0], sub: 2, bevel: 0.06, wrinkle: 0.003 }),
    ...pair(makePart('box', [arm, 0.47, d], { name: 'Arm', mat: LINEN, at: [w / 2 - arm / 2, 0.375, 0], sub: 3, bevel: 0.06, wrinkle: 0.002 }), 'Arm left', 'Arm right'),
  ];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * seatW, side = ['left', 'middle', 'right'][i];
    parts.push(
      ...piped(`Seat cushion ${side}`, LINEN, { w: seatW - 0.004, h: 0.18, d: 0.69, crown: 0.52, seed: i + 2 }, [x, seatH - 0.05, 0.12], [0, 0, 0], 0.006),
      meshPart(cushionCage({ w: seatW + 0.01, h: 0.25, d: 0.47, crown: 0.78, waist: 0.02, seed: i + 7 }), { name: `Back cushion ${side}`, mat: LINEN, at: [x, 0.67, -0.19], rot: [Math.PI / 2 - 0.22, 0, 0], sub: 3, wrinkle: 0.01 }),
    );
  }
  parts.push(
    meshPart(cushionCage({ w: 0.48, h: 0.19, d: 0.48, crown: 0.95, waist: 0.08, seed: 4 }), { name: 'Pillow green', mat: 'mat.fabric.velvet', at: [-0.63, 0.675, 0.0], rot: [Math.PI / 2 - 0.4, 0.16, 0.1], sub: 3, wrinkle: 0.007 }),
    meshPart(cushionCage({ w: 0.42, h: 0.17, d: 0.42, crown: 0.95, waist: 0.08, seed: 9 }), { name: 'Pillow fleece', mat: 'mat.fabric.teddy', at: [0.66, 0.655, 0.01], rot: [Math.PI / 2 - 0.44, -0.2, -0.12], sub: 2, wrinkle: 0.005 }),
  );
  const foot = (z: number) => makePart('cylinder', [0.032, 0.14, 0.032], { name: 'Foot', mat: OAK, at: [w / 2 - 0.13, 0.07, z], taper: -0.45, bevel: 0.002, rot: [z > 0 ? -0.1 : 0.1, 0, 0.1] });
  parts.push(...pair(foot(d / 2 - 0.13), 'Foot front left', 'Foot front right'), ...pair(foot(-d / 2 + 0.16), 'Foot back left', 'Foot back right'));
  return parts;
}

/** Lounge chair: loose piped cushions in an open oak frame with paddle armrests. */
export function lounge(): CustomPart[] {
  const SAND = 'mat.fabric.sand';
  const x = 0.335, tilt = 0.12, lean = 0.36;
  const front = meshPart(tubeCage([[x + 0.012, 0, 0.33], [x + 0.004, 0.2, 0.315], [x, 0.4, 0.3], [x, 0.525, 0.295]], (t) => 0.013 + 0.007 * Math.sin(Math.min(1, t * 1.2) * 2.4)), { name: 'Front leg', mat: OAK });
  const back = meshPart(tubeCage([[x + 0.012, 0, -0.4], [x + 0.004, 0.18, -0.335], [x, 0.36, -0.285], [x, 0.51, -0.262]], (t) => 0.013 + 0.007 * Math.sin(Math.min(1, t * 1.2) * 2.4)), { name: 'Back leg', mat: OAK });
  const paddle = encodeProfile([
    { x: 0.3, y: 0, corner: false }, { x: 0.7, y: 0, corner: false }, { x: 0.84, y: 0.05, corner: false }, { x: 0.9, y: 0.4, corner: false }, { x: 1, y: 0.8, corner: false },
    { x: 0.86, y: 0.985, corner: false }, { x: 0.5, y: 1, corner: false }, { x: 0.14, y: 0.985, corner: false }, { x: 0, y: 0.8, corner: false }, { x: 0.1, y: 0.4, corner: false }, { x: 0.16, y: 0.05, corner: false },
  ]);
  const arm = makePart('extrude', [0.075, 0.74, 0.024], { name: 'Armrest', mat: OAK, at: [x, 0.535, 0.005], rot: [Math.PI / 2 + 0.045, 0, 0], sub: 2, bevel: 0.009, bend: -0.12, profile: paddle });
  const rail = makePart('box', [0.02, 0.062, 0.6], { name: 'Side rail', mat: OAK, at: [x, 0.265, -0.005], rot: [-tilt, 0, 0], bevel: 0.006 });
  const post = meshPart(tubeCage([[0.27, 0.22, -0.2], [0.27, 0.42, -0.31], [0.27, 0.62, -0.395], [0.265, 0.83, -0.47]], (t) => 0.015 - 0.004 * t), { name: 'Back post', mat: OAK });
  const slats = [0.36, 0.52, 0.68, 0.8].map((y, i) =>
    makePart('box', [0.55, i === 3 ? 0.06 : 0.036, 0.014], { name: `Back slat ${i + 1}`, mat: OAK, at: [0, y, -0.225 - (y - 0.26) * 0.43], rot: [-lean - 0.03, 0, 0], bevel: 0.005 }));
  return [
    ...piped('Seat cushion', SAND, { w: 0.61, h: 0.17, d: 0.64, crown: 0.5, seed: 5 }, [0, 0.37, 0.035], [-tilt, 0, 0], 0.006),
    ...piped('Back cushion', SAND, { w: 0.6, h: 0.17, d: 0.56, crown: 0.62, seed: 8 }, [0, 0.665, -0.265], [Math.PI / 2 - lean, 0, 0], 0.007),
    ...pair(front, 'Front leg left', 'Front leg right'),
    ...pair(back, 'Back leg left', 'Back leg right'),
    ...pair(arm, 'Armrest left', 'Armrest right'),
    ...pair(rail, 'Side rail left', 'Side rail right'),
    ...pair(post, 'Back post left', 'Back post right'),
    ...slats,
    makePart('box', [2 * x - 0.01, 0.062, 0.02], { name: 'Front rail', mat: OAK, at: [0, 0.295, 0.295], bevel: 0.006 }),
    makePart('box', [2 * x - 0.01, 0.062, 0.02], { name: 'Back rail', mat: OAK, at: [0, 0.232, -0.29], bevel: 0.006 }),
  ];
}
