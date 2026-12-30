import { doorStyle, goesUp, type DoorStyle } from '../../geometry/openings';
import type { Rect } from '../../geometry/wallFace';
import type { Id, Opening } from '../../types/model';
import { buildLeaf, HANDLE_HEIGHT, LEAF_DEPTH } from './doorLeaf';
import { buildBarnDoor, buildOverheadDoor } from './industrialDoors';
import { addHinges, addLever, addPull } from './hardware';
import { barSection, mouldFrame, softBox, type Section } from './moulding';
import { place, PartBin } from './partBin';
import type { OpeningFrame } from './openingShell';
import { TRIM, type ShellLeaf } from './types';

/**
 * Doors: timber lining, casing on both sides, and leaves that hang or slide.
 * Swing matches the 2D symbol: hinges at the start side opening to the left, unless flipped.
 */

const LINING = 0.03;
const GAP = 0.003;
const INTERIOR_ANGLE = (78 * Math.PI) / 180; // ajar, so rooms read as connected and you can walk through
const SWING_OPEN = (100 * Math.PI) / 180; // front doors, when somebody comes
const DOUBLE_FROM = 1.2; // wider hinged doors get two leaves

/** Fixed parts go into the bin; the leaves come back separately, because they move. */
export function buildDoor(bin: PartBin, o: Opening, f: OpeningFrame): ShellLeaf[] {
  const style = doorStyle(o);
  const clear: Rect = { x0: -f.width / 2 + LINING, x1: f.width / 2 - LINING, y0: 0, y1: f.y1 - LINING };
  const external = f.outside !== 0;
  // the big doors of halls and barns stay as they are drawn
  if (goesUp(style)) buildOverheadDoor(bin, o, f, style === 'roller');
  if (style === 'barn') buildBarnDoor(bin, o, f);
  if (goesUp(style) || style === 'barn') return [];
  const material = o.materialId ?? defaultFinish(style, external);
  const swing: 1 | -1 = o.flipFacing ? -1 : 1;
  const hung = style === 'sliding' && f.width < 1.3; // single panel on a rail in front of the wall
  addSurround(bin, clear, f, style === 'sliding' && !hung ? material : TRIM.paint, hung ? swing : 0);
  addThreshold(bin, f);
  if (hung) return addRailDoor(bin, o, clear, f, material, swing);
  if (style === 'sliding') return addSlidingPanels(bin, o, clear, material, external, f);
  return addHungLeaves(bin, o, clear, f, style, material, swing, external);
}

function defaultFinish(style: DoorStyle, external: boolean): Id {
  if (style === 'sliding') return 'mat.metal.black';
  return external ? 'mat.wood.oakveneer' : TRIM.paint;
}

/** Lining through the wall, stop bead and casings. `plainSide` gets no casing (a rail door hangs there). */
function addSurround(bin: PartBin, clear: Rect, f: OpeningFrame, material: Id, plainSide: 1 | -1 | 0): void {
  const d = f.wallDepth / 2;
  bin.add(material, mouldFrame(clear, [[0, -d], [0, d], [LINING, d], [LINING, -d], [0, -d]], true));
  if (!f.detail) return;
  // 70 mm wide, set back 6 mm from the lining's edge; trim.ts stops the skirting against it
  const casing: Section = [
    [0.006, 0], [0.006, 0.01], [0.009, 0.013], [0.018, 0.0145], [0.052, 0.018], [0.07, 0.018], [0.0745, 0.0165], [0.076, 0.013], [0.076, 0],
  ];
  for (const side of [1, -1] as const) {
    if (side === plainSide) continue;
    const g = mouldFrame(clear, casing, true);
    bin.add(material, g, place(0, 0, side * d, side > 0 ? 0 : Math.PI));
  }
}

function addThreshold(bin: PartBin, f: OpeningFrame): void {
  if (f.outside === 0) {
    if (f.detail) bin.add(TRIM.metal, softBox(f.width - 0.002, 0.005, 0.036, 0.002), place(0, 0.0015, 0), { castShadow: false });
    return;
  }
  // Stone sill from the middle of the wall to just beyond the facade, where the room's floor stops.
  const depth = f.wallDepth / 2 + 0.05;
  bin.add(TRIM.stone, softBox(f.width - 0.002, 0.1, depth, 0.004), place(0, -0.038, f.outside * (depth / 2 - 0.01)));
}

function addHungLeaves(
  bin: PartBin, o: Opening, clear: Rect, f: OpeningFrame, style: DoorStyle, material: Id, swing: 1 | -1, external: boolean,
): ShellLeaf[] {
  const leaves: ShellLeaf[] = [];
  const span = clear.x1 - clear.x0;
  const pair = span > DOUBLE_FROM;
  const gap = external ? 0.001 : GAP; // front doors seal
  const w = span / (pair ? 2 : 1) - 2 * gap;
  const lift = f.outside ? 0.014 : 0.007; // clear of the threshold
  const h = clear.y1 - gap - lift;
  // Where the face on the opening side hangs. Inside doors are flush with the wall; front doors stand on the
  // wall's centre line, where indoor light ends and daylight begins.
  const faceZ = external ? f.outside * (swing === f.outside ? 0.03 : 0.03 - LEAF_DEPTH) : swing * (f.wallDepth / 2);
  // Front doors rest shut, so elevations look right; inside doors stand open.
  const angle = external ? 0 : INTERIOR_ANGLE;
  const hinges: (1 | -1)[] = pair ? [-1, 1] : [o.flipHinge ? 1 : -1];

  if (f.detail) {
    // Stop bead the leaf closes against
    const back = faceZ - swing * (LEAF_DEPTH + 0.002);
    const [z0, z1] = [Math.min(back, back - swing * 0.03), Math.max(back, back - swing * 0.03)];
    if (Math.abs(back - swing * 0.03) <= f.wallDepth / 2)
      // Front doors close on a dark seal: a pale one would shine through the gap like daylight.
      bin.add(external ? TRIM.gasket : TRIM.paint, mouldFrame({ x0: clear.x0 + 0.012, x1: clear.x1 - 0.012, y0: 0, y1: clear.y1 - 0.012 }, barSection(0.012, z0, z1, 0.002), true));
  }

  for (const hinge of hinges) {
    // Leaf frame: x runs from the hinge to the lock edge, z = 0 is the face on the opening side.
    const body = (-swing * (hinge < 0 ? 1 : -1)) as 1 | -1;
    const leaf = buildLeaf(style, w, h, material, f.detail);
    if (f.detail && !(pair && hinge < 0)) {
      const x = w / 2 - 0.06;
      for (const side of [1, -1] as const) addLever(leaf, x, HANDLE_HEIGHT - lift, side * (LEAF_DEPTH / 2), side, -1);
    }
    const theta = hinge < 0 ? swing * angle : Math.PI - swing * angle;
    const px = hinge * (span / 2);
    const pz = faceZ;
    const hang = place(px, lift, pz, -theta).multiply(place(gap + w / 2, 0, body * (LEAF_DEPTH / 2)));
    const moving = new PartBin();
    moving.addAll(leaf, hang);
    // opening turns the leaf this way about its hinges
    const opening = hinge * swing;
    leaves.push({ parts: moving.parts(), move: { kind: 'turn', x: px, z: pz, angle: external ? opening * SWING_OPEN : -opening * INTERIOR_ANGLE }, shut: external });
    if (f.detail) addHinges(bin, px - hinge * gap, pz + swing * 0.004, h);
  }
  return leaves;
}

/** Two glazed panels on parallel tracks; one slides behind the other. */
function addSlidingPanels(bin: PartBin, o: Opening, clear: Rect, material: Id, external: boolean, f: OpeningFrame): ShellLeaf[] {
  const leaves: ShellLeaf[] = [];
  const span = clear.x1 - clear.x0;
  const overlap = 0.05;
  const count = Math.max(2, Math.round(span / 1.5));
  const w = (span + overlap * (count - 1)) / count;
  const h = clear.y1 - 0.02;
  for (let i = 0; i < count; i++) {
    const moving = o.flipHinge ? i === 0 : i === count - 1;
    const track = (i + (o.flipHinge ? count - 1 : 0)) % 2 === 0 ? -1 : 1;
    const leaf = buildLeaf('sliding', w, h, material, f.detail);
    const lock = o.flipHinge ? -1 : 1;
    if (moving && f.detail) for (const side of [1, -1] as const) addPull(leaf, lock * (w / 2 - 0.028), 1.05, side * (LEAF_DEPTH / 2), side);
    const closed = clear.x0 + w / 2 + i * (w - overlap);
    const open = -lock * (w - overlap) * 0.8;
    const at = place(closed + (moving && !external ? open : 0), 0.012, track * 0.0225);
    if (!moving) {
      bin.addAll(leaf, at);
      continue;
    }
    const own = new PartBin();
    own.addAll(leaf, at);
    leaves.push({ parts: own.parts(), move: { kind: 'slide', by: external ? open : -open }, shut: external });
  }
  bin.add(material, softBox(span, 0.014, 0.1, 0.002), place(0, 0.006, 0));
  return leaves;
}

/** Panel hanging from a steel rail in front of the wall. */
function addRailDoor(bin: PartBin, o: Opening, clear: Rect, f: OpeningFrame, material: Id, swing: 1 | -1): ShellLeaf[] {
  const span = clear.x1 - clear.x0;
  const w = span + 0.1;
  const h = clear.y1 + 0.03;
  const dir = o.flipHinge ? -1 : 1;
  const z = swing * (f.wallDepth / 2 + 0.018 + LEAF_DEPTH / 2);
  const x = dir * span * 0.7;
  const leaf = buildLeaf('sliding', w, h, material, f.detail);
  if (f.detail) for (const side of [1, -1] as const) addPull(leaf, -dir * (w / 2 - 0.028), 1.05, side * (LEAF_DEPTH / 2), side);
  const own = new PartBin();
  own.addAll(leaf, place(x, 0.01, z));
  bin.add('mat.metal.black', softBox(span * 2 + 0.2, 0.04, 0.008, 0.002), place(dir * (span / 2), h + 0.075, z));
  for (const s of [-1, 1]) own.add('mat.metal.black', softBox(0.035, 0.16, 0.006, 0.002), place(x + s * (w / 2 - 0.12), h + 0.02, z + swing * 0.024));
  return [{ parts: own.parts(), move: { kind: 'slide', by: -x }, shut: false }];
}
