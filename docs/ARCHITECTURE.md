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

**Milestone 1 — implemented.** Full 3D murmuration sim with God-mode cockpit.
CPU sim + 3D uniform-grid spatial hash, InstancedMesh renderer, orbit camera,
predator disturbance sphere, live parameter sliders, and a Vitest suite
(12 tests: spatial-hash correctness, determinism, invariants, metrics).

```
src/
  sim/     rng.ts · vec3.ts · spatialHash.ts · flock.ts · predator.ts · metrics.ts
           (+ *.test.ts)                                   ← pure, 3D, deterministic
  render/  sceneEnv.ts · flockRenderer.ts · predatorRenderer.ts  ← Three.js
  camera/  godCamera.ts · modeManager.ts  (God | Hawk; Hawk stubbed)
  input/   predatorController.ts (pointer → 3D predator position)
  ui/      cockpit.ts (live sliders + metrics HUD)
  main.ts  fixed-timestep loop (DT=1/60), wiring, ?warmup=N
```

Run it: `npm run dev` (→ http://localhost:5173), `npm test`, `npm run typecheck`.

Data flow (per frame): pointer → predator position; fixed-timestep loop does
`spatialHash.rebuild()` → `flock.step(dt, predator)` (reads config + predator +
neighbors) → renderers read sim state → OrbitControls renders; metrics sampled
every 500 ms for the cockpit; cockpit sliders mutate config live.

## Target architecture (Milestone 2 — embodied flight, in design)

Take control of a bird and fly with the flock: mouse-flight controls, a
third-person chase camera, and a toggle between **predator** (flock flees) and
**peer** (flock accepts you / you can lead). God mode stays as-is.

Key changes (see ADRs [0007](adr/0007-embodied-flight-milestone-2.md),
[0008](adr/0008-player-bird-as-pure-sim-input.md), and the spec in
`docs/superpowers/specs/2026-07-27-murmuration-milestone-2-embodied-flight-design.md`):

- `src/sim/playerBird.ts` (NEW, pure) — flight dynamics `step(dt, ControlInput)`.
- `src/sim/influence.ts` (NEW, pure) — generalizes `predator.ts` into
  `Influence { pos, vel, role:'predator'|'peer', radius, weight, active }`;
  `flock.step(dt, influence?)` handles both roles.
- `src/camera/flightCamera.ts` (NEW) + `modeManager` gains a real `God ↔ Fly` switch.
- `src/input/flightController.ts` (NEW) — pointer-lock mouse + keys → ControlInput.
- `src/render/playerBirdRenderer.ts` (NEW).

Still deferred beyond M2: scoring/objectives, first-person camera, wing-flap/juice,
varied species + backdrops (beauty pass), GPU compute, topological neighbors.

## Testing strategy

Headless Vitest over the pure core: determinism (seed reproducibility),
invariants (no NaN, speed bounded, stays in bounds), metrics (polarization rises
as the flock organizes; predator disturbs local order), and the
**spatial-hash correctness property** (its neighbor set must exactly match
brute force within a radius). Visual snapshots via headless Chrome + `?warmup=N`.
