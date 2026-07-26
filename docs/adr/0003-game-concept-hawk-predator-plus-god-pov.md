# ADR 0003: Game concept — hawk predator + god POV, two modes

- **Status:** Accepted
- **Date:** 2026-07-26

## Context

The project can be many things (predator, shepherd, sandbox). We needed to fix
the core player fantasy because it drives camera, input, and which systems are
first-class.

## Decision

The game combines two points of view as **two modes you switch between**:

- **God mode** — build and tune the world: set flock parameters, place the
  predator (and later obstacles/wind/food), observe live metrics.
- **Hawk mode** — an embodied predator you fly through the flock to hunt; the
  murmuration's evasive splitting/reforming is both spectacle and challenge.

Flow: God mode (build + tune) → `Play/Possess` → Hawk mode (embodied hunt) →
`Esc` → back to God mode.

God mode doubles as the playtest / AI-loop cockpit; Hawk mode is the visceral,
showable demo.

## Consequences

- Two distinct camera + input regimes, mediated by a mode manager.
- Predator avoidance becomes a first-class simulation rule.
- Milestone 1 implements God mode only; Hawk *mode* is scaffolded but stubbed.
  See [ADR 0005](0005-milestone-1-sim-first-hawk-stubbed.md).
- Deferred (not this milestone): obstacles/wind/food world-building, scoring,
  objectives.
