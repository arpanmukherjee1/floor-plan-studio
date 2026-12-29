import { BATHROOM } from './bathroom';
import { BEDROOM } from './bedroom';
import { DECOR } from './decor';
import { KITCHEN } from './kitchen';
import { LIGHTING } from './lighting';
import { OFFICE } from './office';
import { OUTDOOR } from './outdoor';
import { SEATING } from './seating';
import { STORAGE } from './storage';
import { STRUCTURAL } from './structural';
import { TABLES } from './tables';
import type { CatalogDef } from './types';

export type { CatalogDef, Fixture, ModelSlotRule } from './types';

/**
 * Built-in catalog, one file per area. Ids are stored in saved projects: never rename or remove one.
 * Plain data without three.js, because the 2D plan and the panels read it.
 */
export const CATALOG: CatalogDef[] = [
  ...SEATING, ...TABLES, ...BEDROOM, ...STORAGE, ...KITCHEN, ...BATHROOM,
  ...OFFICE, ...LIGHTING, ...DECOR, ...OUTDOOR, ...STRUCTURAL,
];
