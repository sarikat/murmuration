# Handoff

> Rolling snapshot of project state for the next session (or the next machine).
> Overwrite the top sections each time; keep the log at the bottom append-only.
> Update this whenever you finish meaningful work or make a decision.

_Last updated: 2026-07-27_

## ⏭️ NEXT SESSION — START HERE

**Goal:** implement Milestone 2 (embodied flight). The design, ADRs, and a full
TDD implementation plan are already written and committed on `main`.

1. `cd /Users/sarika/Code/personal/murmuration` and read: this file →
   `docs/ARCHITECTURE.md` → the plan
   `docs/superpowers/plans/2026-07-27-murmuration-milestone-2-embodied-flight.md`
   (and ADRs 0007, 0008).
2. Ensure GitHub account: `gh auth switch --user sarikat`.
3. Branch: `git checkout main && git pull && git checkout -b milestone-2-flight`.
4. Execute the plan with **superpowers:subagent-driven-development**, Chunk 1
   first (pure sim: `PlayerBird` + `Predator`→`Influence`, 21 tests), then Chunk 2
   (Fly-mode app layer). One implementer per chunk + spec & quality review each.
5. Watch the **main regression risk**: the `Predator`→`Influence` refactor must
   not change M1 God-mode behavior — the 12 existing tests guard it; also
   playtest God mode via `playtest-capture`.
6. Restart the dev server when you need to see it: `npm run dev` (it does NOT
   survive a session change). Then use `.claude/skills/playtest-capture/...`.

Sanity baseline right now: `npm test` = 12 passing, `npm run typecheck` clean,
`main` == `origin/main` at `aebd10c`, working tree clean.

## Where things stand

- **Milestone 1 complete and merged to `main`** (commit `bd83cb2`), pushed to
  `sarikat/murmuration`: full 3D God-mode murmuration (spatial hash, InstancedMesh,
  OrbitControls, predator sphere, live cockpit, metrics). 12 tests, typecheck clean.
- **Milestone 2 (embodied flight) — fully designed and planned, NOT yet built.**
  Spec + ADRs 0007/0008 + a complete TDD implementation plan are all committed on
  `main` (commits `9a5651b`, `aebd10c`). Chosen: both-switchable role
  (predator/peer), mouse-flight controls, third-person chase cam, free-flight
  slice. The next action is executing that plan (see "NEXT SESSION" above).
- **Repo:** private GitHub `sarikat/murmuration`, remote `origin`.
- **Tooling:** `playtest-capture` skill confirmed working for visual verification.

## Roadmap after M2

1. **Beauty pass** (user explicitly wants this): skybox/atmosphere/lighting +
   varied, animated bird species + backdrops. Makes flight gorgeous.
2. Scoring / objectives (a real game loop on top of flight).
3. First-person flight camera; obstacles / wind fields.
4. Bigger/more-alive flock: topological neighbors (~6–7) + GPU compute.
5. Tooling: the `metrics-loop` + record/replay for AI-orchestrated tuning.

## Open questions / not yet decided

- Exact player-bird mesh/appearance and how distinct it looks from the flock.
- Peer-influence tuning (how strongly the flock follows a peer).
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
- 2026-07-27 — Merged milestone-1-3d → main (bd83cb2), pushed. Brainstormed
  Milestone 2 (embodied flight): both-switchable predator/peer role, mouse-flight
  controls, third-person chase cam, free-flight slice. Recorded ADRs 0007–0008
  and the M2 spec. Player integrates as a pure sim input; Predator generalizes
  into Influence.
- 2026-07-27 — Wrote the M2 implementation plan (aebd10c): two chunks (pure sim:
  PlayerBird + Predator→Influence, 21 tests; then Fly-mode app layer). Session
  paused here for a fresh start; M2 is designed + planned but not yet built.
  Resume via "NEXT SESSION — START HERE" at the top of this file.
