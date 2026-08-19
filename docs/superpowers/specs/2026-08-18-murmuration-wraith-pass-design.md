# Wraith Pass — The Dissolving Player Bird · Design

- **Date:** 2026-08-18
- **ADR:** `docs/adr/0015-wraith-pass-dissolving-player-bird.md`
- **Scope:** render-only. `src/sim/` is untouched.

## The fantasy

You are not a hawk. You are the thing the flock is right to be afraid of.

Drifting on a long glide through the forest at golden hour, you are barely
there — a raptor-shaped absence whose wingtips have no edge, trailing off into
smoke, with two amber eyes that are always exactly where they should be. Then
you beat your wings and commit, and for a few seconds you are a real animal
with real feathers. Then you let go, and you come apart again.

## Prerequisite

This pass builds on the procedurally-built shadowy eagle in
`src/render/playerBirdRenderer.ts` — lathed fusiform body, two-segment
articulated wings with slotted primaries, notched fan tail, emissive amber
eyes, and flap choreography driven off the sim's flap impulse.

**As of 2026-08-18 that eagle is uncommitted working-tree state on `main`; the
committed version is still a gold `ConeGeometry`.** The fray-weight table below
maps onto those wing shapes in those local coordinates. Commit the eagle before
starting this pass.

## Decisions (from brainstorm)

1. **Dissolving** (not "committed shadow eagle", not "barely a bird"). Solid
   core, extremities with no fixed boundary.
2. **Effort solidifies** (not static, not speed-driven). Smoke on the glide,
   material under exertion.
3. **Rim made of the world's light** (not a fixed signature colour). Per-mood,
   crossfading. Amber eyes constant.
4. **`onBeforeCompile` injection** (not a from-scratch `ShaderMaterial`, not a
   geometry-only approach). Inherits three's fog, lighting, tone mapping.
5. **Wingtip trails cut** from this pass.

## Architecture (pure sim untouched — ADR 0001)

### `src/render/wraith.ts` — NEW, pure, no Three.js

Mirrors `flightFeel.ts`: runs in Vitest's node env, fully unit-tested.

Maps flight state → `{ solidity, rimIntensity, dissolve }`:

- `solidity` 0..1 — 0 is maximally ghost, 1 fully material.
- **Effort is the positive rate of change of speed.** Drag continuously pulls
  speed down toward `minSpeed`, so any sustained rise *is* exertion: a flap is a
  large instantaneous jump, held throttle a sustained modest positive delta. One
  signal (`bird.speed - prevSpeed`) captures both, and the renderer already
  tracks `prevSpeed`. `throttle` itself is a `ControlInput` on `step()` and is
  not visible to the render layer — deriving effort from speed avoids widening
  the sim→render boundary to reach it.
- Effort drives a **fast attack**: visible materialization within ~0.15s.
- Otherwise **slow exponential decay**, half-life ~1.5–2s, settling at a ghost
  floor.
- `dissolve` is derived from `(1 - solidity)`, scaled by a maximum that enforces
  the legibility floor — it can never eat past the inner wing.
- `rimIntensity` runs **opposite** to solidity: strongest when ghostly.

Constants are named tuning constants in the style of `flightFeel.ts` and are
expected to move during playtest.

**Two constraints that are not free parameters:**

- Decay must stay slower than `FLAP_BURST` (0.9s), or solidity flickers *inside*
  a single wingbeat animation and reads as a bug.
- A single flap must not saturate solidity. Cruising involves regular flapping;
  if one flap locked the bird solid, the pass would effectively never be seen.
  One flap = a partial surge that ebbs. Full solidity = sustained effort.

### `src/render/wraithMaterial.ts` — NEW, Three.js

Factory + per-frame uniform updates for the injected `MeshStandardMaterial`.

**Fray weight (`aFray`, 0..1)** — a `BufferAttribute` written at geometry build
time, derived from local coordinates:

| Part | `aFray` |
|---|---|
| Body, head, beak | 0 — never dissolves |
| Inner wing | 0 at shoulder root (x=0) → ~0.35 at wrist (x=1.5) |
| Outer wing | 0.35 at wrist → 1.0 at swept tip (x=1.8) |
| Slotted primaries | boosted toward 1.0 — the fingertips fray hardest |
| Tail fan | 0 at root (z=0) → 1.0 at feather notches (z=−1.38) |
| Eyes | not touched — separate `MeshBasicMaterial`, always solid |

**Fragment behaviour:**

- Self-contained GLSL hash noise sampled in **object space**, so the pattern is
  locked to the bird and does not swim as it flies. Deliberately *not* shared
  with `sim/noise.ts` — this is render-only and wall-clock driven, entirely
  clear of ADR 0001.
- Slow time uniform animates the edge so it crawls.
- Threshold compares noise against `aFray * dissolve`; fragments past it
  `discard`.
- The narrow band *before* the threshold is driven hot with the mood rim
  colour — a burning edge where the bird comes apart. This hides `discard`
  aliasing and feeds the existing bloom composer.
- Fresnel rim over the whole surface, scaled by `rimIntensity`.

**Uniforms:** `uDissolve`, `uSolidity`, `uRimColor`, `uRimIntensity`, `uTime`.

### `src/render/environment/moods.ts` — MODIFIED

Add `wraithRim: number` to the `Mood` interface, to all three presets, and to
`lerpMood` — following `flockTint` exactly. `Environment.mood` already returns
the live crossfaded mood, so the rim crossfades with no new machinery.

Starting values sit above each mood's fog so the edge separates rather than
sinks into it: **dawn** rose against `0xb9a7c9`; **golden** warm gold,
continuous with the key light; **dusk** hot ember against `0x6a4a72` — the
strongest contrast of the three.

### `src/render/playerBirdRenderer.ts` — MODIFIED

- Write `aFray` into the body/wing/tail geometries at build time.
- Swap `bodyMat`/`wingMat` for the wraith materials. The beak takes the wraith
  material too, so it catches the rim, but with `aFray` 0 — it never frays.
  `eyeMat` is untouched.
- Feed `wraith.ts` from the speed delta the renderer already computes for
  `FLAP_DETECT` — no change to the sim→render boundary.
- `update(bird)` → `update(bird, rimHex)`. The only signature change in the pass.

### `src/main.ts` — MODIFIED

Pass `environment.mood.wraithRim` into `playerBirdRenderer.update`.

## Testing

- **`src/render/wraith.test.ts`** (new): attack/decay monotonicity; a single
  flap does not saturate; sustained flapping reaches full; decay settles at the
  ghost floor; decay is slower than `FLAP_BURST`; clamp bounds respected;
  `dt = 0` stability; no NaN.
- **`src/render/environment/moods.test.ts`** (extended): `wraithRim` present in
  all presets and correctly interpolated by `lerpMood`.
- **Full suite + typecheck.** Baseline verified 2026-08-18: 83 tests green,
  typecheck clean.
- **God-mode regression must be pixel-clean.** The player bird is hidden in God
  mode, so any diff means something leaked.
- **`playtest-capture` across all three moods**, ghosted and materialized.
- **Human playtest gate** on feel — the attack/decay curve and whether the
  ghost/material transition reads.

## Risks

- **Bloom budget.** The beauty pass was tuned down (bloom 0.22/0.4/0.95,
  exposure 0.42) precisely because bright moods blew out. A hot emissive edge at
  dead centre of frame may re-break that. Golden hour shows it first. Most
  likely item to need a tuning pass.
- **Dusk legibility.** Dark bird, dark fog, dim key light. Mitigated by the
  emissive (not lit) edge band and a floor on rim intensity — but verify.
- **`onBeforeCompile` brittleness.** Couples the pass to three's shader-chunk
  names. Contained by the pinned `three@0.169.0` and committed lockfile; a
  three upgrade must re-verify the injection.
- **Headless capture cannot reach the materialized state** from `?warmup=N`
  alone. Add a small debug parameter to force solidity so the whole range stays
  reviewable without a human in the loop.
- **Discard and flat shading.** The eagle uses `flatShading: true`; verify the
  dissolve edge reads well against faceted normals rather than fighting them.

## Deferred

Wingtip smoke trails (compete with the dissolve for the same visual space; a
trail is a buffer of stale world positions and would have to join the
floating-origin rebase per ADR 0014 — its own pass, its own ADR); solidity
reacting to flock proximity (needs flock queries in the render layer; belongs
with M3); any treatment of the flock birds themselves; first-person camera;
flock-bird possession.
