# ADR 0021: The Shroud — the player character redesign

- **Status:** Accepted (pending feel playtest)
- **Date:** 2026-11-07
- **Partially supersedes:** [ADR 0015](0015-wraith-pass-dissolving-player-bird.md)
  (the eagle silhouette and the amber eyes as identity anchor). ADR 0015's
  core — effort solidifies, the mood's light rims the wraith, `onBeforeCompile`
  injection — stands.
- **Implements:** the approved wraith-trail spec
  (`docs/superpowers/specs/2026-08-22-murmuration-wraith-trail-design.md`),
  which was never built.

## Context

Sarika asked for a player that is "more dark and wraith-like … simpler but
also more interesting, not necessarily realistic, but something or someone a
player would like to play as."

Three findings shaped the answer:
1. The wraith-trail spec had already recorded that mesh erosion read as
   **decay** (a bird rotting), not a wraith, and approved glowing smoke motes
   leaving the wing as the fix.
2. **The amber eyes — ADR 0015's identity anchor — are never visible in play.**
   The chase camera sits behind and above; the face points away. Identity has
   to read *from behind*.
3. At the chase camera, flat wing surfaces are seen at ~20° grazing, so a soft
   fresnel rim lit entire wings; the first build of this character glowed
   orange-red all over and looked like embers.

## Decision

Replace the realistic eagle with a stylised character, **the Shroud**: a
hooded wraith-bird. All procedural, render-only (`src/sim/` untouched).

- **Hood/body:** one slim lathed teardrop, blunt cowl forward, tapering back;
  a long **hood peak** sweeps up and back off the crown — the silhouette read
  from behind.
- **Wings:** each a fan of **4 cloak-blades** (scythe-tipped, scalloped
  trailing edge) on one shoulder pivot. Each blade lags the one before it
  (`BLADE_LAG` 55 ms) so a wingbeat rolls through the fan like cloth; gliding,
  a slow ripple travels outward. Blades are strip meshes authored x ∈ [0,1]
  so `aFray` interpolates correctly; the inner `BLADE_SOLID` 45% never frays.
- **Soul-flame:** an additive glow between the shoulders in a constant cold
  teal (`SOUL` 0xc8fff0) — the new identity anchor, drawn through the hood
  (`depthTest: false`) because from behind the body is in front of it. It
  flares on the flap and with solidity.
- **Face:** a black void in the cowl with two slit eyes in the soul colour —
  for God mode / free-look only.
- **Streamers:** three world-space cloth ribbons (`render/streamers.ts`, PURE)
  that carry the bird's right vector per sample, so they twist with the bank.
- **Smoke motes:** the wraith-trail spec's world-space ring buffer
  (`render/wraithTrail.ts`, PURE), born along the fraying outer blades, in the
  mood's rim colour; heavy when gliding (110/s), a trickle when solid (12/s).
- **Darker light response:** `RIM_POWER` 1.7 → 3.5, `RIM_MAX` 1.0 → 0.65,
  erosion edge 0.22 → 0.08 wide at 55% strength. Dark shape the light catches,
  not a glowing one.

Streamers and motes store world-space render positions, so both join the
floating-origin rebase (`PlayerBirdRenderer.applyOffset`, ADR 0014).

Capture-only affordances added: `?chase=N` (camera distance), `?hud=0`,
`?flywarm=N` (pre-fly N steps so streamers have shape); `?fly=1` now snaps the
chase camera instead of easing in from God mode.

## Consequences

- Each mood now yields a visibly different Shroud (rose / amber / ember /
  moonlit blue edges and sparks) around a constant soul colour.
- Verified by headless capture at 13–18u and at the real 42u framing, all four
  moods, solidity 0 and 1. **Not verified:** motion (the blade ripple and flap
  roll), the face from the front, and feel — needs an interactive playtest.
- Tuning: silhouette/blades/streamers/soul in `render/playerBirdRenderer.ts`
  (top-of-file constants); mote curves in `render/wraithTrail.ts`; rim/edge in
  `render/wraithMaterial.ts` + `render/wraith.ts`.

## Amendment (2026-11-16, after Sarika's first look)

- Three streamers read as "a flag / triple-pronged feather coming out of its
  back" → **one** centred tail feather (half-width 0.26). The `Streamer`
  module and ribbon code are unchanged — `STREAMER_ANCHORS` has one entry.
