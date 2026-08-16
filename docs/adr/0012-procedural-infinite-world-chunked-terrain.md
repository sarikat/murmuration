# ADR 0012: Procedural infinite world — deterministic terrain + chunk streaming under haze

- **Status:** Accepted
- **Date:** 2026-08-15

## Context

Through the flight-feel pass the game confined the player and one 1200-bird
flock to a fixed box (±220 × ±130 × ±220) with a GridHelper floor and
Box3Helper walls. The next step in the meditative fantasy is an **infinite
world**: a rolling forest floor of misty conifer silhouettes streaming beneath
you forever. User decisions from brainstorm: misty-silhouette forest style;
soft no-crash ground; multiple scattered flocks (ADR 0013).

Constraints:

- The sim doctrine (ADR 0001) must hold — anything the sim reads (terrain
  heights for flock floors and the player's ground) must be pure and
  deterministic.
- Streaming must be invisible: no pop-in, no seams, no hitches.
- Revisiting any place must regenerate the identical world.

## Decision

- **Determinism from absolute coordinates.** New pure modules in `src/sim/`:
  `noise.ts` (`hash2` imul-avalanche over integer lattice + seed, `valueNoise2`
  with quintic fade — `Math.floor`, not `|0`, so there is no seam at negative
  coords — and `fbm2`), `terrain.ts` (`Terrain.heightAt(x, z)` over fbm2:
  baseY −140, amplitude 90, scale 600, 4 octaves; plus `maxHeightIn` for flock
  floors), and `worldGen.ts` (`CHUNK_SIZE = 320`, `REGION_SIZE = 1280`,
  `treesForChunk` — 20–50 conifers per chunk, clumped by a low-frequency
  density field). Everything is a pure function of absolute world coords /
  integer chunk indices hashed with the world seed (float64 — exact at any
  reachable distance). No stored world state exists, so revisits are identical
  by construction, and a floating-origin rebase (ADR 0014) cannot perturb it.
- **Haze hides all streaming.** Fog is **linear** `THREE.Fog` (reaches exactly
  zero visibility at `far`, unlike FogExp2), retuned per mood to far 1300–1600
  (dawn 1500 / golden 1600 / dusk 1300). The chunk load radius (1800) and
  flock activation radius (2000) both sit beyond fog far, so all pop-in
  happens inside opaque haze.
- **`render/terrain/chunkManager.ts`** streams ground + trees around a follow
  point: keep chunks within 1800u, drop beyond 2100u (hysteresis; ~95–100
  chunks ≈ 250k tris). Per chunk: `PlaneGeometry(320, 320, 32, 32)` displaced
  by `terrain.heightAt` at **absolute** coords — shared edge vertices sample
  the same pure function, so chunks are seamless with no skirts — then
  `computeVertexNormals()`; one `InstancedMesh` of a shared cone for trees
  (matrices set once). Builds are queued nearest-first, **max 2 per frame**;
  geometry is disposed on unload. `setColors` applies per-mood terrain/tree
  tints (new `terrain`/`trees` fields on `Mood`).
- **Soft, no-crash player ground.** `PlayerBird` accepts an optional pure
  `HeightSampler`; within 35u of the ground the nose blends upward and a
  gentle updraft ramps in (linear ramp, same shape as the flock's
  `boundaryAxis`), with a last-resort floor at terrain +6. A matching soft
  ceiling (350 soft / 450 hard) bounds altitude. The old X/Z hard clamps are
  deleted — flight is unbounded horizontally. GridHelper/Box3Helper removed.

## Consequences

- The world is infinite and byte-reproducible: same seed + same path ⇒ same
  hills, same trees, forever. Pure-module tests cover noise determinism/range/
  continuity/negative-coord seams, terrain bounds, and tree/spec layout.
- The sim stays headless: the renderer and the sim consume the *same*
  `Terrain` instance, so ground truth cannot diverge between them.
- Chunk building is CPU-side (≤2/frame ≈ 2×1100 height samples) — measured
  well under a frame; revisit if chunk resolution grows.
- The fixed "volume" concept is gone: `BoidsConfig` no longer carries box
  extents (see ADR 0013), and the camera/predator controls anchor to the
  follow point instead of an absolute box.
- Deferred: terrain variety (biomes, water), tree variety/LOD, shadows,
  collision with trees (they are silhouettes in haze, not obstacles).
