# Murmuration

A bird-murmuration simulation / game, built to grow. Phase 0 is a deterministic
2D boids core (Reynolds' separation / alignment / cohesion) with a thin Three.js
render layer, a live parameter panel, and a headless test suite.

## Architecture

The one rule that everything depends on: **the simulation is a pure,
deterministic, headless module** (`src/sim/`) with zero rendering dependencies.
Rendering (`src/render/`) is a thin layer on top that only reads sim state.

- `src/sim/rng.ts` — seeded PRNG (reproducibility)
- `src/sim/boids.ts` — the flock; struct-of-arrays state, fixed-timestep `step(dt)`
- `src/sim/metrics.ts` — quantitative flock measures (polarization, nearest-neighbor distance)
- `src/render/renderer.ts` — Three.js draw layer
- `src/main.ts` — browser entry: fixed-timestep loop, HUD, live sliders

Because the core is deterministic (seed + config fully describe a run), the same
metrics serve as test oracles *and* as reward signals for automated tuning loops.

## Setup on a fresh machine

Requires Node (version pinned in `.nvmrc`). Then:

```bash
npm install
npm run dev      # http://localhost:5173  — live simulation
npm test         # headless sim tests (no browser/GPU needed)
npm run typecheck
```

That's the whole story for transferability: install Node, `git clone`,
`npm install`. Nothing machine-specific.

## Roadmap

- **Phase 0** (done): deterministic 2D boids, render layer, test spine, live tuning.
- **Phase 1**: spatial hash grid (kill the O(n²) neighbor search), scale to thousands.
- **Phase 2**: record & replay, golden/snapshot tests, visual-regression + perf CI.
- **Phase 3**: 3D, topological neighbors (~6–7), predators, wind, roosting.
- **Phase 4**: the game layer.
- **Phase 5**: GPU compute for six-figure flocks.
