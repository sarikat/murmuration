# ADR 0016: Coordinated-turn flight model (bank drives the turn)

- **Status:** Accepted
- **Date:** 2026-09-01

## Context

The M2/flight-feel-pass flight model ([ADR 0007](0007-embodied-flight-milestone-2.md),
[ADR 0011](0011-flight-feel-pass.md)) made yaw/pitch direct kinematic rates —
`yaw += input * yawRate * dt` — with `roll` (bank) as a purely cosmetic auto-bank
lerped toward a target, decorative and causally backwards from real flight: a
real bird or aircraft's bank is what *produces* the turn, not a side-effect of
it. The user asked for the player bird's body to respond more realistically to
turning and directional input. Two symptoms drove the redesign:

- Turning stopped dead the instant input was released — no momentum, so the
  body read as massless.
- Bank never affected the flight path, so there was no "loading a turn" by
  pulling into a bank, and no sense that a tighter bank carves a tighter turn.

## Decision

Rework `src/sim/playerBird.ts`'s rotational dynamics (still pure/deterministic
per [ADR 0001](0001-pure-deterministic-sim-core.md); no wall-clock, only
`dt` + `ControlInput`):

- **Roll is now a critically-damped spring** toward the yaw-input's target bank
  angle (`rollStiffness`/`rollDamping` replace the old `bankLerp`), giving the
  bank real angular momentum instead of a value that lerps or snaps to target.
- **Yaw is now bank-driven (a coordinated turn):** heading-rate is mostly
  `sin(roll) * turnRateAtFullBank`, plus a small direct "rudder" authority
  (`yawRate`, cut from 2.4 to 0.6) for fine corrections without banking. Because
  the turn now comes from the bank rather than the input, releasing the stick
  doesn't stop the turn — it continues for as long as the bank holds, easing out
  as the roll spring returns to level.
- **Pulling into the turn:** pitching up while banked adds `sin(roll) *
  max(0, pitch) * pullTurnCoupling` to the yaw rate — pulling back while banked
  tightens/loads the turn, the way a real bird or aircraft does.
- **Pitch rate now has its own inertia** (`pitchAccel` eases `pitchVel` toward
  an input-driven target, instead of an instant kinematic rate) and is
  attenuated by `cos(roll)` — banked hard, less of the pull goes into climbing,
  since the lift vector is diverted into the turn.
- Renderer (`playerBirdRenderer.ts`) layers matching body-language on top,
  purely cosmetic: the tail twists into the bank, and the inner (lower) wing
  sweeps back while the outer (upper) wing extends forward — the classic
  banking-raptor silhouette. Sim stays untouched by this half of the change.

Ground/ceiling soft-avoidance keeps directly nudging `pitch` as a safety
override, unaffected by the new pitch-inertia model.

## Consequences

- Flight should read as heavier and more physically grounded: turns wind up
  and carry through, banking harder measurably tightens the turn, and pulling
  into a bank visibly loads it.
- `PlayerConfig` changes shape: `bankLerp` is gone; added `pitchAccel`,
  `rollStiffness`, `rollDamping`, `turnRateAtFullBank`, `pullTurnCoupling`;
  `yawRate`'s meaning changes (direct rudder authority only, no longer the
  primary turn rate) and its default drops accordingly.
- `PlayerBird` gains `rollVel`/`pitchVel` state (still fully deterministic —
  reproducible from a scripted control stream).
- New tests cover the causality directly (roll has momentum; the turn persists
  past stick release; a tighter bank turns faster; pulling while banked
  increases yaw rate; pitch is attenuated by bank; pitch rate itself has
  inertia) — 18 tests in `playerBird.test.ts`, up from 12, all green; typecheck
  clean; `src/sim/` otherwise untouched.
- Flight feel is still fundamentally subjective — the tuning constants above
  are a first pass, not a final calibration; **awaiting user playtest.**
- **Deferred:** speed-coupled turn radius (real birds carve tighter at low
  speed), adverse yaw/slip on fast bank reversals, first-person camera.
