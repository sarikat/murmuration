// Deterministic 2D value noise over ABSOLUTE world coordinates. Pure — no
// Three.js, no DOM. Every terrain height, tree placement, and flock spec in the
// infinite world derives from these functions + the world seed, so revisiting
// any region regenerates identical content (float64 math is exact at any
// reachable distance; there is no accumulated state).

/**
 * Hash integer lattice coordinates + seed to a uniform float in [0, 1).
 * imul-based avalanche (mulberry32-style finalizer). Uses the raw (possibly
 * negative) int32 inputs directly — mixing is symmetric around zero, so there
 * is no seam or mirroring at negative coordinates.
 */
export function hash2(ix: number, iz: number, seed: number): number {
  let h = (ix | 0) * 0x27d4eb2d;
  h = (h ^ Math.imul(iz | 0, 0x165667b1)) | 0;
  h = (h + (seed | 0)) | 0;
  h = (h + 0x6d2b79f5) | 0;
  let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Quintic fade (Perlin): 6t^5 - 15t^4 + 10t^3 — C2-continuous at cell edges. */
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * 2D value noise in [-1, 1]. Bilinear blend of hashed lattice corners with a
 * quintic fade. IMPORTANT: uses Math.floor (not |0) so negative coordinates
 * fall in the correct cell — `|0` truncates toward zero and would double-width
 * the cell straddling 0, creating a visible seam.
 */
export function valueNoise2(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fade(fx), v = fade(fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  const top = a + (b - a) * u;
  const bot = c + (d - c) * u;
  return (top + (bot - top) * v) * 2 - 1;
}

/**
 * Fractal Brownian motion over valueNoise2: `octaves` layers, lacunarity 2,
 * gain 0.5, normalized back to [-1, 1].
 */
export function fbm2(x: number, z: number, seed: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    // Offset the seed per octave so layers are uncorrelated.
    sum += valueNoise2(x * freq, z * freq, (seed + o * 0x9e3779b9) | 0) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
