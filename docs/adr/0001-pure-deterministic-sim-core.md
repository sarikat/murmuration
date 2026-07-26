# ADR 0001: Pure, deterministic, headless simulation core

- **Status:** Accepted
- **Date:** 2026-07-26

## Context

This is a bird-murmuration simulation/game intended to grow over many sessions,
with heavy use of automated testing and AI-orchestration loops, and frequent
playtesting. We need the simulation to be reproducible (for tests and replay),
runnable without a GPU/browser (for CI and headless agent loops), and decoupled
from any particular rendering engine (so we can change or upgrade rendering
later without touching the interesting logic).

## Decision

The simulation lives in `src/sim/` as a **pure, deterministic module with zero
rendering or DOM dependencies**. A run is fully described by its seed + config +
external input stream, so the same inputs always produce identical output. All
randomness flows through a single seeded PRNG. Time advances in a fixed timestep.

Rendering, input, and UI are strictly separate layers that *read* sim state and
never embed simulation logic.

## Consequences

- Tests run headless in Node in milliseconds; no GPU required.
- Runs can be recorded and replayed exactly (seed + config + input stream).
- Simulation metrics can serve as both test oracles and AI-loop reward signals.
- The rendering layer (or the whole engine) can be swapped later cheaply — e.g.
  moving the hot loop to GPU compute — because the core is isolated. See
  [ADR 0006](0006-cpu-sim-with-spatial-hash.md).
- Cost: ongoing discipline is required to keep rendering/DOM concerns out of
  `src/sim/`. This is the single most important architectural constraint.
