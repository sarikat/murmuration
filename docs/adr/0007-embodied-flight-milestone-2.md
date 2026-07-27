# ADR 0007: Embodied flight (Milestone 2)

- **Status:** Accepted
- **Date:** 2026-07-27

## Context

Milestone 1 delivered the God-mode 3D murmuration with a mouse-dragged predator.
The core fantasy ([ADR 0003](0003-game-concept-hawk-predator-plus-god-pov.md))
always included flying through the flock. Milestone 2 makes that real: take
control of a bird and fly with the murmuration.

## Decision

Milestone 2 is a **free-flight slice** with these choices:

- **Role: both, switchable.** The player bird can be a **predator** (the flock
  flees) or a **peer** (the flock accepts you into its alignment/cohesion so you
  can lead it). A key toggles between them.
- **Controls: mouse-flight + throttle.** The bird always glides forward; the
  mouse steers pitch/yaw and it auto-banks into turns; keys control throttle and
  a flap/boost. Approachable and birdlike.
- **Camera: third-person chase.** A smooth spring-follow camera trailing
  behind/above the bird, banking with it — legible and forgiving.
- **Scope:** fly + role toggle + `God ↔ Fly` mode switch + the flock visibly
  reacts. **God mode is unchanged from M1.** No scoring/objectives yet.

## Consequences

- New units: a pure player-bird dynamics module, a flight camera, a flight input
  controller, a player-bird renderer. See
  [ADR 0008](0008-player-bird-as-pure-sim-input.md) for how the player integrates.
- The flock gains a **peer** influence path (attraction/alignment toward the
  player) alongside the existing predator flee.
- Pointer-lock UX: click-to-fly, `Esc` to release back to God mode.
- Flight "feel" is subjective and cannot be fully unit-tested — tuning constants
  live in config and are validated by playtest (and later the AI tuning loop).
- **Deferred:** scoring/objectives, first-person camera, wing-flap/juice, varied
  bird species + backdrops (the beauty pass), sound.
