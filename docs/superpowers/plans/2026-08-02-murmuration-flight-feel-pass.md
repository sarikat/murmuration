# Flight-Feel Pass Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make flying cinematic — subtle camera roll into banks, a hold-to-look-around control that doesn't change heading, a speed-scaled peripheral radial blur, and a refined behind+above chase framing.

**Architecture:** Pure feel-math in a new unit-tested `src/render/flightFeel.ts` (no Three.js). The rest is render/input: a radial-blur `ShaderPass`, camera roll + free-look orbit in `flightCamera.ts`, a look-around state in `flightController.ts`, and wiring in `sceneEnv.ts`/`main.ts`. The pure sim (ADR 0001) is untouched; determinism holds and all 37 existing tests stay green.

**Tech Stack:** TypeScript, Three.js 0.169 (`ShaderPass`, `EffectComposer`), Vite, Vitest.

---

## Context for the implementer

- Repo: `/Users/sarika/Code/personal/murmuration`. Run all commands from there.
- **Branch off `main` into `flight-feel-pass` before starting.** `main` is at the beauty-pass merge; `npm test` = 37 passing, `npm run typecheck` clean.
- Tests: `npm test` / `npx vitest run <path>`. Typecheck: `npm run typecheck`. Dev: `npm run dev`.
- **Doctrine (ADR 0001):** nothing added to `src/sim/`. `src/render/flightFeel.ts` must import no `three` (runs in Vitest's node env, like `src/render/environment/moods.ts`).
- Spec: `docs/superpowers/specs/2026-08-02-murmuration-flight-feel-pass-design.md`. ADR 0011.
- Every commit ends with a blank line then exactly: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Do NOT push (controller merges).
- **Regression rule:** 37 tests stay green; God mode and existing Fly steering keep working.

### Verified current code (do not re-derive)
- `src/camera/flightCamera.ts`: `update(bird, dt)` sets a behind(`back=42`)+above(`up=14`) desired position from `bird.vel`, `lerp`s toward it, `lookAt(bird.pos + fwd*20)`. Uses default up (no roll).
- `src/input/flightController.ts`: `sensitivity=0.22`; `onMouseMove` sets `yawInput`/`pitchInput` (clamped) when `isLocked`; `onKeyDown` ignores `e.repeat`, tracks keys, `Space`→flap, `KeyP`→role; `sample()` returns `{yaw,pitch,throttle,flap}` and decays `yawInput/pitchInput *= 0.5`.
- `src/render/sceneEnv.ts`: builds `composer = new EffectComposer(renderer)` + `RenderPass` + `UnrealBloomPass`; returns `{ scene, camera, renderer, composer, environment, resize }`; `resize` calls `composer.setSize`.
- `src/main.ts`: fly branch (lines ~95-106) does `const c = flightController.sample(); playerBird.step(DT,c); ...; flightCamera.update(playerBird, DT);`. After the loop: `env.environment.update(DT); flockR.setTint(...); env.composer.render();` (lines ~122-124). Already imports `PlayerBird, defaultPlayerConfig` from `./sim/playerBird`.
- `src/sim/playerBird.ts`: `PlayerBird` has a public `roll` field (radians, auto-bank), `speed`, `vel`, `pos`. `defaultPlayerConfig` has `cruiseSpeed: 40`, `maxSpeed: 150`.
- `index.html`: hint `<p>` has three `<br />`-separated lines (god / fly / `M mood · ~ clean view`).

## File structure

Create:
- `src/render/flightFeel.ts` — PURE feel math (no three).
- `src/render/flightFeel.test.ts` — unit tests.
- `src/render/radialBlurPass.ts` — Three.js radial-blur `ShaderPass`.

Modify:
- `src/camera/flightCamera.ts` — camera roll + free-look orbit.
- `src/input/flightController.ts` — look-around state on `C`.
- `src/render/sceneEnv.ts` — add blur pass + `setBlur`.
- `src/main.ts` — pass look offset to camera; drive blur from speed.
- `index.html` — hint += `C look around`.
- `docs/ARCHITECTURE.md`, `docs/HANDOFF.md` — mark implemented at the end.

---

## Chunk 1: Pure feel math

### Task 1: `flightFeel.ts` — blur normalization, clamp, decay

**Files:** Create `src/render/flightFeel.ts`, `src/render/flightFeel.test.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/render/flightFeel.test.ts
import { describe, it, expect } from 'vitest';
import { speedToBlurStrength, clampSymmetric, decay } from './flightFeel';

describe('speedToBlurStrength', () => {
  it('is 0 at or below cruise speed', () => {
    expect(speedToBlurStrength(40, 40, 150)).toBe(0);
    expect(speedToBlurStrength(10, 40, 150)).toBe(0);
  });
  it('is 1 at or above max speed', () => {
    expect(speedToBlurStrength(150, 40, 150)).toBe(1);
    expect(speedToBlurStrength(999, 40, 150)).toBe(1);
  });
  it('is ~0.5 halfway between cruise and max', () => {
    expect(speedToBlurStrength(95, 40, 150)).toBeCloseTo(0.5, 6);
  });
  it('never divides by zero for a degenerate range', () => {
    expect(speedToBlurStrength(100, 50, 50)).toBe(1); // at/above -> 1
    expect(speedToBlurStrength(10, 50, 50)).toBe(0);  // below -> 0
  });
});

describe('clampSymmetric', () => {
  it('passes values within [-limit, limit] through', () => {
    expect(clampSymmetric(0.3, 1)).toBe(0.3);
  });
  it('clamps both signs', () => {
    expect(clampSymmetric(2, 1)).toBe(1);
    expect(clampSymmetric(-2, 1)).toBe(-1);
  });
});

describe('decay', () => {
  it('scales toward zero by the factor', () => {
    expect(decay(1, 0.9)).toBeCloseTo(0.9, 6);
  });
  it('trends to ~0 under repeated application', () => {
    let v = 1;
    for (let i = 0; i < 100; i++) v = decay(v, 0.9);
    expect(Math.abs(v)).toBeLessThan(1e-3);
  });
  it('snaps small values to exactly 0 (avoids denormal drift)', () => {
    expect(decay(1e-7, 0.9)).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/render/flightFeel.test.ts` — Expected: FAIL (module missing).

- [ ] **Step 3: Implement `flightFeel.ts`**

```ts
// src/render/flightFeel.ts
// PURE flight-feel helpers — NO three.js import (runs in Vitest's node env).
// Shared by the flight input (look offset) and render (blur strength) layers.

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/**
 * Normalize the player's speed into a 0..1 peripheral-blur strength: 0 at/below
 * cruise, 1 at/above max, linear between. Degenerate range (max<=cruise) yields a
 * clean step at the threshold (no divide-by-zero).
 */
export function speedToBlurStrength(speed: number, cruise: number, max: number): number {
  if (max <= cruise) return speed >= max ? 1 : 0;
  return clamp01((speed - cruise) / (max - cruise));
}

/** Clamp `v` into [-limit, limit] (for the free-look yaw/pitch offset). */
export function clampSymmetric(v: number, limit: number): number {
  return v > limit ? limit : v < -limit ? -limit : v;
}

/**
 * Multiply a value toward zero by `factor` (0..1), per fixed step — the free-look
 * snap-back. Values below a small epsilon snap to exactly 0 so the camera settles.
 */
export function decay(value: number, factor: number): number {
  const v = value * factor;
  return Math.abs(v) < 1e-6 ? 0 : v;
}
```

- [ ] **Step 4: Run to verify it passes** — `npx vitest run src/render/flightFeel.test.ts` (all pass), then `npm test` (37 prior + these) and `npm run typecheck` (clean).
- [ ] **Step 5: Commit**

```bash
git add src/render/flightFeel.ts src/render/flightFeel.test.ts
git commit -m "feat(render): pure flight-feel math (blur strength, look clamp, decay)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

> **Self-review checkpoint (Chunk 1):** the feel math is pure and unit-tested; imports no three.

---

## Chunk 2: Render + input (camera roll, free-look, radial blur, wiring)

> Visual — verify with `npm run typecheck` + the parent's playtest. No new unit tests (Three.js/DOM). Keep the sim untouched.

### Task 2: `radialBlurPass.ts` + composer wiring

**Files:** Create `src/render/radialBlurPass.ts`; modify `src/render/sceneEnv.ts`.

- [ ] **Step 1: Implement the radial blur pass**

```ts
// src/render/radialBlurPass.ts
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Peripheral radial blur: samples toward screen centre, with offset growing from
 * 0 at the centre to a maximum at the edges, scaled by `strength` (0..1). A cheap
 * 6-tap — at strength 0 it samples the same texel 6× (a no-op image). Drive
 * `strength` from the player's speed each frame.
 */
export function createRadialBlurPass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      strength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float strength;
      varying vec2 vUv;
      void main() {
        vec2 dir = vUv - vec2(0.5);       // vector from centre
        float amt = strength * length(dir) * 0.35; // 0 at centre, grows to edges
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 6; i++) {
          float t = float(i) / 5.0;        // 0..1
          sum += texture2D(tDiffuse, vUv - dir * amt * t);
        }
        gl_FragColor = sum / 6.0;
      }
    `,
  });
}
```

- [ ] **Step 2: Wire it into `sceneEnv.ts`** — add the import, add the pass after bloom, and expose `setBlur`.
  - Add import near the others:
    ```ts
    import { createRadialBlurPass } from './radialBlurPass';
    ```
  - After `composer.addPass(bloom);`, add:
    ```ts
    const radialBlur = createRadialBlurPass();
    composer.addPass(radialBlur);
    ```
  - Add `setBlur` to the `SceneEnv` interface and the returned object:
    ```ts
    // in the interface:
    setBlur(strength: number): void;
    // in the returned object (near resize):
    setBlur(strength) { radialBlur.uniforms.strength.value = strength; },
    ```
  (Type note: `ShaderPass.uniforms` is typed `Record<string, IUniform>` in three 0.169, so `radialBlur.uniforms.strength.value = strength` typechecks. If TS complains, cast: `(radialBlur.uniforms.strength as { value: number }).value = strength`.)

- [ ] **Step 3: Typecheck** — `npm run typecheck` — clean. (`main.ts` doesn't call `setBlur` yet; that's Task 5. The composer already runs — the blur is a no-op at strength 0, so nothing looks different yet.)
- [ ] **Step 4: Commit**

```bash
git add src/render/radialBlurPass.ts src/render/sceneEnv.ts
git commit -m "feat(render): speed-scaled peripheral radial blur pass

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 3: Camera roll + free-look orbit in `flightCamera.ts`

**Files:** Modify `src/camera/flightCamera.ts`.

- [ ] **Step 1: Rewrite `flightCamera.ts`** — add subtle up-vector roll from `bird.roll`, and a free-look orbit offset. New signature `update(bird, dt, lookYaw = 0, lookPitch = 0)`.

```ts
import * as THREE from 'three';
import type { PlayerBird } from '../sim/playerBird';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

export class FlightCamera {
  private readonly desired = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly qYaw = new THREE.Quaternion();
  private readonly qPitch = new THREE.Quaternion();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private back = 42,
    private above = 15,
    private rollFactor = 0.4, // camera rolls this fraction of the bird's bank
  ) {}

  /** lookYaw/lookPitch (radians) are the free-look orbit offset; 0 = straight chase. */
  update(bird: PlayerBird, dt: number, lookYaw = 0, lookPitch = 0): void {
    this.fwd.set(bird.vel.x, bird.vel.y, bird.vel.z);
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, 1); else this.fwd.normalize();

    // Base offset: behind + above the bird.
    this.offset.copy(this.fwd).multiplyScalar(-this.back);
    this.offset.y += this.above;

    // Free-look: orbit the offset around the bird (yaw about world up, pitch about right).
    if (lookYaw !== 0 || lookPitch !== 0) {
      this.right.crossVectors(this.fwd, WORLD_UP).normalize();
      this.qYaw.setFromAxisAngle(WORLD_UP, lookYaw);
      this.qPitch.setFromAxisAngle(this.right, lookPitch);
      this.offset.applyQuaternion(this.qYaw).applyQuaternion(this.qPitch);
    }

    this.desired.set(bird.pos.x + this.offset.x, bird.pos.y + this.offset.y, bird.pos.z + this.offset.z);
    const k = 1 - Math.pow(0.0008, dt); // frame-rate-independent smoothing
    this.camera.position.lerp(this.desired, k);

    // Subtle roll: tilt the camera up-vector with the bird's bank.
    this.up.set(0, 1, 0).applyAxisAngle(this.fwd, bird.roll * this.rollFactor);
    this.camera.up.copy(this.up);

    // Look at the bird — slightly ahead when chasing, at the bird itself when free-looking.
    const ahead = lookYaw === 0 && lookPitch === 0 ? 20 : 0;
    this.look.set(bird.pos.x + this.fwd.x * ahead, bird.pos.y + this.fwd.y * ahead, bird.pos.z + this.fwd.z * ahead);
    this.camera.lookAt(this.look);
  }
}
```

Note: constructor param `up` was renamed to `above` (clearer, avoids shadowing the reused up-vector). `main.ts` constructs `new FlightCamera(env.camera)` with no extra args, so the rename is safe.

- [ ] **Step 2: Typecheck** — `npm run typecheck` — clean. (`main.ts` still calls `flightCamera.update(playerBird, DT)`; the two new params default to 0, so it keeps working until Task 5.)
- [ ] **Step 3: Commit**

```bash
git add src/camera/flightCamera.ts
git commit -m "feat(camera): subtle bank roll + free-look orbit offset

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 4: Look-around state in `flightController.ts`

**Files:** Modify `src/input/flightController.ts`.

- [ ] **Step 1: Add the look-around state.** Import the pure helpers, add fields, handle `C`, branch `onMouseMove`, decay in `sample()`, expose `look`.
  - Add import at top:
    ```ts
    import { clampSymmetric, decay } from '../render/flightFeel';
    ```
  - Add fields (near the other private fields):
    ```ts
    private looking = false;
    private lookYaw = 0;
    private lookPitch = 0;
    private static readonly LOOK_LIMIT = Math.PI * 0.6; // how far you can pan
    private static readonly LOOK_SENS = 0.008;          // radians per mouse unit
    ```
  - In `onKeyDown`, after the existing `KeyP` line, add:
    ```ts
    if (e.code === 'KeyC') this.looking = true;
    ```
  - In `onKeyUp`, add (it currently just deletes the key):
    ```ts
    if (e.code === 'KeyC') this.looking = false;
    ```
  - Replace `onMouseMove` body so looking pans instead of steering:
    ```ts
    private onMouseMove = (e: MouseEvent) => {
      if (!this.isLocked) return;
      if (this.looking) {
        // Free-look: accumulate a clamped orbit offset; do NOT steer.
        this.lookYaw = clampSymmetric(this.lookYaw - e.movementX * FlightController.LOOK_SENS, FlightController.LOOK_LIMIT);
        this.lookPitch = clampSymmetric(this.lookPitch - e.movementY * FlightController.LOOK_SENS, FlightController.LOOK_LIMIT);
        return;
      }
      this.yawInput = Math.max(-1, Math.min(1, e.movementX * this.sensitivity));
      this.pitchInput = Math.max(-1, Math.min(1, -e.movementY * this.sensitivity));
    };
    ```
  - In `sample()`, suppress steering while looking and decay the offset back when not. Replace the decay tail of `sample()`:
    ```ts
    sample(): ControlInput {
      const up = this.keys.has('KeyW') || this.keys.has('ShiftLeft');
      const down = this.keys.has('KeyS');
      this.throttleInput = (up ? 1 : 0) + (down ? -1 : 0);
      // While free-looking, don't steer.
      if (this.looking) { this.yawInput = 0; this.pitchInput = 0; }
      const c: ControlInput = {
        yaw: this.yawInput, pitch: this.pitchInput, throttle: this.throttleInput, flap: this.flapQueued,
      };
      this.yawInput *= 0.5; this.pitchInput *= 0.5;
      this.flapQueued = false;
      // Ease the free-look offset back to centre when the key is released.
      if (!this.looking) {
        this.lookYaw = decay(this.lookYaw, 0.9);
        this.lookPitch = decay(this.lookPitch, 0.9);
      }
      return c;
    }
    ```
  - Add a getter (near `get role`):
    ```ts
    get look(): { yaw: number; pitch: number } { return { yaw: this.lookYaw, pitch: this.lookPitch }; }
    ```

- [ ] **Step 2: Typecheck** — `npm run typecheck` — clean.
- [ ] **Step 3: Commit**

```bash
git add src/input/flightController.ts
git commit -m "feat(input): hold-C free-look that suppresses steering, eases back

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 5: Wire `main.ts` + HUD hint

**Files:** Modify `src/main.ts`, `index.html`.

- [ ] **Step 1: Wire the camera look offset + blur strength in `main.ts`.**
  - Add the import (top of file, alongside the playerBird import — `defaultPlayerConfig` is already imported):
    ```ts
    import { speedToBlurStrength } from './render/flightFeel';
    ```
  - In the fly branch, replace `flightCamera.update(playerBird, DT);` with:
    ```ts
    const lk = flightController.look;
    flightCamera.update(playerBird, DT, lk.yaw, lk.pitch);
    ```
  - Drive the blur once per frame from mode + speed. Immediately BEFORE `env.composer.render();` (after `flockR.setTint(...)`), add:
    ```ts
    env.setBlur(
      modeManager.mode === 'fly'
        ? speedToBlurStrength(playerBird.speed, defaultPlayerConfig.cruiseSpeed, defaultPlayerConfig.maxSpeed)
        : 0,
    );
    ```

- [ ] **Step 2: `index.html` hint** — append `· C look around` to the fly hint line (the second `<br />` line), so it reads:
  ```html
  F fly · mouse steer · W/Shift throttle · Space flap · P predator/peer · C look around · Esc god
  ```

- [ ] **Step 3: Typecheck + full test run** — `npm run typecheck` (clean) and `npm test` (37 pass + the flightFeel tests from Chunk 1 — sim untouched).

- [ ] **Step 4: Visual verification (parent gate)** — the parent restarts `npm run dev`, then in a live browser: `F` to fly, steer and confirm the **camera rolls subtly into banks**; hold **`C`** and move the mouse to **look around without the bird turning**, release and confirm it **eases back** behind the bird; throttle up (`Space`/`W`) and confirm the **edges blur** at speed and are sharp when gliding. Confirm God mode is unaffected (no blur, no roll). FPS stays healthy.

- [ ] **Step 5: Update docs + commit** — update `docs/ARCHITECTURE.md` (add `flightFeel.ts`, `radialBlurPass.ts`; note camera roll/free-look/`C` key and blur in the module map + controls) and `docs/HANDOFF.md` (state + log entry). Then:

```bash
git add -A
git commit -m "feat(app): wire free-look + speed blur into the flight loop (flight-feel pass)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Done criteria (verify before calling the flight-feel pass complete)

- [ ] Camera rolls subtly into banked turns (horizon tilts); not nauseating.
- [ ] Hold `C` pans the view around the bird without changing heading; release eases back.
- [ ] Peripheral radial blur grows with speed, gone at glide; off in God mode.
- [ ] Chase framing reads well (behind + above, never inside the bird).
- [ ] `npm test` green (37 + flightFeel) + typecheck clean; God mode unaffected.
- [ ] Playtest confirms it feels cinematic (human gate).
- [ ] Docs updated.

## Deferred (not in this pass)

Flock-bird possession; first-person camera; motion blur on the flock's own
motion; obstacles/wind; scoring. Optional `maxBank` tuning in `playerBird.ts` if
the bank reads too weak/strong in playtest (a one-constant change).
