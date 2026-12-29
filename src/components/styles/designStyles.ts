import type { Id, MaterialCategory } from '../../types/model';

/**
 * Design styles as data: which project material plays which role in a look.
 * To add one, append an entry; applyStyle.ts and StylesPanel.tsx pick it up. Ids come from catalog/materials.ts.
 */
export interface DesignStyle {
  id: string;
  name: string;
  tagline: string;
  wall: Id;
  floor: Id;
  /** Floor for bathrooms, kitchens, utility rooms. */
  wetFloor: Id;
  ceiling: Id;
  /** Doors and window frames. */
  joinery: Id;
  /** Replacement per furniture material family. `fabric` alternates between seats, beds and rugs. */
  furniture: Partial<Record<MaterialCategory, Id[]>>;
}

export const DESIGN_STYLES: DesignStyle[] = [
  {
    id: 'scandinavian',
    name: 'Scandinavian',
    tagline: 'White walls, pale oak, soft grey wool',
    wall: 'mat.paint.white',
    floor: 'mat.wood.oak',
    wetFloor: 'mat.tile.terrazzo',
    ceiling: 'mat.paint.white',
    joinery: 'mat.lacquer.white',
    furniture: { fabric: ['mat.fabric.gray', 'mat.fabric.cream'], wood: ['mat.wood.maple'], metal: ['mat.metal.black'], stone: ['mat.stone.marble'] },
  },
  {
    id: 'japandi',
    name: 'Japandi',
    tagline: 'Warm plaster, bouclé, quiet dark timber',
    wall: 'mat.paint.warmwhite',
    floor: 'mat.wood.oak',
    wetFloor: 'mat.stone.slate',
    ceiling: 'mat.paint.white',
    joinery: 'mat.wood.oakveneer',
    furniture: { fabric: ['mat.fabric.cream', 'mat.fabric.teddy'], wood: ['mat.wood.walnut'], metal: ['mat.metal.black'], stone: ['mat.stone.microcement'] },
  },
  {
    id: 'industrial',
    name: 'Industrial',
    tagline: 'Brick, concrete, black steel and leather',
    wall: 'mat.brick.white',
    floor: 'mat.stone.concrete',
    wetFloor: 'mat.stone.microcement',
    ceiling: 'mat.paint.white',
    joinery: 'mat.metal.black',
    furniture: { fabric: ['mat.leather.brown', 'mat.fabric.charcoal'], wood: ['mat.wood.rustic'], metal: ['mat.metal.black'], stone: ['mat.stone.granite'] },
  },
  {
    id: 'midcentury',
    name: 'Mid-century',
    tagline: 'Walnut, herringbone, sage and brass',
    wall: 'mat.paint.sage',
    floor: 'mat.wood.herringbone',
    wetFloor: 'mat.tile.terrazzo',
    ceiling: 'mat.paint.white',
    joinery: 'mat.wood.walnut',
    furniture: { fabric: ['mat.fabric.velvet', 'mat.fabric.cream'], wood: ['mat.wood.walnut'], metal: ['mat.metal.brass'], stone: ['mat.stone.marble'] },
  },
  {
    id: 'luxury',
    name: 'Modern luxury',
    tagline: 'Marble floors, charcoal, brass details',
    wall: 'mat.paint.warmwhite',
    floor: 'mat.tile.marble',
    wetFloor: 'mat.tile.marble',
    ceiling: 'mat.paint.white',
    joinery: 'mat.wood.black',
    furniture: { fabric: ['mat.fabric.charcoal', 'mat.fabric.cream'], wood: ['mat.wood.black'], metal: ['mat.metal.brass'], stone: ['mat.stone.marble'] },
  },
  {
    id: 'coastal',
    name: 'Coastal',
    tagline: 'Bright white, washed boards, sea blue',
    wall: 'mat.paint.white',
    floor: 'mat.wood.maple',
    wetFloor: 'mat.tile.square',
    ceiling: 'mat.paint.white',
    joinery: 'mat.lacquer.white',
    furniture: { fabric: ['mat.fabric.blue', 'mat.fabric.cream'], wood: ['mat.wood.oakveneer'], metal: ['mat.metal.steel'], stone: ['mat.stone.marble'] },
  },
];
