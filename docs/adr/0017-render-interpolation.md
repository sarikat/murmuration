# ADR 0017: Render interpolation between fixed sim steps

- **Status:** Accepted
- **Date:** 2026-11-07

## Context

The sim steps at a fixed DT = 1/60 s (ADR 0001); `main.ts` runs 0..n steps
per display frame from an accumulator, then draws the *latest* step. Whenever
display frames and sim steps don't line up — always on a 120/144 Hz display,
and whenever a 60 Hz frame drifts — some frames repeat a position and others
skip one. Birds and the chase camera visibly judder.

The chase camera also ran *inside* the fixed-step loop, so its smoothing
advanced 0, 1 or 2 times per frame.

## Decision

Draw a blend between the previous and current fixed step, at
`alpha = acc / DT` (the classic "fix your timestep" scheme).

- **Flocks:** `Flock` keeps `prevPosX/Y/Z`, copied at the start of each step
  and shifted by `applyOffset`. These are plain arrays: the sim never reads
  them, so purity/determinism are untouched (golden fingerprints unchanged).
  `FlocksRenderer.update(manager, alpha)` lerps.
- **Player bird:** a render-side `BirdPose` (pure, `render/birdPose.ts`) holds
  the previous step's pos/vel/roll; `lerpPose` produces the drawn pose. The
  floating-origin rebase shifts it too (ADR 0014).
- **Speed is not blended.** The renderer detects wingbeats (`FLAP_DETECT`) and
  wraith effort from per-frame speed jumps; blending would smear a flap's
  jump across two frames and below threshold.
- **The chase camera moves to the per-frame path**, fed the blended pose and
  the real frame dt (its smoothing was already `1 - k^dt`, frame-rate
  independent).

## Consequences

- Smooth motion at any refresh rate; up to one sim step (16.7 ms) of added
  visual latency — the standard trade.
- New systems that store render-space positions for drawing must also store
  (and rebase) a previous copy if they want to be smooth.
- Anything newly spawned has prev = current, so it never streaks in from 0,0,0.
