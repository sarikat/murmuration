# ADR 0006: CPU simulation with a 3D uniform-grid spatial hash

- **Status:** Accepted
- **Date:** 2026-07-26

## Context

The 3D flock ([ADR 0004](0004-full-3d.md)) needs neighbor queries every step.
Phase 0 used a naive O(n²) search, which is the first scaling wall. We considered
three options for where/how the sim runs:

- **A. CPU + spatial-hash grid** (deterministic, headless-testable).
- **B. GPU compute (WebGPU)** — max bird count, but hard to test deterministically
  and headless; cross-GPU determinism is shaky.
- **C. ECS/game framework** — more structure, at the cost of a dependency the
  single-entity-type sim does not yet need.

## Decision

Choose **A: a CPU simulation with a 3D uniform-grid spatial hash** for neighbor
queries (cell size ≈ perception radius; scan the 27-cell neighborhood). Keep the
struct-of-arrays layout.

## Consequences

- Preserves the deterministic, headless-testable core
  ([ADR 0001](0001-pure-deterministic-sim-core.md)) that the entire test/AI-loop
  strategy depends on.
- Neighbor search drops from O(n²) toward O(n); expected ~5k–20k birds at 60fps.
- **Testability win:** the spatial hash must return exactly the same neighbor set
  as brute force within a radius — this becomes a core correctness property test.
- Ceiling is tens of thousands of birds, not hundreds of thousands. Option B
  (GPU) is deferred to a later phase; the isolated core makes that port cheap.
