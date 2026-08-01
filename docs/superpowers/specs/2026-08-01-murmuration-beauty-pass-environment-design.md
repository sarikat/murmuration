# Milestone — The Beauty Pass: Environmental Atmosphere · Design

- **Status:** Design (approved 2026-08-01; not yet planned/built)
- **Date:** 2026-08-01
- **ADR:** [0010](../../adr/0010-beauty-pass-environment.md)

> Approved design for the environment beauty pass. The TDD implementation plan
> follows this doc. Render-only milestone — the pure sim (ADR 0001) is untouched.

## The fantasy

Make the world a place you *want to be in*. A calm, therapeutic sky you fly
through with the murmuration — soft light, drifting clouds, magic-hour colour.
This pass is about **curating vibe and atmosphere**, nothing else.

## Scope

**In (environment/render only):**
- **Three selectable moods:** Dawn, Golden hour, Dusk. Key **`M`** cycles them
  with a smooth ~2s crossfade (no hard cut). Each mood is a coordinated set:
  sky gradient, sun position + colour, fog colour + near/far, ambient/key light
  colour + intensity, and a subtle flock/player **tint** so birds stay legible
  against bright skies.
- **Drifting billboard clouds:** soft CC0 cloud sprites, slow parallax, a few
  depth layers. Backdrop + depth, not fly-through.
- **Procedural sky base:** three.js `Sky` (atmospheric scattering) + a soft
  **bloom/glow** on the sun and gentle colour grading + per-mood fog.
- **Clean-view toggle `~`:** hides the dev cockpit + HUD so the default view is
  immersive; toggling restores the tuning sliders.

**Out (own later milestones):**
- Bird visuals (varied species, animated wings, nicer meshes).
- **Audio** (wind + ambient pad) — deferred to its own focused milestone.
- **Night / starfield** and **Storms** — saved as a future weather/mood
  milestone (they pair naturally; night needs stars, storms need dramatic
  lighting/rain).
- **Fly-through (volumetric) clouds** — a later upgrade from billboards.

## Assets & sourcing

- **Procedural/code (no files, deterministic-friendly, free):** sky, sun, bloom,
  fog, colour grading, cloud drift.
- **Vendored CC0:** a handful of soft-cloud PNGs (Poly Haven / ambientCG, CC0 —
  commercial-safe, no attribution) committed into the repo so a fresh
  `git clone` + `npm install` just works (project rule: dev env is temporary).
- **Optional A/B:** wire one CC0 HDRI as an alternate sky to compare
  procedural-gradient vs photoreal; default stays procedural.
- **Rule:** everything CC0 or procedural; never replicate a specific artist's
  signature skybox.

## Architecture (respects ADR 0001 — pure sim untouched)

The environment reads nothing from the sim, so all 23 sim tests and God mode stay
unaffected. `sceneEnv.ts` is already growing; split the environment into a small
focused module:

```
src/render/environment/
  moods.ts        PURE data + helpers: dawn/golden/dusk presets; sun-position,
                  colour-interpolation, and crossfade math (UNIT-TESTED, no Three.js)
  sky.ts          three.js Sky + sun, driven by a Mood
  clouds.ts       drifting billboard cloud field (sprites, parallax, dt drift)
  environment.ts  orchestrates sky + clouds + fog + lights; setMood(m) with a
                  timed crossfade; update(dt) drifts clouds & advances a crossfade
src/render/sceneEnv.ts   slims to renderer/camera/scene + a bloom composer;
                         delegates the world to environment.ts
```

- **`Mood`** is a plain data type: `{ name, skyParams, sun, fog, ambient, key,
  flockTint }`. `MOODS = [dawn, golden, dusk]`. A pure `lerpMood(a, b, t)` and a
  pure `sunFromMood(mood)` (elevation/azimuth → position + colour) power the
  crossfade and are unit-tested.
- **Input/UI:** `M` cycles moods (in `main.ts`); `~` toggles clean view (hides
  the cockpit DOM). Cockpit/HUD gains a small **mood** readout. Cockpit's clash
  with the vibe is resolved by the toggle — the sliders remain for tuning.
- **Render loop:** add `environment.update(dt)` (cloud drift + crossfade advance)
  and render through a bloom **EffectComposer** instead of the bare renderer.

## Data flow (per frame, unchanged sim path)

Sim path is exactly as today (God/Fly → `flock.step`). New, render-only:
`environment.update(dt)` drifts clouds and advances any active mood crossfade →
sky/fog/lights/tints reflect the current (possibly interpolating) mood → the
scene renders through the bloom composer. Mood + clean-view are pure view state;
they never touch `flock` or `playerBird`.

## Testing & verification

- **Unit-tested (pure, no Three.js):** the `moods` presets shape, `lerpMood`
  (endpoints + midpoint monotonic), `sunFromMood`, and the crossfade clock
  (0→1 over duration, clamped). Keeps the TDD rhythm where it's meaningful.
- **Not unit-tested (Three.js visuals):** sky, clouds, bloom — verified via
  `playtest-capture` (a warmup screenshot per mood) and human eye. Flight feel
  stays a manual gate.
- **Regression:** sim untouched → 23 sim tests + typecheck stay green; God mode
  visual unchanged apart from the intended new atmosphere.

## Risks

- **Performance:** bloom + billboard clouds on top of 1200 birds — watch FPS;
  keep cloud count and bloom cost modest, degrade gracefully.
- **Legibility:** birds washing out against bright dawn/golden skies — mitigated
  by the per-mood `flockTint` (and possibly a rim/contrast tweak).
- **Asset weight:** keep vendored cloud PNGs small; they must survive a clone.

## Success criteria

- Three moods, each genuinely beautiful and calming; `M` crossfades smoothly.
- Clouds drift and give real depth; the sky reads as atmosphere, not a box.
- `~` gives a clean, immersive default view; tuning UI is one keypress away.
- Sim regression clean (23 tests, typecheck); God + Fly still work.
- It *feels* like a space you want to linger in (human gate).
