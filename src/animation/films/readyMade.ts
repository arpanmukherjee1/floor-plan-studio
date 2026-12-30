import { newId } from '../../lib/id';
import { SYSTEM_ORDER } from './systems';
import type { ProjectDoc } from '../../state/projectStore';
import type { Film, ServiceSystem } from '../../types/model';
import { around, arrival, clearOfTrees, frontDoor, inWalkingOrder, massOf, paced, roomShot, showRooms, withIds, type Shot } from './shots';
import { buildStages } from './stages';

/** Films made from the project itself. They end up as ordinary films, so every shot can be changed. */

export type ReadyMadeId = 'flythrough' | 'building' | 'daynight' | 'services';

export const READY_MADE: { id: ReadyMadeId; name: string; hint: string }[] = [
  { id: 'flythrough', name: 'Fly-through', hint: 'Around the building and through its rooms' },
  { id: 'building', name: "How it's built", hint: 'From bare ground to the finished building' },
  { id: 'daynight', name: 'Day to night', hint: 'One day, from morning sun to lit windows' },
  { id: 'services', name: 'Inside the walls', hint: 'Wiring, water and drains, one after the other' },
];

const SYSTEM_CAPTIONS: Record<ServiceSystem, string> = {
  power: 'Electricity: sockets and appliances',
  lighting: 'Lighting circuits and switches',
  data: 'Network and television',
  coldWater: 'Cold water',
  hotWater: 'Hot water',
  drainage: 'Waste water',
  rainwater: 'Rainwater',
  ventilation: 'Ventilation',
  heating: 'Heating',
  gas: 'Gas',
  fire: 'Fire safety',
};

export function systemsIn(doc: Pick<ProjectDoc, 'building'>): ServiceSystem[] {
  const used = new Set(doc.building.floors.flatMap((f) => [...(f.services?.points ?? []), ...(f.services?.runs ?? [])].map((x) => x.system)));
  return SYSTEM_ORDER.filter((s) => used.has(s));
}

/** Why a film cannot be made yet, or null. */
export function missingFor(id: ReadyMadeId, doc: Pick<ProjectDoc, 'building' | 'site'>): string | null {
  const { floors } = doc.building;
  const any = floors.some((f) => f.walls.length || f.structure?.length);
  if (id === 'services' && !systemsIn(doc).length) return 'Add wiring, water or drains first';
  return any || doc.site.zones.length ? null : 'Draw something first';
}

function flythrough(doc: ProjectDoc): Shot[] {
  const mass = massOf(doc);
  const intro = around(mass, clearOfTrees(mass, { from: -50, to: 25, pitch: [20, 12], distance: [1.25, 1] }));
  const shots: Shot[] = [{ ...intro, duration: 9 }];
  const door = arrival(doc);
  if (door) shots.push({ ...door.shot, duration: paced(door.shot.camera, 1.2, 6), caption: 'Come in' });
  for (const { floor, room } of inWalkingOrder(showRooms(doc), frontDoor(doc)?.at)) {
    const shot = roomShot(doc, floor, room);
    shots.push({ ...shot, duration: 6, caption: room.name });
  }
  shots.push({ ...around(mass, clearOfTrees(mass, { from: 150, to: 215, pitch: [14, 30], distance: [1, 1.35] })), duration: 8 });
  return shots;
}

function building(doc: ProjectDoc): Shot[] {
  const mass = massOf(doc);
  const stages = buildStages(doc);
  // one flight cut into a shot per stage, so the camera never jumps
  const sweep = 160;
  const shots = stages.map((s): Shot => {
    const from = -70 + sweep * s.from;
    const to = -70 + sweep * s.to;
    const pitch = (b: number) => 38 - 12 * b;
    return {
      ...around(mass, { from, to, pitch: [pitch(s.from), pitch(s.to)], distance: [1.25, 1.25] }),
      duration: Math.max(3, Math.round((s.to - s.from) * 34)),
      caption: s.label,
      build: [s.from, s.to],
    };
  });
  if (!shots.length) return [];
  return [...shots, { ...around(mass, { from: 90, to: 130, pitch: [26, 14], distance: [1.25, 1.05] }), duration: 6, caption: 'Finished' }];
}

function daynight(doc: ProjectDoc): Shot[] {
  const mass = massOf(doc);
  // one flight over three shots, so the camera never jumps
  const arc = clearOfTrees(mass, { from: -55, to: 75, pitch: [16, 11] });
  const part = (a: number, b: number) => {
    const at = (k: number) => arc.from + (arc.to - arc.from) * k;
    const tilt = (k: number) => arc.pitch[0] + (arc.pitch[1] - arc.pitch[0]) * k;
    return around(mass, { from: at(a), to: at(b), pitch: [tilt(a), tilt(b)], distance: [1.1 - a * 0.15, 1.1 - b * 0.15] });
  };
  return [
    { ...part(0, 0.45), duration: 10, timeOfDay: [7, 13], caption: 'Morning' },
    { ...part(0.45, 0.8), duration: 9, timeOfDay: [13, 19], caption: 'Afternoon' },
    { ...part(0.8, 1), duration: 9, timeOfDay: [19, 22], caption: 'Evening' },
  ];
}

function services(doc: ProjectDoc): Shot[] {
  const mass = massOf(doc);
  const systems = systemsIn(doc);
  if (!systems.length) return [];
  const sweep = 200 / (systems.length + 1);
  const shot = (i: number): Pick<Shot, 'camera' | 'fov'> => around(mass, { from: -60 + sweep * i, to: -60 + sweep * (i + 1), pitch: [48, 48], distance: [1.05, 1.05] });
  return [...systems.map((s, i): Shot => ({ ...shot(i), duration: 5, caption: SYSTEM_CAPTIONS[s], systems: [s] })), { ...shot(systems.length), duration: 6, caption: 'All together', systems }];
}

export function readyMade(id: ReadyMadeId, doc: ProjectDoc): Film {
  const shots = { flythrough, building, daynight, services }[id](doc);
  if (!shots.length) throw new Error(missingFor(id, doc) ?? 'There is nothing to film yet. Draw some walls first.');
  return { id: newId(), name: READY_MADE.find((r) => r.id === id)!.name, shots: withIds(shots) };
}
