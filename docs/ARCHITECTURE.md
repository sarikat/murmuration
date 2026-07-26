# Architecture

> Living document. Overwrite it when the system changes. For the *why* behind
> decisions, see the immutable records in [`adr/`](adr/). When a decision changes,
> add a new ADR (superseding the old one) and update this file.

## Doctrine (the one rule everything depends on)

The **simulation is a pure, deterministic, headless module** (`src/sim/`) with
zero rendering or DOM dependencies. Seed + config + input stream fully describe a
run. Rendering, input, and UI are separate layers that only *read* sim state.
See [ADR 0001](adr/0001-pure-deterministic-sim-core.md). Do not put Three.js or
DOM code in `src/sim/`.

## Stack

TypeScript · Three.js (render) · Vite (dev/build) · Vitest (headless tests).
Node pinned in `.nvmrc`; `package-lock.json` committed. See
[ADR 0002](adr/0002-typescript-three-vitest-stack.md).

## Current state (implemented)

**Phase 0 — shipped.** A 2D, deterministic boids core with Reynolds'
separation / alignment / cohesion, a Three.js point renderer, a live parameter
panel, and a Vitest suite (determinism, invariants, polarization metric).

```
src/
  sim/     rng.ts · boids.ts · metrics.ts  (+ *.test.ts)   ← pure, 2D
  render/  renderer.ts                                       ← Three.js points
  main.ts  fixed-timestep loop, HUD, sliders, ?warmup=N
```

Run it: `npm run dev` (→ http://localhost:5173), `npm test`, `npm run typecheck`.

## Target architecture (Milestone 1 — in design)

Moving to **full 3D**, **sim-first with the hawk stubbed** as a draggable
disturbance sphere, **CPU sim + 3D uniform-grid spatial hash**, God mode only
(Hawk mode scaffolded but stubbed). See ADRs
[0003](adr/0003-game-concept-hawk-predator-plus-god-pov.md),
[0004](adr/0004-full-3d.md),
[0005](adr/0005-milestone-1-sim-first-hawk-stubbed.md),
[0006](adr/0006-cpu-sim-with-spatial-hash.md).

Proposed module layout (pending final design approval):

```
src/
  sim/     rng · vec3 · spatialHash · flock · predator · metrics   ← pure, 3D, tested
  render/  flockRenderer (InstancedMesh) · predatorRenderer · sceneEnv
  camera/  godCamera · modeManager (God | Hawk; only God active)
  input/   predatorController (pointer → 3D predator position)
  ui/      cockpit (param sliders + live metrics)
  main.ts  fixed-timestep loop, wiring
```

Data flow (per frame): pointer → predator position; fixed-timestep loop does
`spatialHash.rebuild()` → `flock.step(dt)` (reads config + predator + neighbors)
→ renderers read sim state → god camera renders; metrics sampled for the cockpit;
cockpit sliders mutate config live.

The detailed, approved Milestone 1 spec will live in
`docs/superpowers/specs/` once the brainstorm completes.

## Testing strategy

Headless Vitest over the pure core: determinism (seed reproducibility),
invariants (no NaN, speed bounded, stays in bounds), metrics (polarization rises
as the flock organizes; predator disturbs local order), and — for Milestone 1 —
a **spatial-hash correctness property** (its neighbor set must exactly match
brute force within a radius). Visual snapshots via headless Chrome + `?warmup=N`.
