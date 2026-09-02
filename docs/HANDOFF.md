# Handoff

> Rolling snapshot of project state for the next session (or the next machine).
> Overwrite the top sections each time; keep the log at the bottom append-only.
> Update this whenever you finish meaningful work or make a decision.

_Last updated: 2026-09-01_

## ⏭️ NEXT SESSION — START HERE

**Uncommitted on top of `wraith-pass`: the coordinated-turn flight model**
(ADR 0016). `src/sim/playerBird.ts` — bank is now a spring that drives the
turn (not a cosmetic auto-bank), pitch has inertia and is bank-attenuated,
pulling up while banked loads the turn tighter. `playerBirdRenderer.ts` adds
matching body language (tail twist, differential wing sweep into the bank).
116 tests green (18 in `playerBird.test.ts`, up from 12), typecheck clean.
**Not yet committed — awaiting user flight-feel playtest.** Fly with `?fly=1`
and try holding a bank through a release, and pulling up mid-turn.

**The wraith pass is BUILT on branch `wraith-pass`, not merged.** The remaining
gate is your interactive feel playtest: the attack/decay curve, and whether the
ghost↔material transition reads while actually flying. 109 tests green,
typecheck clean, `src/sim/` untouched.

1. `cd /Users/sarika/Code/personal/murmuration` and read: this file →
   `docs/ARCHITECTURE.md` → ADR 0015 → the wraith spec.
2. Playtest: `npm run dev -- --port 5180 --strictPort`, press `F`, then glide
   (should come apart) and flap hard (should materialize). Cycle moods with `M`.
3. If the feel is right, merge. If not, the tuning knobs are below.

**Headless capture is a weak instrument for this pass** — the render loop
advances a nondeterministic number of frames under Chrome's virtual time, so two
captures are never the same world state and cannot be A/B'd. The bird is also
only ~15px at the 42u chase distance. Verification was done by temporarily
scaling the bird 10× (reverted). Query params exist to help: `?fly=1` (the bird
is hidden in God mode), `?solidity=0..1`, `?mood=N`, and `capture.sh` takes an
EXTRA_QUERY 4th arg.

**Wraith tuning knobs:**
- *Feel* — `render/wraith.ts`: `EFFORT_GAIN` 0.007 (one flap charges ~0.35 —
  deliberately partial), `CHARGE_HALF_LIFE` 1.75s (MUST stay above
  playerBirdRenderer's `FLAP_BURST` 0.9s or solidity flickers inside a single
  wingbeat), `ATTACK_TAU` 0.05s, `MAX_DISSOLVE` 0.65 (the legibility floor —
  keeps the erosion front outboard of the wrist), `RIM_MIN`/`RIM_MAX` 0.35/1.0.
- *Look* — `render/wraithMaterial.ts`: `EDGE_WIDTH` 0.12, `NOISE_SCALE` 3.5
  (tatter coarseness), `NOISE_DRIFT` 0.08, `RIM_POWER` 3.0.
- *Colour* — per-mood `wraithRim` in `render/environment/moods.ts`
  (dawn 0xffb7c8 · golden 0xffc070 · dusk 0xff8a5a). Each is asserted to
  out-luminate its own mood's fog.

Dev-server note: the sarikatt project often occupies ports 5173/5174 on this
machine — run murmuration on its own port, e.g.
`npm run dev -- --port 5180 --strictPort`.

**Tuning knobs for the world** (playtest-driven):
- *Terrain shape* — `sim/terrain.ts` `defaultTerrainConfig` (baseY −140,
  amplitude 90, scale 600, octaves 4).
- *Forest* — `sim/worldGen.ts` (trees/chunk 20–50, sizes 18–35 × r5–9);
  chunk draw distance in `render/terrain/chunkManager.ts` (keep 1800/drop 2100,
  2 builds/frame, 32 segments).
- *Flock scatter* — `sim/worldGen.ts` `FLOCK_PROBABILITY` 0.45, count 300–600,
  home +120–180 over terrain max; activation radii in `sim/flockManager.ts`
  (2000/2600, cap 3).
- *Ground/ceiling feel* — `sim/playerBird.ts` (GROUND_MARGIN 35,
  GROUND_PITCH_RATE 2.6, GROUND_LIFT 45, CEILING 350/450).
- *Haze* — `render/environment/moods.ts` per-mood fog near/far (must stay
  < 1800 chunk radius) + `terrain`/`trees` colours.

## Where things stand

- **M1 + M2 + beauty pass + flight-feel pass merged to `main`** (flight-feel
  merged as `05ea69c`).
- **Wraith pass — BUILT on `wraith-pass`, not merged** (2026-08-18, ADR 0015).
  `render/wraith.ts` (PURE: two-state charge/solidity, effort = positive speed
  delta, 23 tests) · `render/wraithMaterial.ts` (onBeforeCompile discard +
  burning edge + fresnel rim on MeshStandardMaterial, keeping three's fog) ·
  per-mood `wraithRim` · `playerBirdRenderer` writes an `aFray` vertex attribute
  and drives the uniforms. Also committed the procedural shadowy eagle itself,
  which had been sitting uncommitted on `main`.
- **Infinite procedural world — MERGED to `main`** (built 2026-08-15, merged
  2026-08-16 via PR #3, `0fd167c`). See ADRs 0012–0014. Summary:
  - `sim/noise.ts` + `sim/terrain.ts` + `sim/worldGen.ts` — pure, absolute-coord
    deterministic terrain/trees/flock-spec generation (world seed = 1 in main).
  - `sim/flock.ts` — `new Flock(cfg, spawn)`: shared live `BoidsConfig`
    (sliders affect all flocks) + per-flock `FlockSpawn`; home-relative soft
    boundary + soft flat terrain floor; `applyOffset`.
  - `sim/flockManager.ts` — ≤3 active flocks (2000u activate / 2600u drop,
    30-step rescan, nearest wins); single influence passed to all.
  - `sim/playerBird.ts` — X/Z clamps deleted; soft ground pull-up (35u margin,
    never below terrain+6), soft ceiling 350 / hard 450; optional
    `HeightSampler` injected (render-space adapter in main).
  - `render/terrain/chunkManager.ts` — streamed displaced planes + instanced
    cone conifers; seamless (shared-edge sampling); mood-tinted.
  - `render/flocksRenderer.ts` — one pooled InstancedMesh (1800) for all
    flocks; `flockRenderer.ts` deleted.
  - Moods: fog retuned dense (dawn 100/1500 · golden 120/1600 · dusk 80/1300)
    + per-mood `terrain`/`trees` colours; Grid/Box helpers removed.
  - Clouds re-center + wrap around the follow point; predator drag height is
    follow-point-relative; god orbit target jumps to the player on Esc.
  - Floating origin in `main.ts`: |follow| > 16000 → shift everything by
    REGION_SIZE multiples (~1/s check); `applyOffset` on manager/chunks/clouds.
  - HUD: birds/flocks (active) + "nearest flock" pol/NND.
- **Verified:** 83 tests green, typecheck clean, headless captures show hills +
  tree silhouettes + haze with 3 active flocks (pol 0.95 on nearest at warmup
  600). Full interactive playtest (feel of pull-up, fog tuning, FPS) is the
  remaining gate.
- **Repo:** private GitHub `sarikat/murmuration`, remote `origin`.

## Roadmap

- **Milestone 3 — Peer behaviour** (ADR 0009 + spec): influence without
  convergence. Designed, not built.
- Ambient audio · Night/Storms moods · bird visuals · scoring — see Deferred
  in ARCHITECTURE.md.

## Open questions / not yet decided

- Whether flocks should persist their evolved state across deactivation
  (currently they respawn deterministically from the spec — invisible beyond
  fog, but a purist might want continuity; see ADR 0013 consequences).
- Whether distant flocks should be teased (e.g. faint far-off murmuration
  shimmer beyond activation range) to aid discovery.
- Peer leadership mechanism (M3, ADR 0009).

## Custom tooling — just-in-time (decided 2026-07-26)

Do NOT clone a big fleet of agents/skills. Build only murmuration-specific
tools when the code that needs them exists:

- **`playtest-capture`** — DONE (headless screenshot skill; works for the new
  world — terrain/flocks visible at `?warmup=300+`).
- **`metrics-loop`** — TODO: run the headless sim across parameter sets,
  compute polarization/spread, report the best.
- **`sim-doctrine` reviewer** — TODO: enforce ADR-0001 (no Three.js/DOM in
  `src/sim/`), determinism intact, invariants green.

## Valuable context / gotchas

- **Dev env is temporary.** Everything must survive `git clone` + `npm install`.
  Node pinned in `.nvmrc`; lockfile committed.
- **Two GitHub accounts:** repo belongs to **`sarikat`** — `gh auth switch
  --user sarikat` before pushing.
- **Headless screenshots:** `--headless=new --use-gl=angle
  --use-angle=swiftshader --enable-unsafe-swiftshader` + `?warmup=N`
  (see `.claude/skills/playtest-capture`).
- **World determinism rules:** all generation reads ABSOLUTE coords (float64)
  hashed with the world seed — never store world state, never seed from
  render-space coords. `valueNoise2` must use `Math.floor` (not `|0`) or
  negative coords seam. `REGION_SIZE` must stay an exact multiple of
  `CHUNK_SIZE` (rebase alignment), and rebase shifts must be REGION_SIZE
  multiples.
- **Fog is linear on purpose** (zero visibility at `far`); keep every mood's
  `fog.far` below the 1800 chunk radius and 2000 flock radius or streaming
  becomes visible.
- **Sky dome is a 450000-scale box at the origin** — safe because rebase caps
  render coords at ~17k. If you raise REBASE_LIMIT, check the sky.
- New systems that store world-space render positions must join the
  floating-origin rebase (ADR 0014).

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
- 2026-08-01 — Merged milestone-2-flight → main (def384d), pushed. Audited the
  feature set (no bloat; dev cockpit is the one thing clashing with the vibe —
  quarantined behind the beauty pass's clean-view toggle). Brainstormed the
  **beauty pass** (environment atmosphere) with the visual companion: chose 3
  selectable moods (dawn/golden/dusk) + crossfade, billboard clouds, procedural
  sky + bloom, clean-view toggle; deferred audio, Night/Storms, fly-through
  clouds, bird visuals. Recorded ADR 0010 + design spec, wrote + reviewed the TDD
  plan.
- 2026-08-01 — Built the beauty pass via subagent-driven dev (branch
  `beauty-pass-environment`, 3 chunks + spec/quality review each). Ch1: pure
  `moods.ts` (presets + sun/colour/crossfade math, 14 tests). Ch2: `sky.ts`,
  `clouds.ts` (procedural sprite), `environment.ts` (crossfade orchestrator),
  slim `sceneEnv.ts` + bloom composer. Ch3: `main.ts` wiring (composer render,
  `environment.update`, `M` cycle, `` ` `` clean-view, flock tint), cockpit mood
  readout, `index.html`. Review fixes: pin clamp/azimuth/name-flip tests + mask
  lerpColor (Ch1); comment tuning constants (Ch2). Tuned bloom/exposure down so
  bright moods glow softly. 37 tests green, typecheck clean, sim untouched;
  verified all 3 moods headless. Awaited user vibe sign-off.
- 2026-08-02 — User: "really pretty." Fixes before merge: sun read too big/bright
  → lowered each mood's mie scattering + pulled bloom back (0.22/0.4/0.95, exposure
  0.42); steering felt sluggish → sensitivity 0.13→0.22 + turn rates (yaw 1.6→2.4,
  pitch 1.2→1.8). Merged beauty-pass-environment → main (c12bcd0), pushed.
- 2026-08-02 — Brainstormed + built the **flight-feel pass** (ADR 0011 + spec +
  reviewed plan). User chose: keep single player bird, camera rolls subtly with
  bank, free-look on held `C`, real radial-blur shader. Built via subagent-driven
  dev on `flight-feel-pass` (Ch1 pure `render/flightFeel.ts` — blur strength / look
  clamp / decay, 9 tests; Ch2 `radialBlurPass.ts` + composer, `flightCamera.ts`
  roll+free-look, `flightController.ts` hold-C look-around, `main.ts` wiring). Spec
  + quality review each: PASS (no blockers; verified no NaN flying vertical, no
  steer leak during free-look, blur 0 in God). 46 tests green, typecheck clean, sim
  untouched. **Not merged — awaiting user feel sign-off.**
- 2026-08-15 — Built the **infinite procedural world** (ADRs 0012–0014), phased
  so the game ran after every phase. P0: pure `noise.ts` (hash2/valueNoise2/fbm2,
  negative-coord seam tests) + `terrain.ts`. P1: `worldGen.ts` (trees + flock
  specs), `render/terrain/chunkManager.ts` (1800/2100 streaming, ≤2 builds/frame,
  seamless shared-edge sampling, instanced conifers), dense per-mood fog
  (1300–1600) + terrain/tree colours, Grid/Box helpers removed. P2: player freed —
  X/Z clamps deleted, soft ground pull-up (35u, floor terrain+6) + ceiling
  (350/450), god target follows player, predator height follow-relative. P3:
  `Flock(cfg, spawn)` split (shared live cfg for all flocks), home-relative
  boundary + soft flat terrain floor, `flockManager.ts` (≤3 active, 2000/2600
  hysteresis, deterministic walk-path + respawn tests), pooled `flocksRenderer`
  (1800), old single-flock path deleted, HUD → nearest-flock metrics. P4: clouds
  re-center/wrap on the follow point. P5: floating origin (16000 threshold,
  REGION_SIZE-multiple shifts, applyOffset across manager/chunks/clouds/cameras).
  P6: ADRs 0012–0014 + ARCHITECTURE/HANDOFF rewritten. 83 tests green, typecheck
  clean, headless captures verified (terrain+trees+haze, 3 active flocks).
  **Not committed/merged — awaiting user playtest of feel (pull-up, haze, FPS).**
- 2026-08-16 — User playtested the infinite world: "this looks awesome. I love
  it." Committed on `infinite-procedural-world`, PR #3, merged → main
  (`0fd167c`), pushed. (Flight-feel pass had been merged previously as
  `05ea69c`.) Updated HANDOFF to the merged state.
- 2026-08-18 — Brainstormed and designed the **wraith pass** (ADR 0015 + spec).
  Rejected authoring the bird in Blender: at the 42u chase distance through
  1300–1600u fog the camera reads a silhouette, and baked skeletal clips would
  fight the existing sim-driven flap coupling (`FLAP_DETECT` off the speed jump).
  Chose: dissolving extremities over a solid core (build-time `aFray` vertex
  attribute, `discard` + hot emissive edge — not alpha, to avoid wing/tail sort
  flicker); effort solidifies (smoke on the glide, material under exertion, with
  a single flap deliberately NOT enough to saturate or ordinary cruising would
  hide the effect); per-mood `wraithRim` following the `flockTint` precedent.
  Cut wingtip trails (compete with the dissolve; would have to join the
  floating-origin rebase per ADR 0014). Spec self-review caught that `throttle`
  is a `ControlInput` invisible to the render layer — effort is now derived from
  the positive speed delta the renderer already tracks. **Also discovered the
  procedural shadowy eagle was uncommitted on `main`** (committed version was a
  gold cone) and committed it. Baseline at design time: 83 tests green,
  typecheck clean.
- 2026-08-18 — Built the **wraith pass** (ADR 0015). Executed inline rather than
  via subagents: two implementer dispatches (haiku, then sonnet) both spawned and
  then left the roster having produced nothing — no commits, files, or reports —
  so the controller ruled to run the plan itself. Task 1 `wraith.ts` (PURE, 23
  tests: single flap must not saturate, decay half-life must exceed FLAP_BURST,
  dissolve capped so it cannot eat past the wrist). Task 2 per-mood `wraithRim`,
  asserted to out-luminate each mood's own fog. Task 3 `wraithMaterial.ts` —
  `onBeforeCompile` injection to inherit three's fog/lighting, `discard` rather
  than alpha to avoid wing/tail sort flicker, hot edge band feeding the bloom
  pass. Task 4 wiring + three capture-only query params. **Plan defect found and
  ruled on:** the plan's capture recipe could not work, because the app starts in
  God mode where the player bird is hidden — added `?fly=1`. **Verification was
  hard:** headless captures are nondeterministic (virtual time advances a
  variable number of frames), and the bird is ~15px at chase distance; confirmed
  by temporarily scaling it 10× (reverted). At solidity 0 the body core, tail
  root and both amber eyes survive while the outer wing fragments into
  rose-rimmed tatters; bloom A/B showed 0 clipped pixels in the bird window at
  both ends of the range, so the beauty pass's tuning is not re-broken. 109 tests
  green, typecheck clean, `src/sim/` untouched. **Awaiting user feel playtest.**
- 2026-09-01 — User asked for the player bird's body to respond more
  realistically to turning/directional input. Diagnosed why it didn't: yaw was
  a direct kinematic rate (turning stopped dead on input release, no momentum)
  and `roll` was purely cosmetic — an auto-bank that never fed back into the
  path, backwards from real flight where banking *is* what turns you. Built and
  recorded **ADR 0016 (coordinated-turn flight model)** on top of `wraith-pass`
  (uncommitted): roll is now a critically-damped spring (real angular
  momentum); yaw is now driven mainly by `sin(roll) * turnRateAtFullBank`
  (a coordinated turn) plus a small direct rudder authority, so a turn
  continues past stick release for as long as the bank holds; pulling pitch-up
  while banked adds extra yaw ("loading" the turn); pitch itself gained inertia
  and is attenuated by `cos(roll)`. Renderer layers on matching body language
  (tail twist into the bank, differential inner/outer wing sweep). Added 6 new
  tests exercising the causality directly (momentum, turn-persists-after-
  release, tighter-bank-turns-faster, pull-tightens-turn, bank-attenuates-
  climb, pitch-rate-inertia) — all 12 prior tests still passed unchanged, no
  regressions. 116 tests green, typecheck clean, `src/sim/` purity intact.
  **Not committed — awaiting user flight-feel playtest**, and still sitting on
  top of the also-uncommitted wraith pass above.
- 2026-09-01 — User playtest caught a real bug in the coordinated-turn math:
  banking right correctly showed right-wing-down (the render-side sign was
  always correct), but `bankTurnRate`/`pullTurnRate` had the wrong sign
  relative to it, so the aircraft actually curved *left* on a right-bank —
  wings and path disagreed. Root cause: `bankTurnRate = sin(roll) *
  turnRateAtFullBank` needed a leading minus to match the pre-existing `roll`
  sign convention (`targetRoll = -c.yaw * maxBank`); the new tests only
  asserted turn *magnitude*, never direction against input sign, so it slipped
  past 116 green tests. Fixed both `bankTurnRate` and `pullTurnRate`; added a
  regression test asserting `pos.x` direction and `roll` sign agree for both
  `yaw: 1` and `yaw: -1`. 117 tests green, typecheck clean. Still uncommitted —
  awaiting user re-playtest.
