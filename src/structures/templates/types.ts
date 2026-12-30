import type { Layout } from '../layout';

export type ParamValue = number | string | boolean;
export type Params = Record<string, ParamValue>;

/** A size or choice the user can set before the building is made. */
export type TemplateField =
  | { key: string; label: string; type: 'length'; default: number; min: number; max: number; step?: number }
  | { key: string; label: string; type: 'count'; default: number; min: number; max: number }
  | { key: string; label: string; type: 'choice'; default: string; options: { value: string; label: string }[] }
  | { key: string; label: string; type: 'toggle'; default: boolean };

export type TemplateGroup = 'Industry' | 'Sport' | 'Public' | 'Parking' | 'Farm' | 'Homes';

export interface Template {
  id: string;
  name: string;
  group: TemplateGroup;
  hint: string;
  fields: TemplateField[];
  build: (p: Reader) => Layout;
}

/** Typed access to complete, valid parameters. */
export class Reader {
  constructor(private values: Params) {}
  num = (key: string): number => this.values[key] as number;
  text = (key: string): string => this.values[key] as string;
  on = (key: string): boolean => this.values[key] as boolean;
}

export const length = (key: string, label: string, def: number, min: number, max: number, step = 0.5): TemplateField => ({ key, label, type: 'length', default: def, min, max, step });
export const count = (key: string, label: string, def: number, min: number, max: number): TemplateField => ({ key, label, type: 'count', default: def, min, max });
export const choice = (key: string, label: string, options: [string, string][], def = options[0][0]): TemplateField => ({ key, label, type: 'choice', default: def, options: options.map(([value, l]) => ({ value, label: l })) });
export const toggle = (key: string, label: string, def = true): TemplateField => ({ key, label, type: 'toggle', default: def });
