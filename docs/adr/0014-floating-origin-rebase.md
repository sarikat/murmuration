# ADR 0014: Floating origin (render-frame rebase in REGION_SIZE multiples)

- **Status:** Accepted
- **Date:** 2026-08-15

## Context

The world is infinite (ADR 0012) and positions are rendered (and simulated in
`Float32Array`s) in render-space coordinates. At ~150 u/s, roughly 15 minutes
of straight flight reaches coordinates where Float32 resolution (~0.01u at
100k+) becomes visible jitter on a camera 42u from a 4u bird. Generation is
already immune — all seeding/height lookups use absolute float64 coords — but
rendering and the per-bird arrays need coordinates kept small.

## Decision

- `main.ts` tracks `worldOrigin` — the absolute coords of the render origin,
  **always a multiple of `REGION_SIZE` (1280)** so region and chunk grids stay
  aligned (`REGION_SIZE` is an exact multiple of `CHUNK_SIZE`). Invariant:
  `absolute = render + worldOrigin`.
- ~Once per second, if the follow point exceeds **16000** on |x| or |z|, a
  per-axis shift (nearest REGION_SIZE multiple) is subtracted from: the player
  bird, the influence (unless it aliases the player's position — fly mode),
  every active flock's positions + home (`FlockManager.applyOffset`), chunk
  group positions (`ChunkManager.applyOffset`), the cloud deck, the camera,
  and the god orbit target; and added to `worldOrigin`. Sub-millisecond.
- `ChunkManager` and `FlockManager` keep their own origin mirrors so
  scanning/activation continue to use absolute region/chunk indices; the
  player's ground sampler is an adapter that adds `worldOrigin` before calling
  the pure `Terrain`.
- The player bird itself stays pure and origin-unaware — the rebase is an
  external frame change applied between steps, exactly like the flocks'.

## Consequences

- Indefinite flight with no jitter; coordinates seen by Float32 stay within
  ±~17k.
- Determinism of world *content* is untouched (tested: `applyOffset` preserves
  region identity, absolute vertical quantities, and relative geometry;
  generation reads only absolute coords). Bird render-space values do incur
  one exact-magnitude float32 subtraction per rebase — a frame change, not a
  content change.
- The 16000 threshold rebases rarely (~every 2 min of sustained flight),
  far below the ~100k jitter zone.
- Anything new that stores world-space render positions (future features:
  audio emitters, persistent effects) must join the rebase or be re-derived
  per frame — note this when adding such systems.
