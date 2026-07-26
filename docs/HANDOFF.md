# Handoff

> Rolling snapshot of project state for the next session (or the next machine).
> Overwrite the top sections each time; keep the log at the bottom append-only.
> Update this whenever you finish meaningful work or make a decision.

_Last updated: 2026-07-26_

## Where things stand

- **Phase 0 shipped:** deterministic 2D boids core + Three.js renderer + live
  sliders + Vitest suite (8 tests green, typecheck clean).
- **Repo:** private GitHub `sarikat/murmuration`
  (https://github.com/sarikat/murmuration), remote `origin`, branch `main`.
- **Design in progress:** Milestone 1 (3D, sim-first, hawk stubbed) is being
  brainstormed. Decisions locked and recorded as ADRs 0001–0006.
- **Tooling:** `playtest-capture` skill built (project-level, in
  `.claude/skills/`) — codifies the headless screenshot recipe.

## Next steps

1. Finish the Milestone 1 design (data flow + 3D mechanics + testing sections),
   get approval, write the spec to `docs/superpowers/specs/`.
2. Turn the spec into an implementation plan (writing-plans skill).
3. Build the 3D sim core: `vec3`, `spatialHash` (+ correctness test vs brute
   force), `flock` (3D SoA, soft boundary), `predator`, 3D `metrics`.
4. Render layer (InstancedMesh, oriented birds), god orbit camera, predator
   drag, cockpit.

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
