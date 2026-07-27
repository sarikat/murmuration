# Handoff

> Rolling snapshot of project state for the next session (or the next machine).
> Overwrite the top sections each time; keep the log at the bottom append-only.
> Update this whenever you finish meaningful work or make a decision.

_Last updated: 2026-07-26_

## Where things stand

- **Milestone 1 complete (God-mode MVP):** Full 3D murmuration with spatial
  hash, InstancedMesh rendering, OrbitControls, predator disturbance sphere,
  live cockpit sliders, and metrics. 12 Vitest tests passing, typecheck clean.
- **Branch:** `milestone-1-3d` (not yet merged to main — awaiting final review).
- **Repo:** private GitHub `sarikat/murmuration`
  (https://github.com/sarikat/murmuration), remote `origin`.
- **Tooling:** `playtest-capture` skill confirmed working for visual verification.

## Next steps

1. Merge `milestone-1-3d` to `main` after final code review.
2. Milestone 2: Hawk flight & camera embodiment (first-person hawk POV).
3. Add obstacles / wind / food world-building elements.
4. Scoring / objectives (hunt-and-catch game loop).
5. Potential GPU compute for larger flocks (currently CPU + spatial hash handles
   ~1200 birds at real-time well).

## Open questions / not yet decided

- Hawk flight & camera embodiment (deferred past Milestone 1).
- Obstacles / wind / food world-building (deferred).
- Exact bird count target and mesh style for rendering.
- Whether to add the Stop-hook auto-update + `/handoff` skill (offered, deferred).

## Custom tooling — just-in-time (decided 2026-07-26)

Do NOT clone a big fleet of agents/skills. Most generic needs are already covered
by built-in Claude Code + superpowers (Plan agent, writing-plans,
systematic-debugging, /code-review, Explore, deep-understanding). Build only
murmuration-specific tools, when the code that needs them exists:

- **`playtest-capture`** — DONE (headless screenshot skill).
- **`metrics-loop`** — TODO once the 3D sim exists: run the headless sim across
  parameter sets, compute polarization/spread, report the best. This is the
  AI-orchestration tuning engine.
- **`sim-doctrine` reviewer** — TODO once there's more sim code: enforce ADR-0001
  (no Three.js/DOM in `src/sim/`), determinism intact, invariants +
  spatial-hash-correctness tests green.

## Valuable context / gotchas

- **Dev env is temporary.** Everything must survive `git clone` + `npm install`
  on a fresh machine in a few weeks. Node pinned in `.nvmrc`; lockfile committed.
- **Two GitHub accounts on this machine:** `sarika4d` and `sarikat`. This repo
  belongs to **`sarikat`** — ensure `gh auth switch --user sarikat` before pushing.
- **Headless screenshot recipe** (software WebGL): run Chrome with
  `--headless=new --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`
  and load `http://localhost:5173/?warmup=2500` to capture an already-organized
  flock. Plain `--disable-gpu` gives no WebGL context; virtual-time-budget does
  NOT advance the rAF sim, which is why `?warmup=N` exists.

## Log (append-only)

- 2026-07-26 — Phase 0 built, tested, pushed to private repo. Brainstormed
  Milestone 1 direction (hawk + god, two modes, full 3D, sim-first, CPU+spatial
  hash). Recorded ADRs 0001–0006 and set up docs (ARCHITECTURE, HANDOFF, CLAUDE).
- 2026-07-26 — Decided custom-tooling strategy (just-in-time, don't clone a
  fleet). Built the `playtest-capture` skill and verified it end-to-end.
- 2026-07-26 — Milestone 1 God-mode MVP complete. Chunks 1–2 built pure 3D sim
  (vec3, spatialHash, flock, predator, metrics; 12 tests). Chunk 3 built render
  layer (sceneEnv, flockRenderer/InstancedMesh, predatorRenderer/sphere),
  godCamera/OrbitControls, ModeManager (hawk stubbed), PredatorController,
  Cockpit (sliders + live metrics). main.ts wires all with fixed-timestep loop
  and ?warmup=N. Visual check: 1200 birds, polarization=0.972, nnd=15.5.
  Branch: milestone-1-3d. Awaiting merge.
