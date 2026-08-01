# Milestone 3 — Peer Behavior (influence without convergence) · Design

- **Status:** Design (not yet planned/built)
- **Date:** 2026-08-01
- **ADR:** [0009](../../adr/0009-peer-behavior-milestone-3.md)

> Design/brief for the next milestone. The TDD implementation plan is written in
> the M3 session after a brainstorm locks the mechanism choices below.

## The fantasy

You fly as a **peer** and the murmuration *responds to you as a soft leader*.
You can bend where it's heading, draw it along, and shape it — while it keeps
looking like a real murmuration: naturally spaced, shimmering, alive. You are a
conductor, not a magnet.

## The problem (why this is a milestone, not a tweak)

M2's first peer implementation combined heading-alignment with strong positional
cohesion toward the player. Result: **ultimate convergence** — every nearby bird
flew straight at the avatar and packed into a dense ball (NND ~15 → ~8;
see the M2 playtest). The interim M2 fix (`PEER_COHESION = 0.15` in `flock.ts`)
suppresses the collapse by making alignment dominate, but it's a blunt constant,
not leadership. Real peer behavior needs its own design.

## Goals / success criteria

1. **Influence:** the player measurably steers the flock's mean heading toward
   their own travel direction (leadership works).
2. **No convergence:** the flock's nearest-neighbor distance stays near its
   unforced baseline — no clumping onto the player.
3. **Beauty preserved:** polarization/shape stay healthy; the flock still looks
   like a murmuration, not a swarm on a point.
4. **Deterministic & pure:** all behavior in `src/sim/` (ADR 0001), unit-tested.

These become tests: a "peer steers heading" assertion (already exists) **plus** a
new "peer does not collapse NND" invariant, and a polarization-stays-healthy check.

## Candidate mechanisms (to evaluate in the M3 brainstorm)

- **Alignment-dominant leadership.** Peer effect is mostly heading blend toward
  `influence.vel`; positional cohesion is minimal or removed.
- **Personal-space bubble.** A short-range *repulsion* around the player plus
  intact inter-bird separation, so birds keep clearance from the avatar and each
  other. Cohesion (if any) applies only *beyond* a comfort radius.
- **Distance falloff.** Smooth taper of influence with distance instead of a hard
  cutoff at `radius`, so the flock deforms rather than snaps.
- **Leading vs. attracting.** Bias birds to fall *in behind / stream past* the
  player (follow the leader) rather than aim at the player's current point —
  e.g. target a point ahead of the player, or blend velocity not position.
- **Neighbor model.** Consider whether peer influence should respect the same
  topological/metric neighborhood as the boid rules for consistency.

## Scope

- **In:** the peer role dynamics in `src/sim/flock.ts` (and `influence.ts` if the
  shape needs new fields), new determinism/behavior tests, tuning constants in
  config, playtest validation of feel.
- **Out (later):** predator-role changes (unaffected), scoring, the beauty pass,
  first-person camera. Expressive splitting/reforming is a stretch goal, not a
  gate.

## Rough plan shape (finalize after brainstorm)

1. **Chunk 1 (pure sim):** new peer force model + tests — "steers heading" AND
   "NND stays near baseline (no collapse)" AND "polarization stays healthy."
   Replace the interim `PEER_COHESION` constant with the chosen mechanism.
2. **Chunk 2 (feel):** expose the new peer knobs (falloff, personal-space radius,
   lead distance) — HUD/config as needed — and playtest-tune. Optional: a
   metrics-loop pass to search good defaults.

## Open questions

- How strong should leadership be vs. the flock's own alignment (can you *fully*
  turn them, or only bias)?
- Personal-space radius and falloff curve — feel-tuned.
- Do we want visible "streaming behind the leader," and does that need a target
  point ahead of the player rather than the player's position?
