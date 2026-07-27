import { describe, it, expect } from 'vitest';
import { SpatialHash } from './spatialHash';
import { mulberry32 } from './rng';

// Reference: brute-force neighbors of i within radius (indices, sorted).
function bruteForce(px: number[], py: number[], pz: number[], i: number, r: number): number[] {
  const out: number[] = [];
  const r2 = r * r;
  for (let j = 0; j < px.length; j++) {
    if (j === i) continue;
    const dx = px[j] - px[i], dy = py[j] - py[i], dz = pz[j] - pz[i];
    if (dx * dx + dy * dy + dz * dz <= r2) out.push(j);
  }
  return out.sort((a, b) => a - b);
}

describe('SpatialHash equivalence with brute force', () => {
  it('returns exactly the brute-force neighbor set (many seeds, radii, cell sizes)', () => {
    for (const seed of [1, 2, 3, 7, 42]) {
      const rand = mulberry32(seed);
      const n = 300;
      const px = Array.from({ length: n }, () => rand() * 200 - 100);
      const py = Array.from({ length: n }, () => rand() * 200 - 100);
      const pz = Array.from({ length: n }, () => rand() * 200 - 100);
      const fpx = Float32Array.from(px), fpy = Float32Array.from(py), fpz = Float32Array.from(pz);

      for (const cellSize of [5, 15, 40]) {
        const hash = new SpatialHash(cellSize);
        hash.rebuild(fpx, fpy, fpz, n);
        for (const radius of [8, 20, 55]) {
          for (const i of [0, 5, 123, 299]) {
            const got: number[] = [];
            hash.forEachNeighbor(i, radius, (j) => got.push(j));
            got.sort((a, b) => a - b);
            // brute-force over the Float32 values so rounding matches exactly
            const expected = bruteForce(
              Array.from(fpx), Array.from(fpy), Array.from(fpz), i, radius,
            );
            expect(got).toEqual(expected);
          }
        }
      }
    }
  });

  it('throws on non-positive cell size', () => {
    expect(() => new SpatialHash(0)).toThrow();
  });
});
