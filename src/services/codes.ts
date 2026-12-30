import type { BuildingCode } from '../types/model';

/**
 * Rules of thumb behind the proposal, per building code. They are starting values a designer would sketch with, taken from
 * the standards named in `basis`; none of them replaces the standard. Lengths m, pipes mm, cables mm2, air l/s.
 */

export interface CircuitRule {
  breaker: number;
  cable: number;
}

export interface CodeRules {
  id: BuildingCode;
  name: string;
  basis: { topic: string; standard: string }[];
  volts: number;
  /** Heights above the finished floor. */
  heights: { socket: number; worktop: number; switch: number; board: number; data: number; wallLamp: number; thermostat: number };
  sockets: {
    /** Outlets per room use; larger rooms get more (`areaPerSocket`). */
    min: Record<'living' | 'bedroom' | 'study' | 'dining' | 'kitchen' | 'utility' | 'circulation' | 'other', number>;
    areaPerSocket: number;
    /** Largest distance from any stretch of wall to an outlet, when the code sets one. */
    reach?: number;
    worktopSpacing: number;
    /** Clear of room corners. */
    corner: number;
    /** In rooms with a bath or shower: none, or beside the basin on a GFCI. */
    bathroom: 'none' | 'basin';
  };
  switches: { bathroom: 'outside' | 'inside' };
  circuits: {
    lights: CircuitRule & { maxLoad: number; maxPoints: number };
    sockets: CircuitRule & { maxArea: number; maxPoints: number; layout: 'ring' | 'radial' };
    kitchen: CircuitRule & { maxPoints: number; layout: 'ring' | 'radial' };
    cooker: CircuitRule;
    waterHeater: CircuitRule;
    heating: CircuitRule;
    ev: CircuitRule;
    aircon: CircuitRule;
    fixed: CircuitRule;
    alarms: CircuitRule;
    industrial: CircuitRule;
  };
  /** Largest breaker a copper cable of this size is given here, ordinary indoor routes. */
  cables: { mm2: number; maxBreaker: number; name: string }[];
  rcd: string;
  mainSwitch: number;
  earthRod: boolean;
  water: {
    service: number;
    main: number;
    branch: number;
    /** Underground depth of the service pipe. */
    cover: number;
    hotAtFixture: boolean;
    roofTank: boolean;
    pipe: string;
  };
  waste: {
    basin: number;
    sink: number;
    bath: number;
    shower: number;
    washer: number;
    floorDrain: number;
    wc: number;
    stack: number;
    drain: number;
    /** Fall of branches inside and of buried drains. */
    branchFall: number;
    drainFall: number;
    /** Longest unvented branch before it needs its own stack or gully. */
    reach: number;
    chamberSpacing: number;
    cover: number;
    floorDrains: boolean;
  };
  rain: { intensity: number; areaPerPipe: number; downpipe: number; drain: number; soakawayDistance: number };
  air: {
    kitchen: number;
    bathroom: number;
    wc: number;
    utility: number;
    /** Whole-dwelling fresh air per m2. */
    freshPerM2: number;
    inletArea: number; // mm2 per habitable room
    hallChanges: number; // per hour
    fans: boolean; // ceiling fans in habitable rooms
    aircon: boolean;
  };
  heat: { wattsPerM2: number; emitters: boolean; flow: number };
  gasHob: boolean;
  ev: boolean;
  alarmSpacing: number;
  /** Every bedroom gets its own smoke alarm. */
  alarmInBedrooms: boolean;
  structure: { stripDepth: number; stripWidth: number; stripThickness: number; bearing: number; joistSpan: number; concrete: string; snow: string };
}

const EU: CodeRules = {
  id: 'eu',
  name: 'Europe / UK (IEC, EN)',
  basis: [
    { topic: 'Electrical installation', standard: 'IEC 60364 / BS 7671' },
    { topic: 'Accessible heights', standard: 'Approved Document M' },
    { topic: 'Fire and smoke alarms', standard: 'BS 5839-6, EN 14604; larger buildings BS 5839-1, EN 1838' },
    { topic: 'Water supply', standard: 'EN 806' },
    { topic: 'Drainage inside buildings', standard: 'EN 12056' },
    { topic: 'Drains outside buildings', standard: 'EN 752, Approved Document H' },
    { topic: 'Ventilation', standard: 'Approved Document F, EN 16798-1' },
    { topic: 'Heating', standard: 'EN 12831' },
    { topic: 'Structure', standard: 'EN 1990 to EN 1997 (Eurocodes)' },
  ],
  volts: 230,
  heights: { socket: 0.45, worktop: 1.1, switch: 1.1, board: 1.4, data: 0.45, wallLamp: 1.8, thermostat: 1.2 },
  sockets: {
    min: { living: 5, bedroom: 4, study: 4, dining: 3, kitchen: 5, utility: 3, circulation: 1, other: 1 },
    areaPerSocket: 5, worktopSpacing: 1, corner: 0.35, bathroom: 'none',
  },
  switches: { bathroom: 'outside' },
  circuits: {
    lights: { breaker: 6, cable: 1.5, maxLoad: 1100, maxPoints: 14 },
    sockets: { breaker: 32, cable: 2.5, maxArea: 100, maxPoints: 24, layout: 'ring' },
    kitchen: { breaker: 32, cable: 2.5, maxPoints: 16, layout: 'ring' },
    cooker: { breaker: 32, cable: 6 },
    waterHeater: { breaker: 16, cable: 2.5 },
    heating: { breaker: 20, cable: 4 },
    ev: { breaker: 40, cable: 10 },
    aircon: { breaker: 16, cable: 2.5 },
    fixed: { breaker: 16, cable: 2.5 },
    alarms: { breaker: 6, cable: 1.5 },
    industrial: { breaker: 32, cable: 6 },
  },
  cables: [
    { mm2: 1.5, maxBreaker: 16, name: '1.5 mm²' },
    { mm2: 2.5, maxBreaker: 20, name: '2.5 mm²' },
    { mm2: 4, maxBreaker: 25, name: '4 mm²' },
    { mm2: 6, maxBreaker: 32, name: '6 mm²' },
    { mm2: 10, maxBreaker: 50, name: '10 mm²' },
    { mm2: 16, maxBreaker: 63, name: '16 mm²' },
    { mm2: 25, maxBreaker: 80, name: '25 mm²' },
  ],
  rcd: '30 mA RCBO on every circuit',
  mainSwitch: 100,
  earthRod: false,
  water: { service: 25, main: 22, branch: 15, cover: 0.75, hotAtFixture: false, roofTank: false, pipe: 'copper or PE-X' },
  waste: {
    basin: 32, sink: 40, bath: 40, shower: 40, washer: 40, floorDrain: 50, wc: 110, stack: 110, drain: 110,
    branchFall: 0.02, drainFall: 0.025, reach: 4, chamberSpacing: 22, cover: 0.45, floorDrains: false,
  },
  rain: { intensity: 75, areaPerPipe: 50, downpipe: 68, drain: 110, soakawayDistance: 5 },
  air: { kitchen: 30, bathroom: 15, wc: 6, utility: 30, freshPerM2: 0.3, inletArea: 8000, hallChanges: 2, fans: false, aircon: false },
  heat: { wattsPerM2: 60, emitters: true, flow: 15 },
  gasHob: false,
  ev: true,
  alarmSpacing: 10,
  alarmInBedrooms: false,
  structure: { stripDepth: 1, stripWidth: 0.6, stripThickness: 0.25, bearing: 0.15, joistSpan: 5, concrete: 'C25/30', snow: 'EN 1991-1-3' },
};

const IN: CodeRules = {
  ...EU,
  id: 'in',
  name: 'India (NBC, IS)',
  basis: [
    { topic: 'General', standard: 'National Building Code of India 2016' },
    { topic: 'Electrical installation', standard: 'IS 732, earthing IS 3043' },
    { topic: 'Water supply', standard: 'IS 1172, IS 2065' },
    { topic: 'Drainage', standard: 'IS 1742, NBC Part 9' },
    { topic: 'Ventilation', standard: 'NBC Part 8' },
    { topic: 'Structure', standard: 'IS 456 concrete, IS 875 loads, IS 1893 earthquakes, IS 1904 foundations' },
  ],
  heights: { socket: 0.3, worktop: 1.1, switch: 1.2, board: 1.5, data: 0.3, wallLamp: 2.1, thermostat: 1.2 },
  sockets: {
    min: { living: 4, bedroom: 3, study: 3, dining: 2, kitchen: 4, utility: 2, circulation: 1, other: 1 },
    areaPerSocket: 6, worktopSpacing: 1.2, corner: 0.25, bathroom: 'basin',
  },
  circuits: {
    lights: { breaker: 10, cable: 1.5, maxLoad: 800, maxPoints: 10 },
    sockets: { breaker: 16, cable: 2.5, maxArea: 60, maxPoints: 8, layout: 'radial' },
    kitchen: { breaker: 20, cable: 4, maxPoints: 4, layout: 'radial' },
    cooker: { breaker: 20, cable: 4 },
    waterHeater: { breaker: 20, cable: 4 },
    heating: { breaker: 20, cable: 4 },
    ev: { breaker: 32, cable: 6 },
    aircon: { breaker: 20, cable: 4 },
    fixed: { breaker: 16, cable: 2.5 },
    alarms: { breaker: 10, cable: 1.5 },
    industrial: { breaker: 32, cable: 6 },
  },
  rcd: '30 mA RCCB on every final circuit',
  mainSwitch: 63,
  earthRod: true,
  water: { service: 25, main: 25, branch: 20, cover: 0.6, hotAtFixture: true, roofTank: true, pipe: 'CPVC' },
  waste: {
    basin: 40, sink: 50, bath: 50, shower: 75, washer: 50, floorDrain: 75, wc: 110, stack: 110, drain: 110,
    branchFall: 0.02, drainFall: 0.025, reach: 4, chamberSpacing: 20, cover: 0.45, floorDrains: true,
  },
  rain: { intensity: 100, areaPerPipe: 40, downpipe: 110, drain: 110, soakawayDistance: 5 },
  air: { ...EU.air, kitchen: 50, bathroom: 25, wc: 15, inletArea: 0, fans: true, aircon: true },
  heat: { wattsPerM2: 0, emitters: false, flow: 15 },
  gasHob: true,
  ev: false,
  structure: { stripDepth: 1.2, stripWidth: 0.9, stripThickness: 0.3, bearing: 0.2, joistSpan: 4.5, concrete: 'M25', snow: 'IS 875 Part 4' },
};

const US: CodeRules = {
  ...EU,
  id: 'us',
  name: 'United States (NEC, IPC)',
  basis: [
    { topic: 'Electrical installation', standard: 'NFPA 70 (NEC)' },
    { topic: 'Smoke alarms', standard: 'NFPA 72, IRC' },
    { topic: 'Plumbing and drainage', standard: 'IPC / IRC' },
    { topic: 'Ventilation', standard: 'ASHRAE 62.2, IMC' },
    { topic: 'Heating', standard: 'ACCA Manual J' },
    { topic: 'Structure', standard: 'IRC / IBC, ASCE 7, ACI 318' },
  ],
  volts: 120,
  heights: { socket: 0.4, worktop: 1.1, switch: 1.2, board: 1.5, data: 0.4, wallLamp: 1.8, thermostat: 1.4 },
  sockets: {
    min: { living: 5, bedroom: 4, study: 4, dining: 4, kitchen: 5, utility: 2, circulation: 1, other: 1 },
    areaPerSocket: 5, reach: 1.83, worktopSpacing: 1.2, corner: 0.2, bathroom: 'basin',
  },
  switches: { bathroom: 'inside' },
  circuits: {
    lights: { breaker: 15, cable: 2.08, maxLoad: 1400, maxPoints: 16 },
    sockets: { breaker: 20, cable: 3.31, maxArea: 60, maxPoints: 10, layout: 'radial' },
    kitchen: { breaker: 20, cable: 3.31, maxPoints: 4, layout: 'radial' },
    cooker: { breaker: 50, cable: 13.3 },
    waterHeater: { breaker: 30, cable: 5.26 },
    heating: { breaker: 40, cable: 8.37 },
    ev: { breaker: 50, cable: 13.3 },
    aircon: { breaker: 20, cable: 3.31 },
    fixed: { breaker: 20, cable: 3.31 },
    alarms: { breaker: 15, cable: 2.08 },
    industrial: { breaker: 30, cable: 5.26 },
  },
  cables: [
    { mm2: 2.08, maxBreaker: 15, name: '14 AWG' },
    { mm2: 3.31, maxBreaker: 20, name: '12 AWG' },
    { mm2: 5.26, maxBreaker: 30, name: '10 AWG' },
    { mm2: 8.37, maxBreaker: 40, name: '8 AWG' },
    { mm2: 13.3, maxBreaker: 55, name: '6 AWG' },
    { mm2: 21.2, maxBreaker: 70, name: '4 AWG' },
  ],
  rcd: 'GFCI and AFCI protection where the NEC asks for it',
  mainSwitch: 200,
  earthRod: true,
  water: { service: 25, main: 20, branch: 15, cover: 0.9, hotAtFixture: false, roofTank: false, pipe: 'PEX or copper' },
  waste: {
    basin: 32, sink: 40, bath: 40, shower: 50, washer: 50, floorDrain: 50, wc: 75, stack: 100, drain: 100,
    branchFall: 0.021, drainFall: 0.021, reach: 4, chamberSpacing: 30, cover: 0.5, floorDrains: false,
  },
  rain: { intensity: 100, areaPerPipe: 55, downpipe: 75, drain: 100, soakawayDistance: 3 },
  air: { ...EU.air, kitchen: 47, bathroom: 24, wc: 24, utility: 24, inletArea: 0 },
  alarmInBedrooms: true,
  structure: { stripDepth: 0.9, stripWidth: 0.5, stripThickness: 0.25, bearing: 0.15, joistSpan: 5, concrete: "3000 psi (f'c 20.7 MPa)", snow: 'ASCE 7' },
};

export const CODES: Record<BuildingCode, CodeRules> = { eu: EU, in: IN, us: US };
export const rulesFor = (code: BuildingCode | undefined): CodeRules => CODES[code ?? 'eu'];

const INCH: [number, string][] = [[15, '1/2"'], [20, '3/4"'], [25, '1"'], [32, '1-1/4"'], [40, '1-1/2"'], [50, '2"'], [75, '3"'], [100, '4"'], [125, '5"'], [150, '6"']];
export const cableName = (rules: CodeRules, mm2: number): string => rules.cables.find((c) => Math.abs(c.mm2 - mm2) < 0.01)?.name ?? `${mm2} mm²`;
/** Pipe or duct size as written on a drawing. */
export const pipeName = (rules: CodeRules, mm: number): string => (rules.id === 'us' && INCH.find(([d]) => d === mm)?.[1]) || `${mm} mm`;
/** Largest breaker allowed on a cable. A ring main feeds every socket from two sides. */
export const maxBreaker = (rules: CodeRules, mm2: number, ring = false): number =>
  ring ? 32 : (rules.cables.filter((c) => c.mm2 <= mm2 + 0.01).at(-1)?.maxBreaker ?? 6);
/** The name a fall is written with: 0.025 -> 1:40. */
export const fallName = (slope: number): string => `1:${Math.round(1 / slope)}`;
