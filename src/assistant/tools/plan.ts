import { z } from 'zod';
import { applyStyle } from '../../components/styles/applyStyle';
import { DESIGN_STYLES } from '../../components/styles/designStyles';
import { clampOffset, DEFAULT_DIMS, nearestWall } from '../../geometry/openings';
import { moveCorner, moveWall } from '../../geometry/moveWalls';
import { wallFaces } from '../../geometry/wallFinishes';
import { wallLength } from '../../geometry/walls';
import { paintRoomWalls } from '../../render3d/edit/finishes';
import { useViewStore } from '../../state/viewStore';
import type { Floor, Id, Vec2 } from '../../types/model';
import { defineTool, point } from './define';
import { detectRoomsNow, find, floorBy, fresh, materialId, project, pt, roomBy, round, short } from './lookup';

const vec = ([x, y]: [number, number]): Vec2 => ({ x, y });
const thickness = z.number().min(0.03).max(1.5);
const height = z.number().min(0.2).max(60);
const storey = z.string().optional().describe('Name or id. Default: the one on screen');

/** Adds a wall where none runs yet. Outlines of neighbours overlap in full or in part; the shared stretch is built once. */
function addWall(floor: Floor, from: Vec2, to: Vec2, size: { thickness?: number; height?: number }): Id[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < 0.05) return [];
  const dir = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const along = (p: Vec2) => (p.x - from.x) * dir.x + (p.y - from.y) * dir.y;
  const inLine = (p: Vec2) => Math.abs((p.y - from.y) * dir.x - (p.x - from.x) * dir.y) < 0.02;
  const taken = fresh(floor).walls.filter((w) => inLine(w.start) && inLine(w.end))
    .map((w) => [along(w.start), along(w.end)].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
  const at = (d: number): Vec2 => (d <= 0 ? from : d >= length ? to : { x: from.x + dir.x * d, y: from.y + dir.y * d });
  const gaps: [number, number][] = [];
  let done = 0;
  for (const [a, b] of [...taken, [length, length]]) {
    if (a - done > 0.05 && done < length) gaps.push([done, Math.min(a, length)]);
    done = Math.max(done, b);
  }
  return gaps.map(([a, b]) => project().addWall(floor.id, { start: at(a), end: at(b), height: size.height ?? floor.height, thickness: size.thickness }));
}

const roomSpec = z.object({
  name: z.string().max(60),
  corners: z.array(point).min(3).max(60).describe('Outline along the wall centre lines, in order. Neighbouring rooms share the same corners'),
});
const openingSpec = {
  width: z.number().min(0.2).max(30).optional(),
  height: z.number().min(0.2).max(20).optional(),
  sill: z.number().min(0).max(30).optional().describe('Height of the bottom edge; 0 for doors'),
  style: z.enum(['panel', 'flush', 'glazed', 'sliding', 'casement', 'grid', 'picture']).optional().describe('First four are for doors, last three for windows'),
  material: z.string().optional().describe('Frame and leaf'),
  flipHinge: z.boolean().optional(),
  flipSwing: z.boolean().optional().describe('Opens to the other side of the wall'),
};

export const editWalls = defineTool({
  name: 'edit_walls',
  description:
    'Builds and changes walls, doors and windows. For a new layout give `rooms` with their outlines: walls come from them, a wall between two rooms is made once, and the rooms get their names. ' +
    'Doors and windows go to the wall nearest to the point given. Order inside one call: remove, push, rooms, walls, openings, changes. Returns the new ids and the rooms that now exist.',
  input: z.object({
    storey,
    remove: z.array(z.string()).max(300).optional().describe('Ids of walls, doors or windows'),
    clear: z.boolean().optional().describe('First remove every wall, opening and item of this storey'),
    push: z.array(z.object({ wall: z.string(), by: point })).max(60).optional().describe('Moves a wall sideways by [dx, dy]; walls joined to it, doors and windows follow'),
    moveCorners: z.array(z.object({ from: point, to: point })).max(60).optional().describe('Every wall that ends there follows'),
    rooms: z.array(roomSpec).max(80).optional(),
    walls: z.array(z.object({ from: point, to: point, thickness: thickness.optional(), height: height.optional() })).max(300).optional(),
    outerThickness: thickness.optional().describe('For walls made from `rooms` with a room on one side only'),
    innerThickness: thickness.optional(),
    openings: z.array(z.object({ kind: z.enum(['door', 'window', 'opening']), at: point, ...openingSpec })).max(200).optional(),
    changeOpenings: z.array(z.object({ id: z.string(), at: point.optional(), ...openingSpec })).max(100).optional(),
    changeWalls: z.array(z.object({ id: z.string(), thickness: thickness.optional(), height: height.optional() })).max(200).optional(),
  }),
  run: (input, { floorId }) => {
    const ps = project();
    const floor = floorBy(input.storey, floorId);
    const notes: string[] = [];
    if (input.clear) {
      ps.removeItems(floor.id, floor.items.map((i) => i.id));
      ps.removeWalls(floor.id, floor.walls.map((w) => w.id));
    }
    for (const ref of input.remove ?? []) {
      const { walls, openings } = fresh(floor);
      const opening = openings.find((o) => o.id === ref || short(o.id) === ref);
      if (opening) ps.removeOpenings(floor.id, [opening.id]);
      else ps.removeWalls(floor.id, [find(walls, ref, 'wall, door or window').id]);
    }
    const reshape = ({ walls, openings }: Pick<Floor, 'walls' | 'openings'>) => ps.setWalls(floor.id, walls, openings);
    for (const p of input.push ?? []) reshape(moveWall(fresh(floor), find(fresh(floor).walls, p.wall, 'wall').id, vec(p.by), 0.01));
    for (const c of input.moveCorners ?? []) {
      const now = fresh(floor);
      const moved = moveCorner(now, vec(c.from), vec(c.to));
      if (moved.walls.every((w, i) => w === now.walls[i])) throw new Error(`No wall ends at [${c.from}]. Call read_project for the corners.`);
      reshape(moved);
    }

    const made = new Set<Id>();
    for (const room of input.rooms ?? [])
      room.corners.forEach((c, i) => {
        for (const id of addWall(floor, vec(c), vec(room.corners[(i + 1) % room.corners.length]), { thickness: input.innerThickness ?? 0.12 })) made.add(id);
      });
    for (const w of input.walls ?? []) addWall(floor, vec(w.from), vec(w.to), w);
    for (const w of input.changeWalls ?? []) {
      const { id, thickness: t, height: h } = w;
      ps.updateWall(floor.id, find(fresh(floor).walls, id, 'wall').id, { ...(t && { thickness: t }), ...(h && { height: h }) });
    }

    let now = detectRoomsNow(floor.id);
    if (made.size) {
      const outside = now.walls.filter((w) => made.has(w.id) && wallFaces(now, w).some((f) => !f.room));
      for (const w of outside) ps.updateWall(floor.id, w.id, { thickness: input.outerThickness ?? 0.25 });
      now = fresh(floor);
    }
    for (const spec of input.rooms ?? []) {
      const middle = centre(spec.corners.map(vec));
      const room = now.rooms.reduce<{ id: Id; d: number } | null>((best, r) => {
        const c = centre(r.boundary);
        const d = Math.hypot(c.x - middle.x, c.y - middle.y);
        return !best || d < best.d ? { id: r.id, d } : best;
      }, null);
      if (room && room.d < 1) ps.updateRoom(floor.id, room.id, { name: spec.name });
      else notes.push(`"${spec.name}" did not become a room: its outline does not close`);
    }

    const openings: string[] = [];
    for (const o of input.openings ?? []) {
      const hit = nearestWall(vec(o.at), fresh(floor).walls, 1);
      if (!hit) {
        notes.push(`No wall near [${o.at}] for the ${o.kind}`);
        continue;
      }
      const size = DEFAULT_DIMS[o.kind];
      const width = o.width ?? size.width;
      if (width > wallLength(hit.wall)) notes.push(`The ${o.kind} at [${o.at}] is wider than its wall`);
      const id = ps.addOpening(floor.id, {
        kind: o.kind, hostWallId: hit.wallId, offset: clampOffset(hit.offset, width, wallLength(hit.wall)), width,
        height: Math.min(o.height ?? size.height, hit.wall.height - (o.sill ?? size.sillHeight)), sillHeight: o.sill ?? size.sillHeight, style: o.style,
        ...(o.material && { materialId: materialId(o.material) }), ...(o.flipHinge && { flipHinge: true }), ...(o.flipSwing && { flipFacing: true }),
      });
      openings.push(short(id));
    }
    for (const o of input.changeOpenings ?? []) {
      const { walls, openings: all } = fresh(floor);
      const old = find(all, o.id, 'door or window');
      const hit = o.at ? nearestWall(vec(o.at), walls, 1) : null;
      if (o.at && !hit) throw new Error(`There is no wall near [${o.at}].`);
      const wall = hit?.wall ?? walls.find((w) => w.id === old.hostWallId)!;
      const width = o.width ?? old.width;
      ps.updateOpening(floor.id, old.id, {
        width, hostWallId: wall.id, offset: clampOffset(hit?.offset ?? old.offset, width, wallLength(wall)),
        ...(o.height && { height: o.height }), ...(o.sill !== undefined && { sillHeight: o.sill }), ...(o.style && { style: o.style }),
        ...(o.material && { materialId: materialId(o.material) }), ...(o.flipHinge !== undefined && { flipHinge: o.flipHinge }), ...(o.flipSwing !== undefined && { flipFacing: o.flipSwing }),
      });
    }

    if (input.rooms) useViewStore.getState().fitPlan();
    now = fresh(floor);
    return {
      walls: now.walls.map((w) => ({ id: short(w.id), from: pt(w.start), to: pt(w.end) })).slice(0, 200),
      rooms: now.rooms.map((r) => ({ id: short(r.id), name: r.name, area: round(r.areaSqm) })),
      newOpenings: openings,
      ...(notes.length && { notes }),
    };
  },
});

const centre = (poly: Vec2[]): Vec2 => {
  let [a, x, y] = [0, 0, 0];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const k = p.x * q.y - q.x * p.y;
    [a, x, y] = [a + k, x + (p.x + q.x) * k, y + (p.y + q.y) * k];
  });
  return Math.abs(a) < 1e-9 ? poly[0] : { x: x / (3 * a), y: y / (3 * a) };
};

export const editRooms = defineTool({
  name: 'edit_rooms',
  description:
    'Names rooms and changes how they look: floor, walls and ceiling by material id, material name or colour ("#8fa08a" becomes a wall paint), or a whole design style (see find_catalog), which also refinishes the furniture. ' +
    'Leave out `room` to change every room of the storey.',
  input: z.object({
    storey,
    changes: z.array(z.object({
      room: z.string().optional().describe('Name or id'),
      name: z.string().max(60).optional().describe('New name'),
      style: z.string().optional().describe('Design style id, applied before the materials below'),
      floor: z.string().optional(),
      walls: z.string().optional(),
      ceiling: z.string().optional(),
    })).min(1).max(60),
  }),
  run: ({ storey: ref, changes }, { floorId }) => {
    const ps = project();
    const floor = detectRoomsNow(floorBy(ref, floorId).id);
    if (!floor.rooms.length) throw new Error('This storey has no rooms yet. Draw walls that close with edit_walls first.');
    for (const c of changes) {
      const now = fresh(floor);
      const rooms = c.room ? [roomBy(now, c.room)] : now.rooms;
      if (c.style) {
        const style = DESIGN_STYLES.find((s) => s.id === c.style || s.name.toLowerCase() === c.style!.toLowerCase());
        if (!style) throw new Error(`There is no style "${c.style}". Styles: ${DESIGN_STYLES.map((s) => s.id).join(', ')}.`);
        applyStyle(style, now, c.room ? rooms[0] : undefined);
      }
      const finish = { floor: c.floor && materialId(c.floor), walls: c.walls && materialId(c.walls), ceiling: c.ceiling && materialId(c.ceiling) };
      for (const r of rooms) {
        ps.updateRoom(floor.id, r.id, {
          ...(c.name && c.room && { name: c.name }), ...(finish.floor && { floorMaterialId: finish.floor }), ...(finish.ceiling && { ceilingMaterialId: finish.ceiling }),
        });
        if (finish.walls) paintRoomWalls(fresh(floor), r, finish.walls);
      }
    }
    return { rooms: fresh(floor).rooms.map((r) => ({ id: short(r.id), name: r.name, area: round(r.areaSqm), floor: short(r.floorMaterialId) })) };
  },
});

export const editStoreys = defineTool({
  name: 'edit_storeys',
  description: 'Adds, renames, resizes, removes or shows a storey. A new storey goes on top and becomes the one being edited.',
  input: z.object({
    add: z.object({ name: z.string().max(60).optional(), sameOuterWalls: z.boolean().optional().describe('Start with the outer walls and windows of the storey below'), height: height.optional() }).optional(),
    change: z.object({ storey: z.string(), name: z.string().max(60).optional(), height: height.optional() }).optional(),
    remove: z.string().optional(),
    show: z.string().optional(),
  }),
  run: ({ add, change, remove, show }, { floorId }) => {
    const ps = project();
    if (remove) {
      if (ps.doc.building.floors.length === 1) throw new Error('A project keeps at least one storey. Clear it with edit_walls instead.');
      ps.removeFloor(floorBy(remove, floorId).id);
    }
    if (change) {
      const floor = floorBy(change.storey, floorId);
      if (change.height) ps.updateFloor(floor.id, { height: change.height });
      if (change.name) ps.renameFloor(floor.id, change.name);
    }
    if (add) {
      const id = ps.addFloor({ likeBelow: add.sameOuterWalls });
      if (add.height) ps.updateFloor(id, { height: add.height });
      if (add.name) ps.renameFloor(id, add.name);
      detectRoomsNow(id);
      useViewStore.getState().setActiveFloor(id);
    }
    if (show) useViewStore.getState().setActiveFloor(floorBy(show, floorId).id);
    const { floors } = project().doc.building;
    const active = useViewStore.getState().activeFloorId;
    if (!floors.some((f) => f.id === active)) useViewStore.getState().setActiveFloor(floors[0].id);
    return { storeys: floors.map((f) => ({ id: short(f.id), name: f.name, height: f.height, onScreen: f.id === useViewStore.getState().activeFloorId || undefined })) };
  },
});
