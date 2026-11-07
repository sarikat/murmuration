# ADR 0020: Sim in a Web Worker — deferred, with a trigger

- **Status:** Accepted (deferral)
- **Date:** 2026-11-07

## Context

The pure sim (ADR 0001) is a natural fit for a Web Worker: no DOM, no
Three.js, seed + input fully describe it. Moving it off the main thread would
free frame time for rendering and allow bigger flocks.

## Measurements (2026-11-07, after the allocation-free step)

- One 600-bird flock: ~0.6–1.0 ms/step (was 1.87 before the perf commit).
- Worst case today, 3 active flocks (≤1800 birds): ~2–3 ms/step — roughly
  12–18% of a 60 fps frame budget, with one step per frame typically.

## Decision

Do **not** move the sim into a worker yet. Revisit when **either**:
- sim cost exceeds ~5 ms/frame (e.g. raising `MAX_ACTIVE` or flock sizes to
  push past ~4000 birds), or
- frame-time profiling shows main-thread sim time causing dropped frames on
  target hardware.

## Consequences / design notes for when it happens

- Zero-copy sharing needs `SharedArrayBuffer`, which needs cross-origin
  isolation (COOP/COEP headers). GitHub Pages cannot set headers; Netlify /
  Cloudflare Pages can. Without them, post Float32Array position snapshots
  each step with transferables (double-buffered) — fine at these sizes.
- Render interpolation (ADR 0017) already consumes prev/current position
  pairs, which is exactly the shape a worker would post.
- Input (PlayerBird) can stay on the main thread; only the flocks need to
  move. The influence is a few numbers per step.
- Determinism is unaffected: the worker runs the same pure code with the
  same fixed DT.
