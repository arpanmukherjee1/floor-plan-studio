import type { PaperId } from './kit/paper';

export type SheetGroup = 'site' | 'plans' | 'elevations' | 'structure' | 'electrical' | 'water' | 'air' | 'schedules' | 'details';

export interface SetOptions {
  paper: PaperId;
  /** 1:n for plans; null picks the largest standard scale that fits the sheet. */
  scale: number | null;
  groups: SheetGroup[];
  revision: string;
}

export const GROUPS: { id: SheetGroup; name: string; hint: string }[] = [
  { id: 'site', name: 'Site plan', hint: 'Plot, garden, distances to the boundary' },
  { id: 'plans', name: 'Floor and roof plans', hint: 'With dimensions, door and window tags' },
  { id: 'elevations', name: 'Elevations and sections', hint: 'Four sides, two cuts' },
  { id: 'structure', name: 'Structure', hint: 'Foundations, walls, beams and slabs' },
  { id: 'electrical', name: 'Electrical', hint: 'Lighting, power, data, circuits' },
  { id: 'water', name: 'Water and drainage', hint: 'Pipes, falls, chambers, riser diagram' },
  { id: 'air', name: 'Ventilation and heating', hint: 'Fans, ducts, radiators' },
  { id: 'schedules', name: 'Schedules and quantities', hint: 'Doors, windows, finishes, materials' },
  { id: 'details', name: 'Details', hint: 'Wall, floor, roof and footing build-ups' },
];

export const DEFAULTS: SetOptions = { paper: 'A3', scale: null, groups: GROUPS.map((g) => g.id), revision: 'P1' };
