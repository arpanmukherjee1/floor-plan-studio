/**
 * Sparse 3D grid. Cells live in 8x8x8 blocks that exist only where something was seen, so a whole
 * house fits. The grid maps integer cell coordinates to a flat index; owners keep their own arrays.
 */
const NONE = -1;

export class BlockGrid {
  blockCount = 0;
  private readonly keys: Int32Array;
  private readonly lookup = new Map<number, number>();
  private lastKey = NONE;
  private lastBlock = NONE;

  /** @param onGrow called with the number of cells that must be addressable, before they are used */
  constructor(
    readonly maxBlocks: number,
    private readonly onGrow: (cells: number) => void,
  ) {
    this.keys = new Int32Array(maxBlocks);
  }

  get cellCount(): number {
    return this.blockCount * 512;
  }
  get full(): boolean {
    return this.blockCount >= this.maxBlocks;
  }

  /** Flat index of a cell, or -1 when it does not exist (and `create` is false or the grid is full). */
  cell(x: number, y: number, z: number, create = false): number {
    const bx = (x >> 3) + 1024;
    const by = (y >> 3) + 128;
    const bz = (z >> 3) + 1024;
    if ((bx | bz) >>> 11 || by >>> 8) return NONE;
    const key = (bx << 19) | (by << 11) | bz;
    let block: number;
    if (key === this.lastKey) block = this.lastBlock;
    else {
      const found = this.lookup.get(key);
      if (found !== undefined) block = found;
      else {
        if (!create || this.full) return NONE;
        block = this.blockCount++;
        this.onGrow(this.cellCount);
        this.lookup.set(key, block);
        this.keys[block] = key;
      }
      this.lastKey = key;
      this.lastBlock = block;
    }
    return block * 512 + (((x & 7) << 6) | ((y & 7) << 3) | (z & 7));
  }

  /** What `restore` needs to rebuild this grid. The owner saves its own arrays. */
  save(): Int32Array {
    return this.keys.slice(0, this.blockCount);
  }
  /** Fill an empty grid; block numbers, and with them all cell indices, come out the same. */
  restore(keys: Int32Array): void {
    this.keys.set(keys);
    keys.forEach((key, block) => this.lookup.set(key, block));
    this.blockCount = keys.length;
  }

  /** Cell coordinates of a block's first cell. */
  origin(block: number): [number, number, number] {
    const k = this.keys[block];
    return [((k >>> 19) - 1024) * 8, (((k >>> 11) & 255) - 128) * 8, ((k & 2047) - 1024) * 8];
  }
}

/** The same array, or a larger copy when `size` entries would not fit. */
export function grown<T extends Float32Array | Uint8Array | Int16Array>(array: T, size: number): T {
  if (size <= array.length) return array;
  const bigger = new (array.constructor as new (n: number) => T)(Math.max(size, Math.ceil(array.length * 1.5), 4096));
  bigger.set(array);
  return bigger;
}
