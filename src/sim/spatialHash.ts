// 3D uniform-grid spatial hash for O(n) neighbor queries. ADR 0006.
// Correctness note: forEachNeighbor scans a cell neighborhood sized to the query
// radius and filters candidates by actual squared distance, so it returns EXACTLY
// the brute-force set within the radius regardless of cell size (cell size only
// affects performance, never correctness).
export class SpatialHash {
  readonly cellSize: number;
  private buckets = new Map<string, number[]>();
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

  private key(cx: number, cy: number, cz: number): string {
    return cx + ',' + cy + ',' + cz;
  }

  rebuild(px: Float32Array, py: Float32Array, pz: Float32Array, n: number): void {
    this.px = px;
    this.py = py;
    this.pz = pz;
    this.buckets.clear();
    for (let i = 0; i < n; i++) {
      const k = this.key(this.cell(px[i]), this.cell(py[i]), this.cell(pz[i]));
      let b = this.buckets.get(k);
      if (b === undefined) {
        b = [];
        this.buckets.set(k, b);
      }
      b.push(i);
    }
  }

  /** Visit every j != i with squared-distance(i, j) <= radius^2. */
  forEachNeighbor(
    i: number,
    radius: number,
    visit: (j: number, d2: number, dx: number, dy: number, dz: number) => void,
  ): void {
    const r2 = radius * radius;
    const xi = this.px[i], yi = this.py[i], zi = this.pz[i];
    // at least the 3x3x3 cube around the home cell; larger radii widen the sweep
    const span = Math.max(1, Math.ceil(radius / this.cellSize));
    const cx = this.cell(xi), cy = this.cell(yi), cz = this.cell(zi);
    for (let ox = -span; ox <= span; ox++) {
      for (let oy = -span; oy <= span; oy++) {
        for (let oz = -span; oz <= span; oz++) {
          const b = this.buckets.get(this.key(cx + ox, cy + oy, cz + oz));
          if (b === undefined) continue;
          for (let idx = 0; idx < b.length; idx++) {
            const j = b[idx];
            if (j === i) continue;
            const ddx = this.px[j] - xi, ddy = this.py[j] - yi, ddz = this.pz[j] - zi;
            const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
            if (d2 <= r2) visit(j, d2, ddx, ddy, ddz);
          }
        }
      }
    }
  }
}
