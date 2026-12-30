import type { AssistantTool } from '../assistant/types';
import { newId } from '../lib/id';
import { getFloor, useProjectStore } from '../state/projectStore';
import type { AnimationTrack, CustomObject, Film, FilmShot, Id, ObjectAnimation, ServiceSystem, Vec3 } from '../types/model';
import { addFilm, addReadyMade } from './films/filmActions';
import { playFilm, useFilmStore } from './films/filmStore';
import { filmLength, type CameraPose } from './films/path';
import { READY_MADE, systemsIn, type ReadyMadeId } from './films/readyMade';
import { around, arrival, clearOfTrees, findRoom, massOf, paced, roomShot, walkShot, withIds, type Mass, type Shot } from './films/shots';
import { route } from './films/plan';
import { SYSTEM_ORDER } from './films/systems';
import { addMovement, MOVEMENTS, type PresetId } from './objects/presets';
import { partsOf, sameTarget, targetName, type Target } from './objects/targets';

/**
 * What Claude can do with movement: tools that write ordinary tracks and shots. Input comes from a model, so
 * everything is checked here, and errors say what to do instead.
 */

const DEG = Math.PI / 180;
const MAX_TRACKS = 60;
const MAX_KEYS = 64;
const MAX_SHOTS = 30;

type Input = Record<string, unknown>;

const doc = () => useProjectStore.getState().doc;

function finite(v: unknown, what: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error(`${what} must be a number from ${min} to ${max}.`);
  return v;
}

function oneOf<T extends string>(v: unknown, what: string, options: readonly T[], fallback?: T): T {
  if (v === undefined && fallback !== undefined) return fallback;
  if (!options.includes(v as T)) throw new Error(`${what} must be one of: ${options.join(', ')}.`);
  return v as T;
}

function triple(v: unknown, what: string): [number, number, number] {
  if (!Array.isArray(v) || v.length !== 3) throw new Error(`${what} must be [x, y, z] in metres.`);
  return v.map((n) => finite(n, what, -1000, 1000)) as [number, number, number];
}

function pair(v: unknown, what: string, min: number, max: number): [number, number] {
  if (typeof v === 'number') return [finite(v, what, min, max), v];
  if (!Array.isArray(v) || v.length !== 2) throw new Error(`${what} must be [from, to].`);
  return v.map((n) => finite(n, what, min, max)) as [number, number];
}

const list = (v: unknown, what: string, max: number): Input[] => {
  if (!Array.isArray(v) || !v.length || v.length > max || v.some((x) => !x || typeof x !== 'object')) throw new Error(`${what} must be a list of 1 to ${max} objects.`);
  return v as Input[];
};

// --- animate_object ------------------------------------------------------------------------------------------

function findObject(ref: unknown): CustomObject {
  const { customObjects } = doc();
  const want = String(ref ?? '').trim().toLowerCase();
  const found = customObjects.find((o) => o.id === ref) ?? customObjects.findLast((o) => o.name.toLowerCase() === want);
  if (found) return found;
  const names = customObjects.map((o) => `"${o.name}"`).join(', ');
  throw new Error(names ? `No custom object "${String(ref)}". There are: ${names}.` : 'There are no custom objects yet. Make one first; catalog furniture cannot be animated.');
}

function findTarget(object: CustomObject, name: unknown): Target {
  if (name === undefined || name === '' || name === 'object') return { kind: 'object' };
  const want = String(name).trim().toLowerCase();
  const group = object.parts.find((p) => p.group?.toLowerCase() === want)?.group;
  if (group) return { kind: 'group', name: group };
  const part = object.parts.find((p) => p.id === name) ?? object.parts.find((p) => p.name.toLowerCase() === want);
  if (part) return { kind: 'part', id: part.id };
  const known = [...new Set(object.parts.flatMap((p) => (p.group ? [p.group, p.name] : [p.name])))].slice(0, 40).join(', ');
  throw new Error(`"${object.name}" has no part or group "${String(name)}". It has: ${known}. Use "object" for all of it.`);
}

function readTrack(object: CustomObject, input: Input, duration: number): AnimationTrack {
  const channel = oneOf(input.channel, 'channel', ['move', 'turn', 'size'] as const);
  const k = channel === 'turn' ? DEG : 1;
  const [lo, hi] = channel === 'size' ? [0, 20] : channel === 'turn' ? [-36000, 36000] : [-200, 200];
  if (!Array.isArray(input.keys) || input.keys.length < 2 || input.keys.length > MAX_KEYS) throw new Error(`keys must be a list of 2 to ${MAX_KEYS} [seconds, value] pairs.`);
  const keys = input.keys.map((key: unknown) => {
    const [t, v] = Array.isArray(key) ? key : [(key as Input | null)?.t, (key as Input | null)?.v];
    return { t: finite(t, 'the time of a key', 0, duration), v: finite(v, 'the value of a key', lo, hi) * k };
  });
  if (keys.some((x, i) => i > 0 && x.t <= keys[i - 1].t)) throw new Error('The times in keys must go up.');
  const p = input.pivot === undefined ? undefined : triple(input.pivot, 'pivot');
  return {
    id: newId(),
    target: findTarget(object, input.target),
    channel,
    axis: oneOf(input.axis, 'axis', ['x', 'y', 'z'] as const),
    keys,
    easing: oneOf(input.easing, 'easing', ['linear', 'smooth', 'bounce', 'step'] as const, 'smooth'),
    ...(p && { pivot: { x: p[0], y: p[1], z: p[2] } satisfies Vec3 }),
  };
}

function describe(o: CustomObject): Input {
  const a = o.animation;
  return {
    object: o.id, name: o.name,
    ...(a ? { duration: a.duration, repeat: a.repeat, trigger: a.trigger, movements: a.tracks.map((t) => `${targetName(t.target, o.parts)}: ${t.channel} ${t.axis}, ${t.keys.length} keys`) } : { movements: [] }),
  };
}

const animateObject: AssistantTool = {
  name: 'animate_object',
  description:
    'Make a custom object (made in this project, not catalog furniture) move: spinning fans, opening gates, conveyors, swaying branches, machines. ' +
    'Give either `preset` for one ready-made movement, or `tracks` for your own keyframes. Groups carry their parts, the whole object carries its groups, so build machines from nested movements ' +
    '(arm group turns, hand part turns on it). Coordinates are object-local: x right, y up, z to the front, origin on the floor in the middle. ' +
    'move adds metres, turn adds degrees, size is a factor (1 = normal). A loop must end where it began (or a whole turn further). ' +
    'A hinge needs `pivot`, a point on its axis; otherwise the target turns around its own centre. Tracks replace earlier ones of the same target, channel and axis; ' +
    'replace:true clears all first; `tracks: []` with replace:true stops the object. Returns the movements it has now.',
  inputSchema: {
    type: 'object',
    properties: {
      object: { type: 'string', description: 'Name or id of the custom object' },
      preset: { type: 'string', enum: MOVEMENTS.map((m) => m.id), description: MOVEMENTS.map((m) => `${m.id}: ${m.hint.toLowerCase()}`).join('; ') },
      target: { type: 'string', description: 'With preset: name of a part or group; leave out for the whole object' },
      duration: { type: 'number', description: 'Seconds of one round. Default: the preset\'s, or the last key' },
      repeat: { type: 'string', enum: ['loop', 'pingpong', 'once'], description: 'once: plays to the end and, for near and click, back again' },
      trigger: { type: 'string', enum: ['always', 'near', 'click'], description: 'near: while somebody is close' },
      tracks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            target: { type: 'string', description: 'Part or group name, or "object"' },
            channel: { type: 'string', enum: ['move', 'turn', 'size'] },
            axis: { type: 'string', enum: ['x', 'y', 'z'] },
            keys: { type: 'array', description: '[seconds, value] pairs, times going up', items: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 } },
            easing: { type: 'string', enum: ['linear', 'smooth', 'bounce', 'step'] },
            pivot: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          },
          required: ['target', 'channel', 'axis', 'keys'],
        },
      },
      replace: { type: 'boolean' },
    },
    required: ['object'],
  },
  run: (input) => {
    const found = findObject(input.object);
    const object: CustomObject = input.replace ? { ...found, animation: undefined } : found;
    const own = {
      ...(input.repeat !== undefined && { repeat: oneOf(input.repeat, 'repeat', ['loop', 'pingpong', 'once'] as const) }),
      ...(input.trigger !== undefined && { trigger: oneOf(input.trigger, 'trigger', ['always', 'near', 'click'] as const) }),
    };
    let animation: ObjectAnimation | undefined = object.animation;
    if (input.preset !== undefined) {
      const target = findTarget(object, input.target);
      if (!partsOf(target, object.parts).length) throw new Error(`"${object.name}" has no parts yet.`);
      animation = addMovement(object, oneOf(input.preset, 'preset', MOVEMENTS.map((m) => m.id) as PresetId[]), target);
      if (input.duration !== undefined) {
        const k = finite(input.duration, 'duration', 0.1, 600) / animation.duration;
        animation = { ...animation, duration: animation.duration * k, tracks: animation.tracks.map((t) => ({ ...t, keys: t.keys.map((x) => ({ t: x.t * k, v: x.v })) })) };
      }
    }
    if (Array.isArray(input.tracks) && input.tracks.length) {
      const raw = list(input.tracks, 'tracks', MAX_TRACKS);
      const last = Math.max(0, ...raw.flatMap((t) => (Array.isArray(t.keys) ? t.keys.map((k: unknown) => Number(Array.isArray(k) ? k[0] : (k as Input | null)?.t) || 0) : [])));
      const duration = input.duration !== undefined ? finite(input.duration, 'duration', 0.1, 600) : Math.max(0.1, last, animation?.duration ?? 0);
      const tracks = raw.map((t) => readTrack(object, t, duration));
      const kept = (animation?.tracks ?? []).filter((a) => !tracks.some((b) => sameTarget(a.target, b.target) && a.channel === b.channel && a.axis === b.axis));
      if (kept.length + tracks.length > MAX_TRACKS) throw new Error(`An object can have at most ${MAX_TRACKS} tracks. Move groups instead of single parts.`);
      animation = { duration, repeat: animation?.repeat ?? 'loop', trigger: animation?.trigger ?? 'always', tracks: [...kept, ...tracks] };
    }
    if (animation) animation = { ...animation, ...own };
    if (animation === found.animation) throw new Error('Nothing to change. Give preset, tracks, repeat or trigger, or replace:true to stop the object.');
    const next = { ...found, animation: animation?.tracks.length ? animation : undefined };
    useProjectStore.getState().upsertCustomObject(next);
    return describe(next);
  },
};

// --- make_film -----------------------------------------------------------------------------------------------

const MOVES = ['orbit', 'rise', 'approach', 'above', 'walk', 'still'] as const;

function outside(mass: Mass, move: (typeof MOVES)[number], n: number): Pick<Shot, 'camera' | 'fov'> {
  const at = -50 + n * 70; // each shot from another side
  if (move === 'above') return around(mass, { from: at, to: at + 45, pitch: [52, 52], distance: [1.05, 1.05] });
  if (move === 'rise') return around(mass, clearOfTrees(mass, { from: at, to: at + 15, pitch: [6, 34], distance: [1, 1.3] }));
  if (move === 'approach') return around(mass, { from: 0, to: 10, pitch: [16, 8], distance: [1.9, 0.95] });
  const orbit = around(mass, clearOfTrees(mass, { from: at, to: at + 60, pitch: [18, 14] }));
  return move === 'still' ? { ...orbit, camera: [orbit.camera[0]] } : orbit;
}

function subjectShot(input: Input, floorId: Id, n: number): Pick<Shot, 'camera' | 'fov'> & { seconds: number } {
  const all = doc();
  if (input.camera !== undefined) {
    const points = list(input.camera, 'camera', 24).map((c): CameraPose => ({ position: triple(c.position, 'position'), target: triple(c.target, 'target') }));
    if (points.some(({ position: p, target: t }) => Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]) < 0.05)) throw new Error('target must be a point in front of the camera, not where it stands.');
    return { camera: points, fov: 55, seconds: paced(points, 1.5, 3, 15) };
  }
  const subject = String(input.subject ?? 'overall').trim();
  const move = oneOf(input.move, 'move', MOVES, 'orbit');
  if (subject.toLowerCase() === 'overall') return { ...outside(massOf(all), move, n), seconds: 7 };
  if (subject.toLowerCase() === 'entrance') {
    const door = arrival(all);
    if (!door) throw new Error('There is no outside door that leads into a room. Use a room name or "overall".');
    return { ...door.shot, seconds: paced(door.shot.camera, 1.2, 6) };
  }
  const storey = all.building.floors.find((f) => f.id === subject || f.name.toLowerCase() === subject.toLowerCase());
  if (storey) {
    // over the storey, looking steeply down: that takes the roof off
    const mass = massOf({ ...all, building: { ...all.building, floors: [storey] } });
    return { ...around({ ...mass, height: storey.elevation + storey.height }, { from: -40 + n * 40, to: 10 + n * 40, pitch: [52, 52] }), seconds: 7 };
  }
  const found = findRoom(all, subject);
  if (!found) {
    const rooms = all.building.floors.flatMap((f) => f.rooms.map((r) => r.name)).join(', ');
    throw new Error(`There is no room or storey "${subject}". Subjects: overall, entrance${rooms ? `, ${rooms}` : ''}${all.building.floors.map((f) => `, ${f.name}`).join('')}.`);
  }
  if (move === 'walk') {
    const start = findRoom({ building: { ...all.building, floors: [getFloor(all, floorId) ?? found.floor] } }, String(input.from ?? ''));
    if (input.from !== undefined && !start) throw new Error(`There is no room "${String(input.from)}" to walk from.`);
    const view = roomShot(all, found.floor, found.room).camera;
    if (start && start.floor === found.floor) {
      const a = roomShot(all, start.floor, start.room).camera;
      const path = route(found.floor, { x: a[1].position[0], y: a[1].position[2] }, { x: view[1].position[0], y: view[1].position[2] });
      if (!path) throw new Error(`No doors lead from "${start.room.name}" to "${found.room.name}".`);
      const shot = walkShot(found.floor, path, { x: view[1].target[0], y: view[1].target[2] });
      return { ...shot, seconds: paced(shot.camera, 1.2, 4) };
    }
  }
  const shot = roomShot(all, found.floor, found.room);
  return { ...shot, camera: move === 'still' ? [shot.camera[0]] : shot.camera, seconds: 6 };
}

function readShot(input: Input, floorId: Id, n: number): Shot {
  const { seconds, ...view } = subjectShot(input, floorId, n);
  const systems = input.systems === undefined ? undefined : (Array.isArray(input.systems) ? input.systems : [input.systems]).map((s) => oneOf<ServiceSystem>(s, 'systems', SYSTEM_ORDER));
  if (systems?.length) {
    const have = systemsIn(doc());
    const none = systems.filter((s) => !have.includes(s));
    if (none.length) throw new Error(`The project has no ${none.join(', ')} yet. It has: ${have.join(', ') || 'no services'}. Add them before filming.`);
  }
  return {
    ...view,
    duration: input.duration === undefined ? seconds : finite(input.duration, 'duration', 0.5, 120),
    ...(input.fov !== undefined && { fov: finite(input.fov, 'fov', 15, 100) }),
    ...(typeof input.caption === 'string' && input.caption.trim() && { caption: input.caption.trim().slice(0, 160) }),
    ...(input.time !== undefined && { timeOfDay: pair(input.time, 'time', 0, 24) }),
    ...(input.build !== undefined && { build: pair(input.build, 'build', 0, 1) }),
    ...(systems?.length && { systems }),
  };
}

const outline = (film: Film): Input => ({
  film: film.id, name: film.name, seconds: Math.round(filmLength(film)),
  shots: film.shots.map((s: FilmShot, i) => `${i + 1}. ${s.caption ?? 'no caption'}, ${s.duration} s`),
});

const makeFilm: AssistantTool = {
  name: 'make_film',
  description:
    'Make a short film of the project: camera moves with captions, passing hours, the building going up, or pipes and wires shown through the walls. ' +
    'Either `ready_made` (flythrough: around and through the rooms; building: construction from bare ground; daynight; services: each system explained), or your own `shots`. ' +
    'A shot films a `subject`, and the camera path is worked out so it keeps out of walls: "overall", "entrance" (in through the front door), a room name, or a storey name (seen from above without roof). ' +
    'Or give `camera` points yourself in world metres: [x, height, y] with x, y as on the plan. Looking down more than 40 degrees takes the roof off. ' +
    'Good films have 4 to 10 shots of 4 to 9 s and short captions that explain. Returns the film id and its shots; then call play_film.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      ready_made: { type: 'string', enum: READY_MADE.map((r) => r.id) },
      shots: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            subject: { type: 'string', description: 'overall, entrance, or the name of a room or storey' },
            move: { type: 'string', enum: [...MOVES], description: 'overall: orbit, rise, approach, above, still. Rooms: walk (with from) or still; default is a slow move into the room' },
            from: { type: 'string', description: 'With move walk: room to start in; the path goes through the doors' },
            camera: {
              type: 'array',
              items: { type: 'object', properties: { position: { type: 'array', items: { type: 'number' } }, target: { type: 'array', items: { type: 'number' } } }, required: ['position', 'target'] },
            },
            duration: { type: 'number', description: 'Seconds' },
            caption: { type: 'string' },
            time: { type: 'array', items: { type: 'number' }, description: '[from, to] hour of the day, 0 to 24' },
            build: { type: 'array', items: { type: 'number' }, description: '[from, to] how much stands: 0 bare ground, 1 finished' },
            systems: { type: 'array', items: { type: 'string', enum: SYSTEM_ORDER } },
            fov: { type: 'number' },
          },
        },
      },
    },
  },
  run: (input, { floorId }) => {
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
    if (input.ready_made !== undefined) {
      const id = oneOf(input.ready_made, 'ready_made', READY_MADE.map((r) => r.id) as ReadyMadeId[]);
      const film = addReadyMade(id);
      if (!name) return outline(film);
      const { films } = doc();
      useProjectStore.getState().setFilms(films.map((f) => (f.id === film.id ? { ...f, name } : f)));
      return outline({ ...film, name });
    }
    const shots = list(input.shots, 'shots', MAX_SHOTS).map((s, i) => readShot(s, floorId, i));
    return outline(addFilm({ id: newId(), name: name || 'Film', shots: withIds(shots) }));
  },
};

// --- play_film -----------------------------------------------------------------------------------------------

const play: AssistantTool = {
  name: 'play_film',
  description: 'Play a film of the project on screen, in the 3D view. Give its name or id; without one it plays the newest. The person can pause and go full screen. ' +
    'With `save` it is written to a video file (MP4) instead, which lands in the downloads of the browser where the app is open; use it when they want the video. Returns at once.',
  inputSchema: { type: 'object', properties: { film: { type: 'string' }, save: { type: 'boolean', description: 'Save as a video file' } } },
  readOnly: true,
  run: (input) => {
    const { films } = doc();
    const want = String(input.film ?? '').trim();
    const film = want ? (films.find((f) => f.id === want) ?? films.findLast((f) => f.name.toLowerCase() === want.toLowerCase())) : films.at(-1);
    if (!film) throw new Error(films.length ? `No film "${want}". There are: ${films.map((f) => f.name).join(', ')}.` : 'There are no films yet. Make one with make_film.');
    useFilmStore.getState().set({ chosen: film.id, shotId: null, open: true });
    const seconds = Math.round(filmLength(film));
    if (input.save !== true) {
      playFilm(film);
      return { playing: film.name, seconds };
    }
    playFilm(film, { save: true });
    return {
      saving: film.name, seconds,
      // browsers draw nothing in a tab that is not on screen
      tell_the_person: `The video is being made in the Floor Plan Studio tab${globalThis.document?.hidden ? ', which is in the background: they have to bring it to the front, or nothing happens' : ''}. Keep that tab in front until the file appears in the browser's downloads. This takes a few times as long as the film. The file cannot be sent into this chat.`,
    };
  },
};

export const animationTools: AssistantTool[] = [animateObject, makeFilm, play];
