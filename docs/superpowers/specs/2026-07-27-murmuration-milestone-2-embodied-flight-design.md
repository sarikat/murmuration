# Milestone 2 design — embodied flight

- **Date:** 2026-07-27
- **Status:** Approved (brainstorm)
- **Decisions:** [ADR 0007](../../adr/0007-embodied-flight-milestone-2.md),
  [ADR 0008](../../adr/0008-player-bird-as-pure-sim-input.md)

## Goal

Take control of a bird and fly with the murmuration: mouse-flight controls, a
third-person chase camera, and a toggle between being a **predator** (the flock
flees) and a **peer** (the flock accepts you and you can lead it). God mode from
Milestone 1 is preserved unchanged.

## Non-goals (deferred)

Scoring/objectives; first-person camera; wing-flap and juice; varied bird species
and backdrops (the beauty pass); sound.

## Doctrine

Flight physics **and** flock reaction live in the pure, deterministic `src/sim/`
(ADR 0001). The app layer only wires input, camera, and rendering.

## Architecture

```
src/sim/
  influence.ts      NEW  Influence { pos, vel, role:'predator'|'peer', radius, weight, active }
                         (predator.ts folds into this; M1's dragged sphere -> Influence role='predator')
  playerBird.ts     NEW  pure flight dynamics: step(dt, ControlInput{yaw,pitch,throttle,flap})
  flock.ts          MOD  step(dt, influence?) handles role: predator->flee; peer->align+cohere toward player
  playerBird.test.ts / influence.test.ts  NEW
src/camera/
  flightCamera.ts   NEW  third-person spring-follow chase cam (trails behind+above, banks with roll)
  modeManager.ts    MOD  real God <-> Fly switch (Fly replaces the Hawk stub)
src/input/
  flightController.ts   NEW  pointer-lock mouse->yaw/pitch, keys->throttle/flap, key->toggle role; emits ControlInput
  predatorController.ts MOD  emits an Influence(role='predator')
src/render/
  playerBirdRenderer.ts NEW  distinct player-bird mesh, oriented by heading
src/ui/cockpit.ts   MOD  HUD shows mode (God/Fly), role (predator/peer), speed
src/main.ts         MOD  wire modeManager, both cameras, flight loop
```

## Flight dynamics (pure, `playerBird.ts`)

State: `pos`, heading (`yaw`, `pitch`), `speed`, visual `roll`. `step(dt, control)`:

```
yaw   += control.yaw   * yawRate   * dt
pitch += control.pitch * pitchRate * dt        // clamp to ±80°
speed += control.throttle * accel  * dt        // clamp [minSpeed, maxSpeed]
if flap: speed += flapImpulse (decays back toward cruise)
roll   = lerp(roll, control.yaw * maxBank, k)  // auto-bank, visual only
forward = dir(yaw, pitch); vel = forward * speed; pos += vel * dt
soft-boundary containment (same volume as the flock)
```

Deterministic: a scripted `ControlInput` stream yields a reproducible trajectory.

## Flock influence (pure, `flock.step`)

For each bird within `influence.radius`:
- **predator** — inverse-distance flee force `* weight` (unchanged from M1).
- **peer** — alignment toward `influence.vel` + cohesion toward `influence.pos`,
  each `* weight` (same shape as the flock's own rules, sourced from the player).

Tuning knobs (yawRate, pitchRate, speeds, maxBank, camera spring, peer weights)
live in config for playtest iteration and later AI-loop tuning.

## Data flow (Fly mode)

```
pointer-lock mouse + keys -> ControlInput
playerBird.step(dt, control)
derive Influence { pos: player.pos, vel: player.vel, role }
flock.step(dt, influence)
renderers (flock + player bird) read sim state
flightCamera follows the player bird -> render
```

## Mode switching (`modeManager`, gated in `main.ts`)

- **God mode** = exactly M1: orbit camera, drag the predator sphere (an Influence).
- **Fly mode**: flight camera + flight controller active, orbit disabled, player
  bird visible and stepped; Influence sourced from the player bird (role per the
  predator/peer toggle). `Esc` releases pointer-lock back to God.

## Testing strategy

1. **PlayerBird trajectory** — scripted control streams: zero input -> straight
   line; constant yaw -> ~circular path; pitch up -> altitude gain; throttle ->
   speed clamps; flap -> decaying boost; same stream -> identical result.
2. **Peer influence** — nearby birds' mean heading converges toward a peer
   Influence's heading over time (you can lead the flock).
3. **Predator influence** — the M1-style disturbance test via the generalized
   `Influence`.
4. **Regression** — all 12 existing tests stay green; the Predator->Influence
   refactor must not change M1 God-mode behavior.
5. **Playtest-only** — camera feel, pointer-lock, "does flying feel good." A
   headless screenshot confirms the player bird + chase view render; feel is a
   manual gate.

## Done criteria

- Fly with mouse-flight + third-person chase cam; `Esc` releases pointer-lock.
- Toggle predator/peer — flock visibly flees you or lets you lead it.
- `God ↔ Fly` switch; God mode unchanged from M1.
- Full suite green (trajectory, peer + predator influence, regression) + typecheck.
- Playtest confirms flight feels good.

## Risks & mitigations

- **Flight feel is subjective** → tunable config + playtest loop (later AI-loop).
- **Predator->Influence refactor regresses M1** → 12 regression tests + focused
  spec review of the refactor.
- **Pointer-lock UX** → clear click-to-fly / `Esc`-to-release.
- **Flying off forever** → the player bird is soft-boundary contained like the flock.
