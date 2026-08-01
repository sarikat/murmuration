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

**Milestones 1 & 2 — implemented.** Full 3D murmuration sim with a God-mode
cockpit *and* embodied flight (take control of a bird and fly with the flock).
CPU sim + 3D uniform-grid spatial hash, InstancedMesh renderer, two cameras
(orbit + third-person chase), a generalized influence (predator flee / peer
lead), pointer-lock flight controls, live parameter sliders, and a Vitest suite
(22 tests: spatial-hash correctness, determinism, invariants, metrics, player
flight dynamics, predator + peer influence).

```
src/
  sim/     rng.ts · vec3.ts · spatialHash.ts · flock.ts · metrics.ts
           playerBird.ts (flight dynamics) · influence.ts (predator|peer)
           (+ *.test.ts)                                   ← pure, 3D, deterministic
  render/  sceneEnv.ts · flockRenderer.ts · predatorRenderer.ts
           playerBirdRenderer.ts                           ← Three.js
  camera/  godCamera.ts (OrbitControls) · flightCamera.ts (chase)
           modeManager.ts  (God | Fly)
  input/   predatorController.ts (pointer → 3D influence; inert in Fly)
           flightController.ts   (pointer-lock mouse + keys → ControlInput)
  ui/      cockpit.ts (live sliders + metrics/mode/role/speed HUD)
  main.ts  fixed-timestep loop (DT=1/60), God↔Fly wiring, ?warmup=N
```

Run it: `npm run dev` (→ http://localhost:5173), `npm test`, `npm run typecheck`.
Controls: **God** — drag orbit · scroll zoom · hold+drag predator · shift+scroll
height. **Fly** — `F` enter · click to lock mouse · mouse steer · `W`/`Shift`
throttle · `Space` flap · `P` predator/peer · `Esc` back to God.

Data flow (per fixed step):
- **God:** pointer → `influence` (dragged predator) → `flock.step(dt, influence)`;
  OrbitControls drives the shared camera.
- **Fly:** `flightController.sample()` → `ControlInput` → `playerBird.step()`; the
  player bird then *becomes* the `influence` (role predator/peer) →
  `flock.step(dt, influence)`; `flightCamera` chases the bird.

Both modes share one `flock.step` and one `env.camera`. Metrics sampled every
500 ms; cockpit sliders mutate config live. The player integrates as a pure sim
input (ADR [0008](adr/0008-player-bird-as-pure-sim-input.md)); the M1 `Predator`
was generalized into `Influence` (folded `predator.ts` into `influence.ts`).

## Deferred (beyond M2)

Scoring/objectives, first-person camera, wing-flap/juice, varied species +
backdrops (the beauty pass), sound, GPU compute, topological neighbors.

## Testing strategy

Headless Vitest over the pure core: determinism (seed reproducibility),
invariants (no NaN, speed bounded, stays in bounds), metrics (polarization rises
as the flock organizes; predator disturbs local order), and the
**spatial-hash correctness property** (its neighbor set must exactly match
brute force within a radius). Visual snapshots via headless Chrome + `?warmup=N`.
