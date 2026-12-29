import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../catalog/defs';
import { itemSymbol, symbolLayer } from './itemSymbol';

describe('itemSymbol', () => {
  it('draws valid paths for every catalog item', () => {
    for (const def of CATALOG) {
      const { w, d } = def.build.footprint;
      const marks = itemSymbol(def, w, d);
      expect(marks.length, def.id).toBeGreaterThan(0);
      for (const m of marks) expect(m.d, def.id).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it('puts rugs below and ceiling lights above furniture', () => {
    const find = (id: string) => CATALOG.find((c) => c.id === id);
    expect(symbolLayer(find('rug'))).toBeLessThan(symbolLayer(find('sofa.3seat')));
    expect(symbolLayer(find('pendant.light'))).toBeGreaterThan(symbolLayer(find('sofa.3seat')));
  });
});
