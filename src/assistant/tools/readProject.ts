import { z } from 'zod';
import { pointInPolygon } from '../../geometry/roomFaces';
import { openingCenter } from '../../geometry/openings';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { Floor } from '../../types/model';
import { defineTool } from './define';
import { degrees, doc, floorBy, footprint, project, pt, round, short, sourceRef } from './lookup';

const MANY = 250;

export const readProject = defineTool({
  name: 'read_project',
  description:
    'Reads the open project: storeys, and for one storey its walls, doors and windows, rooms and items with their ids, sizes and places, plus the grounds, custom objects and what the person has selected. ' +
    'Call it before changing anything that already exists. On a storey with very many items only a count per kind is given; name a room to get the ones in it.',
  input: z.object({
    storey: z.string().optional().describe('Name or id. Default: the one on screen'),
    room: z.string().optional().describe('Only the items in this room'),
  }),
  readOnly: true,
  run: ({ storey, room }, { floorId }) => describeProject(floorBy(storey, floorId), room),
});

export function describeProject(floor: Floor, roomRef?: string): Record<string, unknown> {
  const { building, site, customObjects, uploadedAssets, films } = doc();
  const { meta, settings } = project();
  const roomOf = (x: number, y: number) => floor.rooms.find((r) => pointInPolygon({ x, y }, r.boundary))?.name;
  let items = floor.items;
  if (roomRef) items = items.filter((i) => roomOf(i.transform.position.x, i.transform.position.z)?.toLowerCase() === roomRef.toLowerCase());
  const counts: Record<string, number> = {};
  if (items.length > MANY) for (const i of items) counts[sourceRef(i)] = (counts[sourceRef(i)] ?? 0) + 1;

  return {
    project: meta.name,
    units: 'metres, plan x to the right, y down the page',
    buildingCode: settings.buildingCode ?? 'eu',
    storeys: building.floors.map((f) => ({ id: short(f.id), name: f.name, height: f.height, elevation: round(f.elevation), walls: f.walls.length, items: f.items.length })),
    storey: floor.name,
    walls: floor.walls.map((w) => ({ id: short(w.id), from: pt(w.start), to: pt(w.end), thickness: w.thickness, height: w.height })),
    openings: floor.openings.map((o) => {
      const wall = floor.walls.find((w) => w.id === o.hostWallId);
      return { id: short(o.id), kind: o.kind, at: wall && pt(openingCenter(wall, o.offset)), wall: short(o.hostWallId), width: o.width, height: o.height, sill: o.sillHeight, style: o.style };
    }),
    rooms: floor.rooms.map((r) => ({ id: short(r.id), name: r.name, area: round(r.areaSqm), corners: r.boundary.map(pt), floor: short(r.floorMaterialId), ceiling: short(r.ceilingMaterialId) })),
    items:
      items.length > MANY
        ? { total: items.length, kinds: counts }
        : items.map((i) => {
            const { x, y, z: depth } = i.transform.position;
            const { w, d } = footprint(i);
            return {
              id: short(i.id), item: sourceRef(i), name: i.name, at: [round(x), round(depth)], turn: degrees(i.transform.rotationY), size: [round(w), round(d)],
              raised: y ? round(y) : undefined, room: roomOf(x, depth), materials: i.materialOverrides, locked: i.locked,
            };
          }),
    structure: floor.structure?.length ? `${floor.structure.length} members` : undefined,
    services: floor.services && { points: floor.services.points.length, runs: floor.services.runs.length, circuits: floor.services.circuits.length },
    grounds: {
      ground: site.groundMaterialId, facade: site.facadeMaterialId, roof: site.roof, sky: site.sky, timeOfDay: site.timeOfDay, northDeg: site.northDeg,
      zones: site.zones.map((z2) => ({ id: short(z2.id), kind: z2.kind, name: z2.name, corners: z2.boundary.map(pt), height: z2.height, material: short(z2.materialId), planting: z2.planting })),
      fences: site.fences.map((f) => ({ id: short(f.id), style: f.style, points: f.points.map(pt), height: f.height, material: short(f.materialId) })),
      markings: site.markings?.length || undefined,
    },
    customObjects: customObjects.map((o) => ({ id: short(o.id), name: o.name, parts: o.parts.length, animated: !!o.animation || undefined })),
    uploadedModels: uploadedAssets.length ? uploadedAssets.map((a) => ({ id: short(a.id), name: a.name })) : undefined,
    films: films.length ? films.map((f) => ({ id: short(f.id), name: f.name, shots: f.shots.length })) : undefined,
    selected: selection(),
  };
}

/** What the words "this" and "it" mean. */
export function selection(): string[] {
  const floor = floorBy(undefined, useViewStore.getState().activeFloorId ?? '');
  return useSelectionStore.getState().selection.slice(0, 20).map((ref) => {
    const item = ref.type === 'item' ? floor.items.find((i) => i.id === ref.id) : undefined;
    const room = ref.type === 'room' ? floor.rooms.find((r) => r.id === ref.id) : undefined;
    return `${ref.type} ${short(ref.id)}${item ? ` (${sourceRef(item)})` : room ? ` (${room.name})` : ''}`;
  });
}
