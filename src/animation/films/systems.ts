import type { ServiceSystem } from '../../types/model';

/** In the order an explanation goes: what everybody knows first. */
export const SYSTEM_ORDER: ServiceSystem[] = ['power', 'lighting', 'data', 'coldWater', 'hotWater', 'drainage', 'rainwater', 'heating', 'ventilation', 'gas', 'fire'];

export const SYSTEM_LABELS: Record<ServiceSystem, string> = {
  power: 'Power', lighting: 'Lighting', data: 'Data', coldWater: 'Cold water', hotWater: 'Hot water', drainage: 'Drains',
  rainwater: 'Rainwater', ventilation: 'Ventilation', heating: 'Heating', gas: 'Gas', fire: 'Fire safety',
};
