import { built, count, len } from './types';

const WHITE = 'mat.steel.white';
const GALV = 'mat.steel.galvanised';

/** Sports grounds. */
export const SPORT = [
  built('sport.goal', 'outdoor', 'Goal', [7.32, 2], {
    builderId: 'goal', tags: ['football', 'hockey', 'handball', 'soccer'], materials: { body: WHITE },
    params: [len('width', 'Width', 7.32, 1.8, 7.32, 0.01), len('height', 'Height', 2.44, 1, 2.44, 0.01), len('depth', 'Depth', 2, 0.6, 3, 0.1)],
  }),
  built('sport.net', 'outdoor', 'Court Net', [12.8, 0.24], {
    builderId: 'courtNet', tags: ['tennis', 'volleyball', 'badminton'], materials: { body: 'mat.metal.black' },
    params: [len('width', 'Width', 12.8, 3, 13, 0.1), len('height', 'Height', 1.07, 0.8, 2.6, 0.01), len('drop', 'Net depth', 1.07, 0.5, 1.2, 0.01)],
  }),
  built('sport.hoop', 'outdoor', 'Basketball Hoop', [1.8, 3], { builderId: 'hoop', tags: ['basketball'], materials: { body: GALV, ring: 'mat.steel.orange' } }),
  built('sport.floodlight', 'outdoor', 'Floodlight Mast', [2.25, 1], {
    builderId: 'floodlight', tags: ['sport', 'stadium', 'lighting'], materials: { body: GALV, base: 'mat.concrete.cast' }, params: [len('height', 'Height', 18, 8, 24, 1)],
    fixture: { pos: [0, 16.8, 1.2], color: '#fff6e8', intensity: 1500, distance: 90 },
  }),
  built('sport.floodlight.tall', 'outdoor', 'Stadium Floodlight', [3.75, 1.9], {
    builderId: 'floodlight', tags: ['sport', 'stadium', 'lighting'], materials: { body: GALV, base: 'mat.concrete.cast' }, params: [len('height', 'Height', 34, 26, 50, 1)],
    fixture: { pos: [0, 32.5, 1.6], color: '#fff6e8', intensity: 5000, distance: 160 },
  }),
  built('sport.seats', 'outdoor', 'Stand Seats', [10, 0.8], {
    builderId: 'seats', tags: ['stadium', 'tribune', 'stand'], materials: { body: 'mat.steel.blue' },
    params: [len('width', 'Width', 10, 0.5, 20, 0.5), len('depth', 'Depth', 0.8, 0.7, 40, 0.1), count('rows', 'Rows', 1, 1, 40), len('rise', 'Rise per row', 0.4, 0, 0.6)],
  }),
  built('sport.dugout', 'outdoor', 'Team Shelter', [7.5, 1.4], { builderId: 'dugout', tags: ['football', 'bench'], materials: { body: WHITE, glass: 'mat.glass.clear', seat: 'mat.steel.blue' }, params: [len('width', 'Width', 7.5, 3, 12, 0.5)] }),
  built('sport.cornerflag', 'outdoor', 'Corner Flag', [0.9, 0.1], { builderId: 'cornerFlag', tags: ['football'], materials: { body: 'mat.lacquer.white', flag: 'mat.steel.signalred' } }),
  built('sport.stumps', 'outdoor', 'Cricket Stumps', [0.23, 0.05], { builderId: 'stumps', tags: ['cricket', 'wicket'], materials: { body: 'mat.wood.oakveneer' } }),
  built('sport.sightscreen', 'outdoor', 'Sight Screen', [7, 1.5], { builderId: 'sightscreen', tags: ['cricket'], materials: { body: 'mat.lacquer.white', frame: GALV }, params: [len('width', 'Width', 7, 4, 10, 0.5)] }),
  built('sport.lanerope', 'outdoor', 'Lane Rope', [25, 0.12], { builderId: 'laneRope', tags: ['swimming', 'pool'], materials: { body: 'mat.steel.signalred' }, params: [len('width', 'Length', 25, 5, 50, 0.1)] }),
  built('sport.startblock', 'outdoor', 'Starting Block', [0.52, 0.74], { builderId: 'startBlock', tags: ['swimming', 'pool'], materials: { body: 'mat.lacquer.white', top: 'mat.steel.blue' } }),
];
