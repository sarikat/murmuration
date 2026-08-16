# ADR 0013: Region-seeded multiple flocks with an activation manager

- **Status:** Accepted
- **Date:** 2026-08-15

## Context

With an infinite world (ADR 0012), one global flock no longer makes sense. The
user chose **multiple independent flocks scattered across the world** that you
discover as you explore (over a single flock that follows you). Requirements:
deterministic placement (leave and return ⇒ the same flock), bounded cost
(can't simulate every flock on the map), and the existing single-influence
interaction (predator/peer) must keep working on whichever flock you're near.

## Decision

- **Region-seeded specs (pure).** `worldGen.flockSpecForRegion(rx, rz, seed,
  terrain)`: each 1280u region hosts a flock iff `hash2(rx, rz, seed⊕salt) <
  0.45`. Parameters come from a `mulberry32` stream of the region hash: count
  300–600, roam half-extents ~200/110/200, home placed inside the region
  120–180u above the local terrain maximum, and a **flat conservative
  `floorY`** = max terrain in the roam extent +30 (roam ±200 ≪ terrain
  wavelength 600, so a flat floor is cheap and safe — no per-bird terrain
  sampling).
- **`Flock` split: shared behavior vs. per-flock identity.** The constructor
  becomes `new Flock(cfg, spawn)`. `cfg` (`BoidsConfig`) is now behavior-only
  and **shared live** by all flocks — the Cockpit sliders keep affecting
  everything (count was already frozen per instance, so the split was
  natural). `spawn` (`FlockSpawn`) carries count/seed/home/half-extents/floor.
  The soft boundary reuses `boundaryAxis` on **home-relative** coordinates,
  plus a soft terrain-floor ramp on y of the same shape.
- **`sim/flockManager.ts` (pure).** Holds active `Flock`s keyed by region.
  Every ~30 steps it scans the 5×5 region neighborhood of the follow point:
  activates specs within **2000u**, deactivates beyond **2600u** (hysteresis),
  caps **3 active** (nearest wins; cap 3 × max 600 = 1800 birds). `update`
  passes the one `Influence` into every active flock's `step` — the existing
  per-bird radius gate in `flock.ts` handles the spatial limiting. Exposes
  `nearestTo`, `totalBirds`, `active`, and `applyOffset` (ADR 0014).
- **`render/flocksRenderer.ts`** replaces the per-flock renderer: one pooled
  `InstancedMesh` of capacity 1800; every frame all active flocks' matrices
  are written sequentially and `mesh.count` set to what was written.
- HUD: polarization/NND now describe the **nearest** flock; bird/flock counts
  show what's active. Activation (2000) > fog far (≤1600), so flocks
  materialize inside the haze, never on screen.

## Consequences

- Exploration has discovery: ~45% of regions host a distinct flock with its
  own size and roost; flying 2–4 km reliably encounters new ones emerging
  from the haze.
- Determinism holds end-to-end: manager tests prove same seed + same walk
  path ⇒ identical bird arrays, and deactivate/reactivate regenerates an
  identical flock (specs are pure; no world state is stored).
- Sim cost is bounded (≤1800 birds) regardless of world size; the spatial
  hash stays per-flock so neighborhoods never mix across flocks (independent
  flocks by design — inter-flock merging is out of scope).
- A freshly (re)activated flock restarts from its spawn scatter rather than a
  persisted state — accepted: the player can't see it happen (beyond fog) and
  it preserves statelessness. Persisting flock snapshots is a possible future
  extension if it ever reads wrong.
- The old single-flock path (`flockRenderer.ts`, box-extent `BoidsConfig`
  fields) is deleted.
