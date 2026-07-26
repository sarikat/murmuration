# Milestone 1 design — 3D murmuration, sim-first

- **Date:** 2026-07-26
- **Status:** Approved (brainstorm)
- **Decisions:** [ADR 0001](../../adr/0001-pure-deterministic-sim-core.md),
  [0002](../../adr/0002-typescript-three-vitest-stack.md),
  [0003](../../adr/0003-game-concept-hawk-predator-plus-god-pov.md),
  [0004](../../adr/0004-full-3d.md),
  [0005](../../adr/0005-milestone-1-sim-first-hawk-stubbed.md),
  [0006](../../adr/0006-cpu-sim-with-spatial-hash.md)

## Goal

A convincing, tunable 3D bird murmuration you can disturb with a draggable
"predator" sphere, observed and tuned from a God-mode cockpit — with a headless
test suite proving it is correct, deterministic, and performant.

This is the foundation slice of a larger hawk-vs-flock game. It front-loads the
parts amenable to automated testing and AI-loop iteration and defers embodied
flight.

## Non-goals (explicitly deferred)

Embodied hawk flight and the Hawk camera; obstacles / wind / food
world-building; scoring and objectives; GPU compute; topological (k-nearest)
neighbor interaction. Hawk *mode* is scaffolded in the mode manager but stubbed.

## Doctrine

The simulation is a pure, deterministic, headless module (`src/sim/`) with zero
Three.js/DOM dependencies. Seed + config + input stream fully describe a run.
Rendering, input, and UI only read sim state. (ADR 0001.)

## Architecture

```
src/
  sim/                       pure, deterministic, 3D — fully unit-tested
    rng.ts                   seeded PRNG (reuse mulberry32)
    vec3.ts                  minimal 3D vector helpers
    spatialHash.ts           3D uniform grid; O(n) neighbor queries
    flock.ts                 SoA state (posX/Y/Z, velX/Y/Z); step(dt)
    predator.ts              position + fearRadius + fleeWeight (hawk stub)
    metrics.ts               3D polarization, nearest-neighbor distance, spread
  render/                    Three.js — reads sim state, never writes it
    flockRenderer.ts         InstancedMesh of velocity-oriented bird meshes
    predatorRenderer.ts      the draggable sphere
    sceneEnv.ts              scene, lights, bounds visualization
  camera/
    godCamera.ts             orbit around the flock volume
    modeManager.ts           God | Hawk enum (only God active; Hawk stubbed)
  input/
    predatorController.ts    pointer → predator position in 3D
  ui/
    cockpit.ts               parameter sliders + live metrics HUD
  main.ts                    fixed-timestep loop, wiring
```

### Component responsibilities & interfaces

- **`SpatialHash`** — `rebuild(posX, posY, posZ, n)` buckets birds into a uniform
  grid (cell size ≈ perception radius); `forEachNeighbor(i, radius, visit)` scans
  the 27-cell neighborhood. Depends on nothing but the position arrays.
- **`Flock`** — owns SoA state and `step(dt)`. Reads a `BoidsConfig` and a
  `Predator`. Uses `SpatialHash` for neighbor queries. Deterministic.
- **`Predator`** — a position (`Vec3`), `fearRadius`, `fleeWeight`. Set each
  frame from input; consumed by `Flock`.
- **`metrics`** — pure functions over a `Flock` (test oracles + AI-loop signals).
- **`FlockRenderer` / `PredatorRenderer`** — read sim state, write Three.js
  instance transforms; no sim logic.
- **`GodCamera`**, **`ModeManager`**, **`PredatorController`**, **`Cockpit`** —
  app-layer glue; none contain simulation logic.

## Data flow

```
pointer ──▶ predator.position                 (god mode, each frame)
every fixed DT (accumulator loop):
  spatialHash.rebuild(positions)
  flock.step(dt):
    per bird → scan 27 neighbor cells within perception radius
      → separation + alignment + cohesion + predator-flee
      → integrate (semi-implicit Euler) → soft boundary → clamp speed
render: flockRenderer + predatorRenderer read state → godCamera renders
sampled (~2 Hz): metrics → cockpit
cockpit sliders mutate config in place → read by flock next step
```

Fixed timestep decouples sim from render framerate and preserves reproducibility.

## 3D mechanics

- **Soft boundary** (replaces 2D toroidal wrap): birds near the volume edge get a
  steering force back toward center, proportional to how far past a margin they
  are. Keeps the flock a cohesive cloud. Invariant test becomes "within bounds +
  margin," not strict wrap.
- **Predator = flee force**: birds within `fearRadius` steer directly away,
  weighted above the three base rules. Dragging the sphere carves/scatters the
  flock; it is the seed of the real hawk.
- **Pointer → 3D**: raycast the cursor onto a horizontal plane through the flock
  center; scroll wheel raises/lowers that plane's height. Simple; refine later.
- **Rendering**: one `InstancedMesh`; per-instance transform = position + a
  quaternion aligning the mesh nose to velocity. **Camera**: god orbit around the
  volume center.

## Testing strategy

All headless over the pure core (Vitest):

1. **Determinism** — seed + config → identical 3D state after N steps; and under
   a scripted predator path.
2. **Invariants** — no NaN/Inf; speed ≤ maxSpeed; positions within bounds+margin.
3. **Spatial-hash correctness** *(critical)* — grid neighbor set == brute-force
   set within radius, across many random seeds.
4. **Metrics behavior** — polarization rises as the flock organizes; predator
   demonstrably lowers local order / raises nearby spread.
5. **Perf smoke** — step-time vs N; grid ≪ brute force at large N.
6. **Golden snapshot** — hash of state after N steps (regression tripwire).
7. **Visual** — `playtest-capture` skill + `?warmup=N`.

## "Done" criteria

- 3D murmuration flies convincingly (grid-accelerated, soft boundary).
- God orbit camera.
- Draggable predator sphere visibly scatters & reforms the flock.
- God cockpit: live sliders + metrics (polarization, NN distance, fps).
- Full suite green + typecheck clean + `playtest-capture` works.

## Risks & mitigations

- **Neighbor-search bug hides in the grid** → mitigated by the brute-force
  equivalence property test (#3).
- **Flock disperses or collapses in 3D** (parameter sensitivity) → soft boundary
  + nearest-neighbor-distance metric guardrail + live cockpit tuning.
- **Determinism drift from predator input** → treat predator position as a
  recorded input stream for replay.
- **CPU perf ceiling** → grid keeps M1 counts comfortable; GPU path deferred
  (ADR 0006) and cheap to add later thanks to the isolated core.
