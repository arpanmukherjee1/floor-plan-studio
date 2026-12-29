import { describe, expect, it } from 'vitest';
import type { MaterialDef } from '../../types/model';
import { makePart } from '../model/partFactory';
import { packObject, unpackObject, uploadedTextures } from './objectFile';

const own: MaterialDef = { id: 'own', name: 'Own', kind: 'pbr', flatColor: '#fff', pbr: { baseColor: '#fff', roughness: 1, metalness: 0, map: { kind: 'uploaded', assetId: 'pic' } } };
const object = {
  id: 'o', name: 'Block',
  parts: [makePart('box', [1, 1, 1], { name: 'a', mat: 'own' }), makePart('box', [1, 1, 1], { name: 'b', mat: 'mat.wood.walnut' })],
};
const file = () => packObject(object, [own, { ...own, id: 'unused' }], (id) => id.startsWith('mat.'), { pic: 'data:image/png;base64,AA' });

describe('object files', () => {
  it('keeps only what the object uses', () => {
    expect(file().materials.map((m) => m.id)).toEqual(['own']);
    expect(uploadedTextures(file().materials)).toEqual(['pic']);
  });
  it('round-trips with fresh, consistent ids', () => {
    const out = unpackObject(JSON.parse(JSON.stringify(file())));
    expect(out.object.id).not.toBe('o');
    expect(out.object.parts[0].materialId).toBe(out.materials[0].id);
    expect(out.object.parts[1].materialId).toBe('mat.wood.walnut');
    expect(Object.keys(out.textures)).toEqual(uploadedTextures(out.materials));
  });
  it('rejects other files with a readable message', () => {
    expect(() => unpackObject({})).toThrow('not an Object Studio file');
    expect(() => unpackObject({ ...file(), object: { id: 1 } })).toThrow('damaged');
  });
});
