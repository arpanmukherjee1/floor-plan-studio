import type { ServiceSystem } from '../types/model';

/**
 * What a ServicePoint can be, and the symbol it is drawn with. The plan editor, the PDF drawings and the 3D view all read
 * this table. Symbols follow the usual IEC 60617 / architectural forms, simplified.
 */

export interface SystemInfo {
  id: ServiceSystem;
  name: string;
  /** Ink on paper, and the pipe or conduit in 3D. */
  color: string;
}

export const SYSTEMS: SystemInfo[] = [
  { id: 'power', name: 'Power', color: '#c2410c' },
  { id: 'lighting', name: 'Lighting', color: '#b58100' },
  { id: 'data', name: 'Data', color: '#7c3aed' },
  { id: 'fire', name: 'Fire safety', color: '#d4183d' },
  { id: 'coldWater', name: 'Cold water', color: '#1d6fd8' },
  { id: 'hotWater', name: 'Hot water', color: '#e0457b' },
  { id: 'drainage', name: 'Drainage', color: '#7a5230' },
  { id: 'rainwater', name: 'Rainwater', color: '#0e8a8a' },
  { id: 'ventilation', name: 'Ventilation', color: '#2f8f4e' },
  { id: 'heating', name: 'Heating', color: '#b0357f' },
  { id: 'gas', name: 'Gas', color: '#8a8200' },
];
export const ALL_SYSTEMS = SYSTEMS.map((s) => s.id);
export const systemInfo = (id: ServiceSystem): SystemInfo => SYSTEMS.find((s) => s.id === id)!;

/** SVG path data: origin on the point, wall behind it at -y, front towards +y. One unit is 1 mm on paper. */
export interface SymbolMark {
  d: string;
  fill?: boolean;
}

export interface PointKind {
  id: string;
  system: ServiceSystem;
  name: string;
  symbol: SymbolMark[];
  /** Short text beside the symbol, e.g. WP. */
  mark?: string;
  /** Typical load, W. */
  load?: number;
  /** Fixed to a wall (else to the ceiling, the floor or the ground). */
  wall?: boolean;
  /** Height above the floor for a point added by hand; 'ceiling' = under the ceiling. */
  height?: number | 'ceiling';
}

const c = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;
const sq = (r: number) => box(-r, -r, 2 * r, 2 * r);
const k = 0.7071;
const cross = (r: number) => `M${-r * k} ${-r * k}L${r * k} ${r * k}M${-r * k} ${r * k}L${r * k} ${-r * k}`;

/** Half circle opening away from the wall, on a short stem: the socket outlet of IEC 60617. */
const socket = (more = ''): SymbolMark[] => [{ d: `M-1.5 2.4a1.5 1.5 0 0 1 3 0M0 0V0.9M-1.5 0.9H1.5${more}` }];
const twin = 'M-0.6 -0.1L0.6 0.6';

const def = (id: string, system: ServiceSystem, name: string, symbol: SymbolMark[], more: Partial<PointKind> = {}): PointKind => ({ id, system, name, symbol, ...more });

export const KINDS: PointKind[] = [
  // power
  def('consumerUnit', 'power', 'Consumer unit / distribution board', [{ d: box(-2.8, 0, 5.6, 2) }, { d: 'M-2.8 0H2.8L-2.8 2z', fill: true }], { wall: true, height: 1.4 }),
  def('supplyIntake', 'power', 'Electricity supply intake and meter', [{ d: box(-1.6, 0, 3.2, 2.4) }, { d: 'M-0.9 1.8V0.6L0 1.5L0.9 0.6V1.8' }], { wall: true, height: 1.4 }),
  def('earthRod', 'power', 'Earth electrode', [{ d: 'M0 -1.6V0M-1.6 0H1.6M-1 0.7H1M-0.4 1.4H0.4' }], { height: -0.3 }),
  def('socket2', 'power', 'Double socket outlet', socket(twin), { wall: true, height: 0.45, load: 500 }),
  def('socket1', 'power', 'Single socket for an appliance', socket(), { wall: true, height: 0.45, load: 300 }),
  def('socketWP', 'power', 'Weatherproof outdoor socket', [...socket(twin), { d: 'M-1.5 2.4H1.5' }], { wall: true, height: 0.6, load: 500, mark: 'WP' }),
  def('socketCee', 'power', 'Industrial socket, three-phase', [{ d: c(0, 1.6, 1.6) }, { d: c(-0.6, 1.2, 0.25) + c(0.6, 1.2, 0.25) + c(0, 2.2, 0.25), fill: true }], { wall: true, height: 1.2, load: 3000, mark: '3~' }),
  def('spur', 'power', 'Fused connection unit', [{ d: box(-1.4, 0, 2.8, 2.2) }, { d: 'M-1.4 1.1H1.4' }], { wall: true, height: 0.45, load: 100 }),
  def('cookerOutlet', 'power', 'Cooker connection with switch', [{ d: box(-1.6, 0, 3.2, 3.2) }, { d: c(0, 1.6, 0.9) }], { wall: true, height: 0.6, load: 7000 }),
  def('heaterOutlet', 'power', 'Water heater connection', [{ d: box(-1.6, 0, 3.2, 2.6) }, { d: 'M-1 1.3L-0.5 0.6L0 1.9L0.5 0.6L1 1.3' }], { wall: true, height: 1.5, load: 3000 }),
  def('acOutlet', 'power', 'Air conditioner outlet', [...socket(), { d: 'M-1.5 2.4H1.5' }], { wall: true, height: 2.2, load: 1500, mark: 'AC' }),
  def('evCharger', 'power', 'Vehicle charge point', [{ d: box(-1.5, 0, 3, 3.4) }, { d: 'M0.4 0.6L-0.7 1.8H0.7L-0.4 2.9' }], { wall: true, height: 1.1, load: 7200, mark: 'EV' }),
  def('doorMotor', 'power', 'Motor for a power-operated door', [{ d: c(0, 1.7, 1.7) }, { d: 'M-0.8 2.5V0.9L0 2L0.8 0.9V2.5' }], { wall: true, height: 2.5, load: 750 }),
  def('ceilingFan', 'power', 'Ceiling fan', [{ d: 'M0 0C1 -1.4 2.6 -1.2 2.8 0C2 0.4 1 0.4 0 0C0.7 1.6 -0.3 2.7 -1.4 2.4C-1.4 1.4 -0.9 0.6 0 0C-1.7 -0.2 -2.3 -1.4 -1.4 -2.4C-0.5 -1.9 -0.1 -1 0 0z' }], { height: 'ceiling', load: 75 }),
  // lighting
  def('lamp', 'lighting', 'Ceiling light point', [{ d: c(0, 0, 1.6) }, { d: cross(1.6) }], { height: 'ceiling', load: 15 }),
  def('downlight', 'lighting', 'Recessed downlight', [{ d: c(0, 0, 1.2) }, { d: c(0, 0, 0.4), fill: true }], { height: 'ceiling', load: 7 }),
  def('linearLamp', 'lighting', 'Linear or track light', [{ d: box(-3, -0.6, 6, 1.2) }, { d: 'M-3 0H3' }], { height: 'ceiling', load: 40 }),
  def('highBay', 'lighting', 'High-bay luminaire', [{ d: sq(1.8) }, { d: cross(2.5) }], { height: 'ceiling', load: 150 }),
  def('wallLamp', 'lighting', 'Wall light', [{ d: 'M-1.6 0H1.6' }, { d: 'M-1.4 0a1.4 1.4 0 0 0 2.8 0' }, { d: 'M-1 1L1 0.1M1 1L-1 0.1' }], { wall: true, height: 1.8, load: 8 }),
  def('outdoorLamp', 'lighting', 'Outdoor light', [{ d: 'M-1.6 0H1.6' }, { d: 'M-1.4 0a1.4 1.4 0 0 0 2.8 0z', fill: true }], { wall: true, height: 2.2, load: 10 }),
  def('mastLight', 'lighting', 'Light on a mast or post', [{ d: c(0, 0, 1.2), fill: true }, { d: c(0, 0, 2) }], { height: 3, load: 60 }),
  def('emergencyLight', 'lighting', 'Emergency light over an exit', [{ d: box(-2, 0, 4, 1.8) }, { d: 'M-2 0L2 1.8M2 0L-2 1.8' }], { wall: true, height: 2.35, load: 5, mark: 'EXIT' }),
  def('switch1', 'lighting', 'Light switch', [{ d: c(0, 0.5, 0.5), fill: true }, { d: 'M0.3 0.8L1.6 2.6L2.3 2.1' }], { wall: true, height: 1.1 }),
  def('switch2', 'lighting', 'Two-way switch', [{ d: c(0, 0.5, 0.5), fill: true }, { d: 'M0.3 0.8L1.6 2.6L2.3 2.1M-0.3 0.8L-1.6 2.6L-2.3 2.1' }], { wall: true, height: 1.1 }),
  // data
  def('dataHub', 'data', 'Broadband entry and router', [{ d: box(-1.8, 0, 3.6, 2.2) }, { d: 'M-1.1 1.5a1.5 1.5 0 0 1 2.2 0M-0.5 1.7a0.7 0.7 0 0 1 1 0' }], { wall: true, height: 0.45 }),
  def('dataSocket', 'data', 'Data outlet (RJ45)', [{ d: 'M0 0L1.4 2.4H-1.4z' }], { wall: true, height: 0.45 }),
  def('tvSocket', 'data', 'TV and data outlet', [{ d: 'M0 0L1.4 2.4H-1.4z', fill: true }], { wall: true, height: 0.45, mark: 'TV' }),
  def('accessPoint', 'data', 'Wireless access point', [{ d: c(0, 0, 0.5), fill: true }, { d: 'M-1.7 -0.9a2 2 0 0 1 3.4 0M-1.7 0.9a2 2 0 0 0 3.4 0' }], { height: 'ceiling' }),
  // fire
  def('smokeAlarm', 'fire', 'Smoke alarm, mains with battery', [{ d: c(0, 0, 1.6) }, { d: 'M0.7 -0.7C-0.9 -1.3 -0.9 0 0 0S0.9 1.3 -0.7 0.7' }], { height: 'ceiling' }),
  def('heatAlarm', 'fire', 'Heat alarm', [{ d: c(0, 0, 1.6) }, { d: 'M-0.6 -0.9V0.9M0.6 -0.9V0.9M-0.6 0H0.6' }], { height: 'ceiling' }),
  def('callPoint', 'fire', 'Manual call point', [{ d: box(-1.2, 0, 2.4, 2.4) }, { d: c(0, 1.2, 0.6), fill: true }], { wall: true, height: 1.2 }),
  def('extinguisher', 'fire', 'Fire extinguisher', [{ d: 'M0 0L1.6 2.8H-1.6z' }, { d: c(0, 1.9, 0.5), fill: true }], { wall: true, height: 1 }),
  // water
  def('waterEntry', 'coldWater', 'Water service entry with stop valve', [{ d: 'M-1.8 -1L1.8 1V-1L-1.8 1z' }, { d: 'M0 0V-1.8M-0.8 -1.8H0.8' }], { height: 0.2 }),
  def('coldTap', 'coldWater', 'Cold water outlet', [{ d: c(0, 0.9, 0.9) }], { wall: true, height: 0.55 }),
  def('outsideTap', 'coldWater', 'Outside tap with check valve', [{ d: c(0, 0.9, 0.9) }, { d: 'M0 1.8V3M-0.7 3H0.7' }], { wall: true, height: 0.6 }),
  def('waterTank', 'coldWater', 'Overhead water tank', [{ d: sq(2.4) }, { d: 'M-2.4 -0.6H2.4' }], { height: 'ceiling' }),
  def('waterHeater', 'hotWater', 'Water heater', [{ d: c(0, 2.2, 2.2) }, { d: 'M-1.2 2.2L-0.6 1.3L0 3L0.6 1.3L1.2 2.2' }], { wall: true, height: 1.2 }),
  def('hotTap', 'hotWater', 'Hot water outlet', [{ d: c(0, 0.9, 0.9), fill: true }], { wall: true, height: 0.55 }),
  // drainage
  def('waste', 'drainage', 'Waste with trap', [{ d: c(0, 0, 1) }, { d: c(0, 0, 0.3), fill: true }], { height: 0.35 }),
  def('wcPan', 'drainage', 'WC connection', [{ d: c(0, 0, 1.4) }, { d: c(0, 0, 0.8), fill: true }], { height: 0.18 }),
  def('floorDrain', 'drainage', 'Floor drain', [{ d: sq(1.3) }, { d: cross(1.8) }], { height: 0 }),
  def('soilStack', 'drainage', 'Soil and vent stack', [{ d: c(0, 0, 1.8) }, { d: 'M-1.8 0H1.8M0 -1.8V1.8' }], { height: 0 }),
  def('gully', 'drainage', 'Trapped gully', [{ d: sq(1.6) }, { d: c(0, 0, 0.9) }], { height: -0.05 }),
  def('manhole', 'drainage', 'Inspection chamber', [{ d: sq(2.4) }, { d: 'M-2.4 0H2.4' }, { d: c(0, 0, 0.5), fill: true }], { height: -0.05 }),
  def('sewer', 'drainage', 'Connection to the public sewer', [{ d: c(0, 0, 1.6) }, { d: 'M-0.8 -0.8L0.9 0L-0.8 0.8z', fill: true }], { height: -1 }),
  // rainwater
  def('downpipe', 'rainwater', 'Rainwater downpipe', [{ d: c(0, 0, 1.2), fill: true }], { height: 0 }),
  def('rainChamber', 'rainwater', 'Rainwater inspection chamber', [{ d: sq(1.8) }, { d: 'M-1.8 0H1.8' }], { height: -0.05 }),
  def('soakaway', 'rainwater', 'Soakaway', [{ d: sq(3) }, { d: 'M-3 -1H3M-3 1H3M-1 -3V3M1 -3V3' }], { height: -1.2 }),
  // air
  def('extractFan', 'ventilation', 'Extract fan', [{ d: sq(1.8) }, { d: c(0, 0, 1.3) }, { d: 'M-0.9 -0.9L0.9 0.9M-0.9 0.9L0.9 -0.9' }], { wall: true, height: 2.3 }),
  def('cookerHood', 'ventilation', 'Cooker hood ducted outside', [{ d: 'M-2.4 2.2L-1.2 0H1.2L2.4 2.2z' }, { d: c(0, 1.2, 0.5) }], { wall: true, height: 1.7 }),
  def('airInlet', 'ventilation', 'Background ventilator', [{ d: box(-1.8, -0.5, 3.6, 1) }, { d: 'M0 0.9V2.9M-0.6 2.2L0 2.9L0.6 2.2' }], { wall: true, height: 2.2 }),
  def('outletGrille', 'ventilation', 'Outside grille', [{ d: box(-1.6, -0.5, 3.2, 1) }, { d: 'M-0.8 -0.5V0.5M0 -0.5V0.5M0.8 -0.5V0.5' }], { wall: true, height: 2.3 }),
  def('roofFan', 'ventilation', 'Roof extract fan', [{ d: c(0, 0, 2.4) }, { d: c(0, 0, 0.5), fill: true }, { d: cross(2.4) }], { height: 'ceiling' }),
  def('louvre', 'ventilation', 'Inlet louvre', [{ d: box(-2.6, 0, 5.2, 1.4) }, { d: 'M-1.6 0V1.4M-0.6 0V1.4M0.6 0V1.4M1.6 0V1.4' }], { wall: true, height: 1 }),
  // heating
  def('heatSource', 'heating', 'Heat source (heat pump or boiler)', [{ d: box(-2.4, 0, 4.8, 3) }, { d: 'M-1.4 2.2V0.8L0 2.2V0.8M0.9 0.8V2.2M0.3 1.5H1.5' }], { wall: true, height: 1 }),
  def('radiator', 'heating', 'Radiator', [{ d: box(-3.4, 0, 6.8, 1) }, { d: 'M-2 0V1M-0.7 0V1M0.7 0V1M2 0V1' }], { wall: true, height: 0.35 }),
  def('towelRadiator', 'heating', 'Heated towel rail', [{ d: box(-2, 0, 4, 1) }, { d: 'M-2 0.5H2' }], { wall: true, height: 1.1 }),
  def('unitHeater', 'heating', 'Unit heater', [{ d: box(-2, 0, 4, 2.8) }, { d: c(0, 1.4, 1) }, { d: 'M0 2.8V4.2M-0.6 3.6L0 4.2L0.6 3.6' }], { wall: true, height: 3 }),
  def('thermostat', 'heating', 'Room thermostat', [{ d: c(0, 1.3, 1.3) }, { d: 'M-0.6 0.8H0.6M0 0.8V1.9' }], { wall: true, height: 1.4 }),
  // gas
  def('gasMeter', 'gas', 'Gas entry with meter and valve', [{ d: box(-1.8, 0, 3.6, 2.6) }, { d: 'M0.8 0.8a0.9 0.9 0 1 0 0 1.1V1.4H0.1' }], { wall: true, height: 0.6 }),
  def('gasHob', 'gas', 'Gas point for the hob', [{ d: c(0, 1.2, 1.2) }, { d: c(0, 1.2, 0.5), fill: true }], { wall: true, height: 0.6 }),
];

const byId = new Map(KINDS.map((x) => [x.id, x]));
/** A point whose kind this version doesn't know still gets a plain dot. */
export const kindOf = (id: string): PointKind => byId.get(id) ?? { id, system: 'power', name: id, symbol: [{ d: c(0, 0, 1), fill: true }] };
export const isKind = (id: string): boolean => byId.has(id);
export const kindsOf = (system: ServiceSystem): PointKind[] => KINDS.filter((x) => x.system === system);
/** Points that stand for everything a system starts from; runs begin here. */
export const LAMP_KINDS = ['lamp', 'downlight', 'linearLamp', 'highBay', 'wallLamp', 'outdoorLamp', 'mastLight', 'emergencyLight'];
