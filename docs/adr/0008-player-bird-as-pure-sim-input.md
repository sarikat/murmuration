# ADR 0008: Player bird as a pure sim input; generalize Predator into Influence

- **Status:** Accepted
- **Date:** 2026-07-27

## Context

Embodied flight ([ADR 0007](0007-embodied-flight-milestone-2.md)) needs a
controllable bird that influences the flock, without breaking the pure,
deterministic, headless simulation core ([ADR 0001](0001-pure-deterministic-sim-core.md)).
Options considered:

- **A. Player as a pure sim input** — flight dynamics in a pure module; the flock
  consumes a generalized influence.
- **B. Flight dynamics in the app/camera layer** — fast to hack, but logic leaks
  out of `src/sim/`, becoming non-deterministic and untestable. Violates ADR 0001.
- **C. Player as a special boid inside the flock array** — peer behavior comes
  free, but entangles the player with flock internals and special-cases the SoA.

## Decision

Choose **A**:

- `src/sim/playerBird.ts` — a pure `PlayerBird` with `step(dt, control)`, where
  `control: ControlInput = { yaw, pitch, throttle, flap }` (normalized). Flight
  physics are deterministic: a scripted control stream yields a reproducible
  trajectory.
- **Generalize the M1 `Predator` into `Influence`**:
  `{ pos, vel, role: 'predator' | 'peer', radius, weight, active }`.
  `flock.step(dt, influence?)` handles both roles — `predator` = the existing
  flee force; `peer` = alignment toward `influence.vel` + cohesion toward
  `influence.pos`. `predator.ts` folds into `influence.ts`.

The M1 mouse-dragged sphere and the M2 player bird both produce an `Influence`
feeding the same `flock.step` — one code path, two sources.

## Consequences

- Flight physics **and** flock reaction stay pure, deterministic, and
  unit-testable (trajectory tests; peer/predator influence tests).
- `Predator` → `Influence` is a refactor with regression risk to M1's God mode;
  mitigated by the existing 12 tests plus a focused spec review.
- Generalizes (does not supersede) the predator concept from the M1 era.
