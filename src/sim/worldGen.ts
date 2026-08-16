// Deterministic world layout: which trees stand in a chunk, which regions host
// a flock. Everything derives from integer chunk/region indices hashed with the
// world seed — no stored state, so any region regenerates identically on
// revisit. Pure (no Three.js, no DOM).

import { hash2 } from './noise';
import { mulberry32 } from './rng';
import type { Terrain } from './terrain';

/** Terrain chunk edge length (world units). Chunk (cx, cz) covers x ∈ [cx·S, (cx+1)·S). */
export const CHUNK_SIZE = 320;
/** Flock region edge length. Exactly 4 chunks — a multiple, so floating-origin
 * rebases (multiples of REGION_SIZE) keep both grids aligned. */
export const REGION_SIZE = 1280;

// Distinct salts so tree layout, flock presence, and flock params draw from
// independent hash streams even at the same lattice point.
const TREE_SALT = 0x1f3d5b79;
const TREE_DENSITY_SALT = 0x2c4e6a8b;
const FLOCK_PRESENCE_SALT = 0x3b5d7f91;
const FLOCK_PARAM_SALT = 0x4a6c8ea3;

/** Fraction of regions that host a flock. */
const FLOCK_PROBABILITY = 0.45;

export interface TreeInstance {
  x: number; z: number;  // absolute world coords
  y: number;             // ground height at (x, z)
  height: number;        // trunk-to-tip height
  radius: number;        // base radius
}

/**
 * Trees for chunk (cx, cz): 20–50 conifers, count modulated by a low-frequency
 * density field (clumped stands + clearings). Positions/sizes come from a
 * mulberry32 stream seeded by the chunk hash; y from the shared terrain.
 */
export function treesForChunk(cx: number, cz: number, worldSeed: number, terrain: Terrain): TreeInstance[] {
  // Low-frequency density in [0,1]: hash the containing 4×4-chunk cell corners
  // and blend — cheap clumping without another noise channel.
  const density = densityAt(cx, cz, worldSeed);
  const count = 20 + Math.floor(density * 30.999); // 20..50
  const rand = mulberry32(seedFrom(cx, cz, worldSeed, TREE_SALT));
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  const trees: TreeInstance[] = [];
  for (let i = 0; i < count; i++) {
    const x = x0 + rand() * CHUNK_SIZE;
    const z = z0 + rand() * CHUNK_SIZE;
    trees.push({
      x, z,
      y: terrain.heightAt(x, z),
      height: 18 + rand() * 17, // 18..35
      radius: 5 + rand() * 4,   // 5..9
    });
  }
  return trees;
}

/** Smooth [0,1] density over a coarse (4-chunk) lattice — clumps and clearings. */
function densityAt(cx: number, cz: number, worldSeed: number): number {
  const gx = cx / 4, gz = cz / 4;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const s = worldSeed ^ TREE_DENSITY_SALT;
  const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s);
  const c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return top + (bot - top) * fz;
}

/** Everything needed to (re)construct one region's flock, deterministically. */
export interface FlockSpec {
  rx: number; rz: number;   // region indices (identity)
  seed: number;             // per-flock RNG seed
  count: number;            // 300..600 birds
  home: { x: number; y: number; z: number }; // roam-volume center (absolute)
  halfX: number; halfY: number; halfZ: number; // roam half-extents around home
  floorY: number;           // conservative flat terrain floor for this roam area
}

/**
 * The flock (or absence of one) for region (rx, rz). ~45% of regions host a
 * flock; all parameters come from a mulberry32 stream seeded by the region
 * hash, with home altitude and floor derived from the local terrain maximum.
 */
export function flockSpecForRegion(rx: number, rz: number, worldSeed: number, terrain: Terrain): FlockSpec | null {
  if (hash2(rx, rz, worldSeed ^ FLOCK_PRESENCE_SALT) >= FLOCK_PROBABILITY) return null;
  const rand = mulberry32(seedFrom(rx, rz, worldSeed, FLOCK_PARAM_SALT));
  const count = 300 + Math.floor(rand() * 301); // 300..600

  const halfX = 180 + rand() * 50;  // ~200
  const halfY = 95 + rand() * 30;   // ~110
  const halfZ = 180 + rand() * 50;  // ~200

  // Home sits inside the region with enough margin that the roam volume stays
  // roughly region-local.
  const cxCenter = (rx + 0.5) * REGION_SIZE;
  const czCenter = (rz + 0.5) * REGION_SIZE;
  const wiggle = REGION_SIZE / 2 - 280;
  const hx = cxCenter + (rand() * 2 - 1) * wiggle;
  const hz = czCenter + (rand() * 2 - 1) * wiggle;

  const tMax = terrain.maxHeightIn(hx, hz, Math.max(halfX, halfZ));
  const floorY = tMax + 30;
  const hy = tMax + 120 + rand() * 60; // 120..180 above the local terrain max

  return {
    rx, rz,
    seed: seedFrom(rx, rz, worldSeed, FLOCK_PARAM_SALT ^ 0x7fff),
    count,
    home: { x: hx, y: hy, z: hz },
    halfX, halfY, halfZ,
    floorY,
  };
}

/** Integer seed for mulberry32 from a lattice point + salt. */
function seedFrom(ix: number, iz: number, worldSeed: number, salt: number): number {
  return (hash2(ix, iz, worldSeed ^ salt) * 4294967296) >>> 0;
}
