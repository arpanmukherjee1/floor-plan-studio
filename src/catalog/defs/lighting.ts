import { built, len, scanned } from './types';

const CEILING = 2.7; // nominal room height the hanging lamps are made for
const WARM = '#ffdfb6';

export const LIGHTING = [
  built('floor.lamp', 'lighting', 'Floor Lamp', [0.4, 0.4], {
    builderId: 'floorLamp',
    materials: { body: 'mat.metal.brass', shade: 'mat.fixed.lampshade' },
    fixture: { pos: [0, 1.43, 0], color: WARM, intensity: 9, distance: 7 },
  }),
  built('floor.lamp.arc', 'lighting', 'Arc Lamp', [1.7, 0.36], {
    builderId: 'arcLamp',
    materials: { body: 'mat.metal.brass', base: 'mat.stone.marble' },
    fixture: { pos: [0.68, 1.68, 0], color: WARM, intensity: 9, distance: 7 },
  }),
  built('table.lamp', 'lighting', 'Table Lamp', [0.34, 0.34], {
    builderId: 'tableLamp',
    materials: { body: 'mat.metal.brass', base: 'mat.ceramic.white', shade: 'mat.fixed.lampshade' },
    mount: 'surface',
    fixture: { pos: [0, 0.4, 0], color: WARM, intensity: 4, distance: 5 },
  }),
  scanned('desk.lamp', 'lighting', 'Architect Desk Lamp', 'desk_lamp_arm_01', [0.2, 0.62, 0.45], {
    yaw: Math.PI,
    mount: 'surface',
    slots: [{ slot: 'bulb', material: 'light', use: 'mat.fixed.bulb' }],
    fixture: { pos: [0, 0.46, 0.12], color: WARM, intensity: 3, distance: 4 },
  }),
  scanned('pendant.light', 'lighting', 'Globe Pendant', 'modern_ceiling_lamp_01', [0.35, 0.78, 0.35], {
    mount: 'ceiling',
    mountHeight: CEILING - 0.78,
    slots: [{ slot: 'shade', material: 'globe', use: 'mat.fixed.opal' }, { slot: 'shade', material: 'glass', use: 'mat.fixed.opal' }],
    fixture: { pos: [0, CEILING - 0.61, 0], color: WARM, intensity: 13, distance: 8 },
  }),
  built('pendant.dome', 'lighting', 'Dome Pendant', [0.42, 0.42], {
    builderId: 'domePendant',
    materials: { body: 'mat.metal.black' },
    params: [len('width', 'Width', 0.42, 0.2, 0.8)],
    mount: 'ceiling',
    mountHeight: CEILING - 0.9,
    fixture: { pos: [0, CEILING - 0.82, 0], color: WARM, intensity: 12, distance: 7 },
  }),
  built('pendant.linear', 'lighting', 'Linear LED Pendant', [1.2, 0.05], {
    builderId: 'linearPendant',
    materials: { body: 'mat.metal.black' },
    params: [len('width', 'Width', 1.2, 0.8, 2.4)],
    mount: 'ceiling',
    mountHeight: CEILING - 0.95,
    fixture: { pos: [0, CEILING - 1.0, 0], color: '#ffe6c4', intensity: 12, distance: 7 },
  }),
  scanned('pendant.industrial', 'lighting', 'Industrial Pendant', 'hanging_industrial_lamp', [0.4, 1.0, 0.4], {
    mount: 'ceiling',
    mountHeight: CEILING - 1.0,
    fixture: { pos: [0, CEILING - 0.92, 0], color: WARM, intensity: 12, distance: 7 },
  }),
  scanned('chandelier', 'lighting', 'Chandelier', 'Chandelier_01', [0.75, 0.8, 0.8], {
    mount: 'ceiling',
    mountHeight: CEILING - 0.8,
    slots: [{ slot: 'bulb', material: 'lamps', use: 'mat.fixed.bulb' }, { slot: 'shade', lighter: 0.55, use: 'mat.fixed.lampshade' }],
    fixture: { pos: [0, CEILING - 0.45, 0], color: WARM, intensity: 16, distance: 9 },
  }),
  built('wall.sconce', 'lighting', 'Up-Down Wall Light', [0.09, 0.12], {
    builderId: 'sconce',
    materials: { body: 'mat.metal.brass' },
    mount: 'wall',
    mountHeight: 1.65,
    fixture: { pos: [0, 1.95, 0.05], color: WARM, intensity: 3, distance: 4 },
  }),
  built('downlight', 'lighting', 'Ceiling Spot', [0.1, 0.1], {
    materials: { body: 'mat.lacquer.white' },
    mount: 'ceiling',
    mountHeight: CEILING - 0.008,
    fixture: { pos: [0, CEILING - 0.06, 0], color: '#ffe6c4', intensity: 7, distance: 6 },
  }),
  built('track.light', 'lighting', 'Track Spots', [1.0, 0.08], {
    builderId: 'trackLight',
    materials: { body: 'mat.metal.black' },
    params: [len('width', 'Width', 1.0, 0.6, 2.0)],
    mount: 'ceiling',
    mountHeight: CEILING - 0.17,
    fixture: { pos: [0, CEILING - 0.2, 0.1], color: '#ffe6c4', intensity: 11, distance: 7 },
  }),
];
