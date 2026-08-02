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

**Milestones 1 & 2 + the beauty pass + the flight-feel pass — implemented.** Full
3D murmuration sim with a God-mode cockpit, embodied flight (take control of a
bird and fly with the flock), a curated environmental atmosphere, *and* cinematic
flight feel. CPU sim + 3D uniform-grid spatial hash, InstancedMesh renderer, two
cameras (orbit + third-person chase with bank-roll and hold-to-look-around), a
generalized influence (predator flee / peer lead), pointer-lock flight controls, a
mood system (dawn/golden/dusk with crossfade), procedural sky + drifting clouds +
soft bloom + speed-scaled peripheral blur, a clean-view toggle, and a Vitest suite
(46 tests: spatial-hash correctness, determinism, invariants, metrics, player
flight dynamics, predator + peer influence, pure mood/crossfade math, and pure
flight-feel math).

```
src/
  sim/     rng.ts · vec3.ts · spatialHash.ts · flock.ts · metrics.ts
           playerBird.ts (flight dynamics) · influence.ts (predator|peer)
           (+ *.test.ts)                                   ← pure, 3D, deterministic
  render/  sceneEnv.ts (renderer/camera + bloom & radial-blur composer)
           flockRenderer.ts · predatorRenderer.ts · playerBirdRenderer.ts
           radialBlurPass.ts (speed-scaled peripheral blur)   ← Three.js
           flightFeel.ts (PURE: blur strength, look clamp, decay — tested)
    environment/ moods.ts (PURE presets + crossfade/sun/colour math, tested)
                 sky.ts (procedural Sky) · clouds.ts (drifting billboards)
                 environment.ts (orchestrates sky+clouds+fog+lights; mood crossfade)
  camera/  godCamera.ts (OrbitControls) · flightCamera.ts (chase: bank roll + free-look)
           modeManager.ts  (God | Fly)
  input/   predatorController.ts (pointer → 3D influence; inert in Fly)
           flightController.ts   (pointer-lock mouse + keys → ControlInput)
  ui/      cockpit.ts (live sliders + metrics/mode/role/speed/mood HUD)
  main.ts  fixed-timestep loop (DT=1/60), God↔Fly wiring, mood/clean-view keys,
           renders through the bloom composer, ?warmup=N
```

Run it: `npm run dev` (→ http://localhost:5173), `npm test`, `npm run typecheck`.
Controls: **God** — drag orbit · scroll zoom · hold+drag predator · shift+scroll
height. **Fly** — `F` enter · click to lock mouse · mouse steer · `W`/`Shift`
throttle · `Space` flap · `P` predator/peer · `C` hold to look around (no steer) ·
`Esc` back to God. **Anytime** — `M` cycle mood (dawn/golden/dusk) · `` ` ``/`~`
toggle the clean (HUD-hidden) view. Flight is cinematic: the camera rolls subtly
into banks, and the screen edges blur with speed.

The **environment is render-only** (ADR [0010](adr/0010-beauty-pass-environment.md)):
it reads nothing from the sim, so it can't affect determinism. `moods.ts` is pure
(no Three.js) and unit-tested; `environment.ts` applies the current (possibly
mid-crossfade) mood to the sky, fog, lights, and a flock tint each frame, and
drifts the clouds — all on wall-clock `dt`, independent of `flock.step`.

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

## Deferred

Peer behaviour that leads without collapse (Milestone 3 — ADR 0009); ambient
audio; Night/starfield + Storms (weather moods); fly-through volumetric clouds;
bird-visual upgrades (varied species, animated wings); flock-bird possession;
first-person camera; scoring/objectives; obstacles/wind; GPU compute;
topological neighbours.

## Testing strategy

Headless Vitest over the pure core: determinism (seed reproducibility),
invariants (no NaN, speed bounded, stays in bounds), metrics (polarization rises
as the flock organizes; predator disturbs local order), and the
**spatial-hash correctness property** (its neighbor set must exactly match
brute force within a radius). Visual snapshots via headless Chrome + `?warmup=N`.
