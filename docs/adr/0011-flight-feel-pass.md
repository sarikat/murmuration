# ADR 0011: Flight-feel pass (cinematic embodied flight)

- **Status:** Accepted
- **Date:** 2026-08-02

## Context

Milestone 2 delivered functional embodied flight; the beauty pass made the world
gorgeous. Playtesting showed the *flight itself* is the core verb and isn't fully
dialed in — the user repeatedly wanted it to feel more alive and cinematic. This
pass polishes the feel of flying (not new mechanics, not scoring).

Four features were chosen (with the design decisions settled in brainstorm):

- **Subtle banking + camera roll.** The bird already auto-banks; the *camera*
  should roll a fraction of the bank so turns feel like flight (kept subtle to
  avoid nausea).
- **Look-around (free-look).** Hold a key (`C`) to pan the view around the bird
  **without changing flight direction**; release eases back behind the bird.
- **Peripheral speed blur.** A radial blur that grows toward the screen edges and
  scales with speed — wind-rush at pace, nothing when gliding.
- **Chase-cam refinement.** Keep the single player bird (no possession); tune the
  "slightly behind and above" framing so the camera never sits inside the bird.

Decisions: keep the existing dedicated player bird (not flock-possession);
camera rolls subtly with bank; free-look on a held key (`C`, not Alt — avoids
OS/browser collisions); the blur is a real radial-blur shader pass (not a cheap
vignette).

## Decision

Ship a **render/input feel pass**, no sim mechanics changes beyond bank tuning:

- The pure feel math lives in a new **pure, unit-tested** `src/render/flightFeel.ts`
  (no Three.js — like `environment/moods.ts`): speed→blur-strength normalization,
  symmetric clamps for the look offset, and per-step decay for the snap-back.
- `flightCamera.ts` gains a subtle **up-vector roll** from the bird's bank and a
  **free-look orbit offset** (yaw/pitch around the bird).
- `flightController.ts` gains a **look-around state** (`C` held): mouse drives a
  clamped look offset and **steering is suppressed** while looking; the offset
  decays back to zero on release.
- A new `src/render/radialBlurPass.ts` (a Three.js `ShaderPass`) is added to the
  bloom composer; its strength is set each frame from the player's speed (0 in
  God mode).
- The pure simulation (ADR 0001) is otherwise untouched; determinism holds.

## Consequences

- Flight reads as cinematic (banking horizon, free-look, speed rush) while staying
  third-person and legible.
- New key `C` (hold to look around). HUD hint updated.
- The composer now runs bloom + radial blur over 1200 birds — watch FPS; the blur
  is a cheap 6-tap and off at low speed.
- Pure feel math is unit-tested; the cinematic feel itself is a human playtest
  gate (per-feature).
- **Deferred:** flock-bird possession, first-person camera, motion blur on the
  flock's own motion (this blur is screen-space radial only), obstacles/wind.
