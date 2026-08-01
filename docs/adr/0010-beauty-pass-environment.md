# ADR 0010: The beauty pass — environmental atmosphere (render-only)

- **Status:** Accepted
- **Date:** 2026-08-01

## Context

Milestones 1–2 delivered the God-mode murmuration and embodied flight. The
project's direction is a **therapeutic, environmental** flying experience — the
world should be somewhere you *want to be*, not a dark box. M2 added a functional
orientation environment (gradient sky sphere, ground grid, brighter bounds), but
it is utilitarian, not beautiful.

The user wants to curate **vibe and atmosphere** next, deliberately *before*
adding more features (avoiding bloat). Brainstorm (2026-08-01) settled the scope.

## Decision

Do a **render-only beauty pass** focused purely on the environment:

- **Three selectable moods** — Dawn, Golden hour, Dusk — cycled with `M` and a
  smooth crossfade. Each mood coordinates sky, sun, fog, lights, and a per-mood
  flock/player tint (so birds stay legible against bright skies).
- **Drifting billboard clouds** (CC0 sprites, parallax) for depth/backdrop —
  *not* fly-through.
- **Procedural sky** (three.js `Sky`) as the base, plus **bloom** and gentle
  colour grading and per-mood fog.
- **Clean-view toggle `~`** to hide the dev cockpit/HUD so the default view is
  immersive (the tuning sliders clash with the vibe otherwise).

**Assets:** procedural/code for sky/sun/bloom/fog/grading/cloud-drift; a few
**CC0** cloud PNGs vendored into the repo. Everything CC0 or procedural — never
copy a specific artist's skybox.

**Architecture:** a new pure-data-driven `src/render/environment/` module
(`moods.ts` pure + unit-tested; `sky.ts`, `clouds.ts`, `environment.ts` for the
Three.js layer), with `sceneEnv.ts` slimmed to renderer/camera/scene + a bloom
composer. The **pure sim ([ADR 0001](0001-pure-deterministic-sim-core.md)) is
untouched** — the environment reads nothing from it, so the 23 sim tests and God
mode stay green. Mood presets and interpolation/sun/crossfade math are pure and
unit-tested; the Three.js visuals are verified via `playtest-capture` + eye.

## Consequences

- The world becomes a curated atmosphere; M2's utility environment
  (grid/gradient sphere) is absorbed/replaced by the mood system.
- New render module with a clear pure/impure split; `sceneEnv.ts` responsibility
  shrinks. Render loop gains `environment.update(dt)` and a bloom composer.
- New keys: `M` (cycle mood), `~` (clean view). HUD gains a mood readout.
- **Deferred to their own later milestones** (explicitly saved): ambient audio;
  **Night/starfield + Storms** (dramatic weather moods); fly-through volumetric
  clouds; bird-visual upgrades (species/animation).
- Perf risk (bloom + clouds over 1200 birds) and bird legibility against bright
  skies are called out in the design and handled by modest budgets + per-mood
  tint.
