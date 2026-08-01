# Handoff

> Rolling snapshot of project state for the next session (or the next machine).
> Overwrite the top sections each time; keep the log at the bottom append-only.
> Update this whenever you finish meaningful work or make a decision.

_Last updated: 2026-08-01_

## ⏭️ NEXT SESSION — START HERE

**Goal:** the **beauty pass** — make flight gorgeous. M2 (embodied flight) is
built and merged. Next is skybox/atmosphere/lighting + varied, animated bird
species + backdrops (see Roadmap #1). Brainstorm direction first, then ADR + plan
before building (the M1/M2 rhythm: design → ADR → TDD plan → subagent execution).

1. `cd /Users/sarika/Code/personal/murmuration` and read: this file →
   `docs/ARCHITECTURE.md` → ADRs (skim the index; 0007/0008 cover flight).
2. Ensure GitHub account: `gh auth switch --user sarikat`.
3. `git checkout main && git pull` then branch for the new work.
4. Beauty is a visual/feel milestone — lean hard on `playtest-capture` and the
   user's eye. Keep `src/sim/` pure (ADR 0001); appearance lives in `render/`.

Sanity baseline right now: `npm test` = 22 passing, `npm run typecheck` clean,
working tree clean, M2 merged to `main`.

## Where things stand

- **Milestone 1 complete and merged** (`bd83cb2`): full 3D God-mode murmuration
  (spatial hash, InstancedMesh, OrbitControls, predator sphere, cockpit, metrics).
- **Milestone 2 (embodied flight) complete and merged.** Fly a bird with the
  flock: pure `PlayerBird` flight dynamics + `Influence` (generalized the M1
  predator into `predator|peer`), a third-person chase camera, pointer-lock
  flight controls, a distinct player-bird mesh, and a God↔Fly mode switch. God
  mode is unchanged from M1 (verified: 1200 birds, pol 0.972, nnd 15.5). 23 tests,
  typecheck clean. Post-playtest refinements: **bird-like flight** (glide drag +
  flap surge, slower start 40 / cap 150 — no more flying straight into walls); an
  **orientation environment** (gradient sky, ground grid, brighter bounds — the
  void was disorienting); **peer no longer collapses** the flock (interim, see M3);
  snappier steer sensitivity.
  Controls: `F` fly · click-lock mouse · mouse steer · `W`/`Shift` throttle ·
  `Space` flap · `P` predator/peer · `Esc` god.
- **Repo:** private GitHub `sarikat/murmuration`, remote `origin`.
- **Tooling:** `playtest-capture` skill confirmed working for God-mode capture.
  (Fly mode needs live pointer-lock/keyboard for feel; a temporary auto-fly patch
  can force a headless fly render for regression screenshots.)

## Roadmap after M2

Two designed-and-ready candidate milestones (user picks order):

- **Milestone 3 — Peer behavior** (designed 2026-08-01: ADR 0009 + spec
  `docs/superpowers/specs/2026-08-01-murmuration-milestone-3-peer-behavior-design.md`).
  Make the peer role *influence without convergence* — lead the flock's heading
  and shape it while it keeps natural spacing (no clumping onto you). M2 ships an
  interim `PEER_COHESION = 0.15` stopgap in `flock.ts`; M3 replaces it with real
  spacing-preserving leadership + tests ("steers heading" AND "NND stays near
  baseline"). Needs brainstorm → TDD plan → build.
- **Beauty pass** (user explicitly wants this): richer skybox/atmosphere/lighting
  + varied, animated bird species + backdrops. M2 added a functional orientation
  environment (gradient sky, ground grid, brighter bounds); this makes it
  genuinely gorgeous.

Then: scoring/objectives · first-person camera · obstacles/wind · bigger flock
(topological neighbors + GPU) · tooling (`metrics-loop` + record/replay).

## Open questions / not yet decided

- Peer leadership mechanism (personal-space bubble vs. distance falloff vs.
  lead-point-ahead) — the core of Milestone 3; see ADR 0009.
- Exact player-bird mesh/appearance and how distinct it looks from the flock.
- Fly-mode wall behavior: hard clamp (current) vs. a gentle auto-turn-away.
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
- 2026-08-01 — Built Milestone 2 (embodied flight) via subagent-driven
  development. Chunk 1 (pure sim): `PlayerBird` flight dynamics + generalized
  `Predator`→`Influence` (predator flee / peer lead); `flock.step(dt, influence?)`.
  Chunk 2 (app layer): `FlightCamera` chase cam, pointer-lock `FlightController`,
  `PlayerBirdRenderer`, God↔Fly `ModeManager`, main wiring + HUD. One implementer
  per chunk + spec & quality reviews each; review fixes: dedupe volume extents +
  auto-bank test (Ch1); key-repeat debounce, hide fly-mode predator sphere, named
  tuning consts (Ch2). Key design: in Fly the player bird owns the `influence`
  (aliased by reference); PredatorController is mode-guarded and influence pos/vel
  are de-aliased on returning to God, so M1 God behavior is byte-identical.
  22 tests green, typecheck clean; God regression pixel-clean; fly render verified
  headless. Awaited user flight-feel playtest before merge.
- 2026-08-01 — M2 flight-feel playtest revealed fixes (still pre-merge on
  milestone-2-flight): (1) flight was too fast into walls → new bird-like model
  (glide drag toward a slow floor + flap surge, slower start/cap); (2) the dark
  void gave no orientation → added a gradient sky, ground grid, brighter bounds,
  hemisphere light; (3) peer mode collapsed the flock into a ball → interim
  alignment-dominant peer (light 0.15 cohesion) and **designed Milestone 3 (peer
  behavior)**: ADR 0009 + spec, goal "influence without convergence"; (4) bumped
  flight steer sensitivity. 23 tests green, typecheck clean.
