import type { Layout } from '../layout';
import { barn, greenhouse } from './farm';
import { bungalow, house } from './homes';
import { factory, warehouse } from './industry';
import { carPark, multiStorey } from './parking';
import { office, school, supermarket } from './public';
import { athletics, courts, cricket, football, hockey, stadium, swimming } from './sport';
import { Reader, type Params, type Template, type TemplateField } from './types';

export type { Params, ParamValue, Template, TemplateField, TemplateGroup } from './types';

/** Every ready-made structure. Ids are used by the assistant and by picture files: keep them. */
export const TEMPLATES: Template[] = [
  warehouse, factory, football, stadium, athletics, cricket, hockey, swimming, ...courts, school, office, supermarket, carPark, multiStorey, barn, greenhouse, house, bungalow,
];

export const findTemplate = (id: string): Template | undefined => TEMPLATES.find((t) => t.id === id);

export const defaultsOf = (t: Template): Params => Object.fromEntries(t.fields.map((f) => [f.key, f.default]));

function valid(f: TemplateField, v: unknown): Params[string] {
  if (f.type === 'toggle') return typeof v === 'boolean' ? v : f.default;
  if (f.type === 'choice') return f.options.some((o) => o.value === String(v)) ? String(v) : f.default;
  const n = typeof v === 'number' && Number.isFinite(v) ? v : f.default;
  const inRange = Math.min(f.max, Math.max(f.min, n));
  return f.type === 'count' ? Math.round(inRange) : inRange;
}

/** Complete parameters: missing ones filled in, others brought into range. */
export const completeParams = (t: Template, given: Record<string, unknown> = {}): Params => Object.fromEntries(t.fields.map((f) => [f.key, valid(f, given[f.key])]));

export const buildTemplate = (t: Template, given?: Record<string, unknown>): Layout => t.build(new Reader(completeParams(t, given)));
