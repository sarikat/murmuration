// 3D uniform-grid spatial hash for O(n) neighbor queries. ADR 0006.
// Correctness note: queries scan a cell neighborhood sized to the query
// radius and filter candidates by actual squared distance, so they return
// EXACTLY the brute-force set within the radius regardless of cell size (cell
// size only affects performance, never correctness).
//
// Performance note: this is the sim's hot path (27+ cell lookups per bird per
// step). Cells are keyed by a packed integer, not a string, and bucket arrays
// are pooled across rebuilds, so a steady-state step allocates nothing.
//
// Determinism note: neighbours are visited in (ox, oy, oz, insertion) order.
// Insertion order is bird index order. Callers sum floats in that order, so
// changing the visit order changes the sim's output bits (see golden.test.ts).

// Each cell coordinate is offset into [0, 2^17) and packed into one exact
// float64 integer (51 bits). That covers ±65536 cells — at the smallest
// sensible cell (~10u) that is ±655k units, far beyond the floating-origin
// rebase limit (ADR 0014), which keeps render coords under ~17k.
const CELL_BITS = 17;
const CELL_OFFSET = 1 << (CELL_BITS - 1);
const CELL_LIMIT = CELL_OFFSET; // |cell| must stay below this
const SHIFT_Y = 2 ** CELL_BITS;
const SHIFT_X = 2 ** (2 * CELL_BITS);

function packKey(cx: number, cy: number, cz: number): number {
  return (cx + CELL_OFFSET) * SHIFT_X + (cy + CELL_OFFSET) * SHIFT_Y + (cz + CELL_OFFSET);
}

export class SpatialHash {
  readonly cellSize: number;
  private buckets = new Map<number, number[]>();
  private pool: number[][] = [];
  private px!: Float32Array;
  private py!: Float32Array;
  private pz!: Float32Array;

  constructor(cellSize: number) {
    if (cellSize <= 0) throw new Error('SpatialHash: cellSize must be > 0');
    this.cellSize = cellSize;
  }

  private cell(v: number): number {
    return Math.floor(v / this.cellSize);
  }

  rebuild(px: Float32Array, py: Float32Array, pz: Float32Array, n: number): void {
    this.px = px;
    this.py = py;
    this.pz = pz;
    // Return every bucket to the pool, then reuse them for this frame.
    for (const b of this.buckets.values()) { b.length = 0; this.pool.push(b); }
    this.buckets.clear();
    for (let i = 0; i < n; i++) {
      const cx = this.cell(px[i]), cy = this.cell(py[i]), cz = this.cell(pz[i]);
      if (Math.abs(cx) >= CELL_LIMIT || Math.abs(cy) >= CELL_LIMIT || Math.abs(cz) >= CELL_LIMIT) {
        throw new Error(`SpatialHash: position out of packable range (bird ${i})`);
      }
      const k = packKey(cx, cy, cz);
      let b = this.buckets.get(k);
      if (b === undefined) {
        b = this.pool.pop() ?? [];
        this.buckets.set(k, b);
      }
      b.push(i);
    }
  }

  /**
   * Write the index of every j != i with squared-distance(i, j) <= radius^2
   * into `out` (in deterministic visit order) and return how many were found.
   * `out` must be at least n long. Allocation-free.
   */
  gather(i: number, radius: number, out: Int32Array): number {
    const r2 = radius * radius;
    const px = this.px, py = this.py, pz = this.pz;
    const xi = px[i], yi = py[i], zi = pz[i];
    // at least the 3x3x3 cube around the home cell; larger radii widen the sweep
    const span = Math.max(1, Math.ceil(radius / this.cellSize));
    const cx = this.cell(xi), cy = this.cell(yi), cz = this.cell(zi);
    let count = 0;
    for (let ox = -span; ox <= span; ox++) {
      for (let oy = -span; oy <= span; oy++) {
        for (let oz = -span; oz <= span; oz++) {
          const b = this.buckets.get(packKey(cx + ox, cy + oy, cz + oz));
          if (b === undefined) continue;
          for (let idx = 0; idx < b.length; idx++) {
            const j = b[idx];
            if (j === i) continue;
            const ddx = px[j] - xi, ddy = py[j] - yi, ddz = pz[j] - zi;
            if (ddx * ddx + ddy * ddy + ddz * ddz <= r2) out[count++] = j;
          }
        }
      }
    }
    return count;
  }

  /** Visit every j != i with squared-distance(i, j) <= radius^2. (Convenience; allocates a closure.) */
  forEachNeighbor(
    i: number,
    radius: number,
    visit: (j: number, d2: number, dx: number, dy: number, dz: number) => void,
  ): void {
    const out = new Int32Array(this.px.length);
    const n = this.gather(i, radius, out);
    const xi = this.px[i], yi = this.py[i], zi = this.pz[i];
    for (let k = 0; k < n; k++) {
      const j = out[k];
      const ddx = this.px[j] - xi, ddy = this.py[j] - yi, ddz = this.pz[j] - zi;
      visit(j, ddx * ddx + ddy * ddy + ddz * ddz, ddx, ddy, ddz);
    }
  }
}
