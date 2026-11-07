# ADR 0019: Topological neighbours — opt-in, experimental

- **Status:** Proposed (implemented opt-in; default unchanged)
- **Date:** 2026-11-07

## Context

Real starlings interact with a fixed number of nearest neighbours (~6–7),
not everyone within a fixed distance (Ballerini et al., PNAS 2008). That
keeps cohesion when a flock stretches thin and is thought to underlie the
density waves that make murmurations look the way they do. It has been on
the roadmap since Phase 3.

## Decision

Add `neighborMode: 'metric' | 'topological'` to `BoidsConfig` (default
`'metric'`), with `topologicalK` (7) and `topoSearchRadius` (90). In
topological mode each bird gathers candidates within the search radius and
keeps the k nearest (allocation-free insertion select, deterministic order).
All three rules then run over those k.

## Findings (why it is not the default)

With the metric-tuned weights, a topological flock **does not organize**:
unforced polarization ~0.3–0.5 vs ~0.97 metric, in the standard 440×260×440
roam box after 900 steps. Sweeping k ∈ {7,12}, alignment ∈ {1,2,3},
separation ∈ {1,1.7} peaked at 0.69 (k=12, ali=2, sep=1.7) and was mostly
~0.4. Hypothesis (untested): with 7 neighbours alignment information travels
slowly, and the soft roam-box boundary keeps re-randomizing headings faster
than order can spread. It is also ~2× the cost per step (larger search
radius + selection).

Under a leading peer it behaves well (heading 0.94, NND ratio 0.99, retained
0.87 in `peerScenario`) — the leader supplies the order the flock can't
generate itself.

## Consequences

- No behaviour change by default; golden fingerprints unchanged.
- Making it the default is a tuning milestone of its own: try larger roam
  volumes / gentler boundary, a speed-control term (real starlings hold
  near-constant speed), and add unforced polarization + NND to
  `metrics-loop` as a second scenario.
