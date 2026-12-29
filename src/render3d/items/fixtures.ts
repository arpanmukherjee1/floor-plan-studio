/** Light sources built into catalog items (lamps). Position is item-local, metres. */
export interface FixtureLight {
  pos: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
}

const FIXTURES: Record<string, FixtureLight> = {
  'floor.lamp': { pos: [0, 1.5, 0], color: '#ffd7a1', intensity: 9, distance: 7 },
  'pendant.light': { pos: [0, 2.0, 0], color: '#ffd7a1', intensity: 13, distance: 8 },
};

export function getFixture(catalogId: string): FixtureLight | null {
  return FIXTURES[catalogId] ?? null;
}
