# ADR 0009: Peer influence as its own milestone (influence without convergence)

- **Status:** Accepted — mechanism implemented in ADR 0018
- **Date:** 2026-08-01

## Context

Milestone 2 ([ADR 0007](0007-embodied-flight-milestone-2.md)) shipped a
**peer** role: as a peer the player leads the flock instead of scattering it
([ADR 0008](0008-player-bird-as-pure-sim-input.md) generalized the predator into
`Influence { role: 'predator' | 'peer' }`). The first peer implementation added
*alignment toward the player's heading* **plus** *cohesion toward the player's
position*, both at the full influence weight over a 200-unit radius.

In playtesting this produced **ultimate convergence**: every bird within radius
steered straight at the player and packed into a dense ball (mean
nearest-neighbor distance collapsed from ~15 to ~8). That is not the intended
fantasy — the player wants to *influence* the murmuration (bend its heading, draw
it along, split and reform it) **without** the flock degenerating into a clump
stuck to the avatar.

An interim tuning now ships in M2 (peer cohesion scaled to `PEER_COHESION = 0.15`
so heading-alignment dominates and the ball no longer forms), but real peer
behavior — leadership that preserves the flock's structure and beauty — is a
design problem in its own right, not a constant to nudge.

## Decision

Make **peer behavior its own milestone (Milestone 3)** with the north-star:
**the player influences the murmuration without causing convergence.** The flock
should keep its natural spacing, shape, and shimmer while responding to the
player as a soft leader.

Design directions to explore (details in the M3 design spec):

- **Alignment-dominant leadership.** The primary peer effect is heading
  influence (the flock adopts/blends the player's travel direction), not
  positional attraction. Leadership = "where we're going," not "come to me."
- **Personal-space / anti-crowding.** A repulsion bubble immediately around the
  player (and preserved inter-bird separation) so birds never pile onto the
  avatar; cohesion, if any, only acts *beyond* a comfortable radius.
- **Distance falloff & soft edges.** Influence tapers with distance rather than a
  hard on/off at `radius`, so the flock deforms smoothly instead of snapping.
- **Structure-preserving metrics.** Success is measured, not just eyeballed: the
  player should measurably steer mean heading while polarization stays healthy
  and NND stays near its unforced baseline (no collapse). These become tests.
- **Expressive leading (stretch):** the flock trailing/streaming behind the
  player, splitting around and reforming — the "murmuration you conduct."

Milestone 3 follows the established rhythm: brainstorm → this ADR + design spec →
a TDD implementation plan → subagent-driven execution, keeping `src/sim/` pure
and deterministic (ADR 0001). The work is primarily in `src/sim/flock.ts`'s peer
branch (and possibly `influence.ts`), with tuning validated by the metrics-loop
when it exists.

## Consequences

- M2 ships with a usable-but-simple peer role (alignment-led, light cohesion);
  the collapse is gone but the behavior is deliberately minimal.
- `PEER_COHESION` in `flock.ts` is an explicit interim knob to be **replaced**
  (not merely retuned) by the M3 dynamics; it is documented as such in code.
- New sim tests will assert *both* that the player steers the flock's heading
  **and** that the flock does not converge (NND stays near baseline) — encoding
  "influence without convergence" as an invariant.
- Deferred within M3 scope decisions (personal-space radius, falloff curve,
  whether peer uses topological vs. metric neighbors) are for the M3 design.
