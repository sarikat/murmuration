# Flight-Feel Pass — Cinematic Embodied Flight · Design

- **Status:** Design (approved 2026-08-02)
- **Date:** 2026-08-02
- **ADR:** [0011](../../adr/0011-flight-feel-pass.md)

## The fantasy

Flying should *feel* like flying — you bank into turns and the world tilts a
little, you can glance around without veering off, and at speed the edges rush
past. Third-person, legible, cinematic. No new mechanics; this is feel.

## Features (all four = "the whole package")

1. **Subtle banking + camera roll.** The bird auto-banks already; the camera
   rolls a *fraction* of that bank so the horizon tilts into turns. Subtle
   (≈0.4× the bird's roll) to stay comfortable.
2. **Look-around (free-look).** Hold `C`: mouse pans the view around the bird
   **without changing flight direction**; steering is suppressed while held; on
   release the view eases back behind the bird.
3. **Peripheral speed blur.** A radial blur that is zero at screen centre and
   grows toward the edges, its strength scaling with speed (0 at cruise → full
   near max). Off in God mode.
4. **Chase-cam refinement.** Keep the single player bird; tune the behind+above
   offset so the camera frames the bird and never clips inside it.

## Decisions (from brainstorm)

- Keep the existing dedicated player bird (no flock possession).
- Camera rolls subtly with bank (not level).
- Free-look on a held key `C` (not Alt — avoids OS/browser collisions).
- Real radial-blur shader pass (not a cheap vignette).

## Architecture (pure sim untouched — ADR 0001)

- **`src/render/flightFeel.ts` (NEW, PURE, unit-tested — no Three.js):** the feel
  math. `speedToBlurStrength(speed, cruise, max)`, `clampSymmetric(v, limit)`
  (look offset), `decay(value, factor)` (per-step snap-back). Mirrors the
  pure-`moods.ts` precedent so it runs in Vitest's node env.
- **`src/render/radialBlurPass.ts` (NEW, Three.js `ShaderPass`):** a 6-tap radial
  blur with a `strength` uniform; added to the composer after bloom.
- **`src/camera/flightCamera.ts` (MOD):** up-vector roll from `bird.roll`; a
  free-look orbit offset (`update(bird, dt, lookYaw, lookPitch)`).
- **`src/input/flightController.ts` (MOD):** look-around state on `C`; mouse feeds
  a clamped look offset (via `clampSymmetric`) instead of steering while held;
  offset decays to 0 (via `decay`) when released; exposes `look`.
- **`src/render/sceneEnv.ts` (MOD):** add the blur pass; expose `setBlur(v)`.
- **`src/main.ts` (MOD):** pass the look offset to the camera; set blur strength
  from `playerBird.speed` each frame (0 in God mode); `index.html` hint += `C look`.

The bird's own bank stays in the pure `playerBird.ts` (already tested); an
optional `maxBank` tweak is a tuning knob, not a core task.

## Testing

- **Unit-tested (pure):** `flightFeel.ts` — blur normalization endpoints/midpoint,
  symmetric clamp, decay toward zero. Determinism of the sim is unaffected.
- **Playtest-gated (visual/feel):** camera roll, free-look, radial blur, framing —
  the parent spins up the game and captures; final feel is the human gate.

## Risks

- Perf: composer now runs bloom + blur over 1200 birds — keep the blur a cheap
  6-tap, strength 0 (skip cost is fine) at low speed. Watch FPS.
- Nausea: camera roll and blur kept subtle; both are single constants to tune.
- Free-look/steering handoff: while `C` is held, steering must be fully
  suppressed (no residual yaw/pitch) and resume cleanly on release.

## Deferred

Flock-bird possession; first-person camera; blur on the flock's own motion
(this is screen-space radial only); obstacles/wind; scoring.
