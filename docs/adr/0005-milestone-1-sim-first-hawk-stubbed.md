# ADR 0005: Milestone 1 = sim-first, hawk stubbed

- **Status:** Accepted
- **Date:** 2026-07-26

## Context

Full 3D ([ADR 0004](0004-full-3d.md)) with two modes
([ADR 0003](0003-game-concept-hawk-predator-plus-god-pov.md)) is a large scope.
We need a tight, valuable first milestone. The parts most amenable to automated
testing and AI-loop iteration are the flock itself and its tuning/metrics; the
flight/camera embodiment is the hardest part to auto-test.

## Decision

Milestone 1 is **sim-first with the hawk stubbed**:

- A convincing, tunable 3D murmuration.
- A God-mode cockpit: parameter sliders + live metrics.
- The "hawk" exists only as a **draggable disturbance sphere** (i.e. the
  predator-avoidance rule with a mouse-controlled position) — not real flight.

Explicitly deferred: embodied hawk flight, the Hawk camera, obstacles/wind/food
world-building, scoring, and objectives.

## Consequences

- Front-loads the testable, measurable, AI-loop-friendly work.
- The draggable sphere de-risks the real hawk: the predator rule and its metrics
  are validated before flight/camera work begins.
- "Done" for this milestone: 3D flock flies convincingly, god cockpit tunes it,
  the predator sphere visibly scatters/reforms the flock, full test suite green.
