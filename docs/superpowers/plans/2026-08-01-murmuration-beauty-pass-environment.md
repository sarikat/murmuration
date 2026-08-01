# Beauty Pass (Environmental Atmosphere) Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the flight world into a calm, therapeutic atmosphere — three selectable moods (Dawn, Golden hour, Dusk) with a smooth crossfade, drifting billboard clouds, a procedural sky with soft bloom, and a clean-view toggle that hides the dev HUD.

**Architecture:** A new render-only `src/render/environment/` module. Mood presets and all the sun/colour/crossfade math live in a **pure, unit-tested** `moods.ts` (no Three.js). `sky.ts`, `clouds.ts`, and `environment.ts` are the Three.js layer that consumes a `Mood`. `sceneEnv.ts` slims to renderer/camera/scene + a bloom `EffectComposer` and delegates the world to `Environment`. The pure simulation (ADR 0001) is **untouched** — the environment reads nothing from it, so all 23 sim tests and God/Fly behaviour stay green.

**Tech Stack:** TypeScript, Three.js 0.169 (`Sky`, `EffectComposer`, `UnrealBloomPass` addons), Vite, Vitest.

---

## Context for the implementer

- Repo: `/Users/sarika/Code/personal/murmuration`. Run all commands from there.
- **Branch off `main` into `beauty-pass-environment` before starting.** `main` is at the merged M2 commit; `npm test` = 23 passing, `npm run typecheck` clean.
- Tests: `npm test` / `npx vitest run <path>`. Typecheck: `npm run typecheck`. Dev: `npm run dev` (http://localhost:5173).
- **Doctrine (ADR 0001):** no Three.js/DOM in `src/sim/`. This milestone adds **nothing** to `src/sim/`. Conversely `src/render/environment/moods.ts` must stay pure (no `three` import) so it runs in Vitest's `node` env.
- Design spec: `docs/superpowers/specs/2026-08-01-murmuration-beauty-pass-environment-design.md`. ADR: `docs/adr/0010-beauty-pass-environment.md`.
- Every commit message ends with a blank line then exactly: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Do NOT push (the controller handles merge).
- **Regression rule:** all 23 existing tests stay green; God mode and Fly mode keep working. Visual changes are expected (that's the point) but no crashes/regressions in behaviour.

### Three.js addon import paths (verified present in `node_modules/three@0.169`)
```ts
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
```

### Current relevant files (read before editing)
- `src/render/sceneEnv.ts` — builds scene/fog/camera/renderer + a gradient sky sphere, grid, bounds, lights; returns `{ scene, camera, renderer, resize }`. **This milestone replaces its world-building with the `Environment` module and adds a bloom composer.**
- `src/main.ts` — fixed-timestep loop; renders via `env.renderer.render(env.scene, env.camera)`. Has a `window` keydown handler (`F`/`Escape`). Has `FlockRenderer flockR`, `PlayerBirdRenderer playerBirdRenderer`.
- `src/render/flockRenderer.ts` — `InstancedMesh` with a `MeshStandardMaterial` (`color 0x9fd3ff`). Add a `setTint(hex)` method.
- `src/ui/cockpit.ts` — `Cockpit(cfg, influence)`; `showMetrics`, `showFlight`. Add `showMood`.
- `index.html` — `#hud` panel (title, stat rows incl. `#mode/#role/#speed`, sliders, hint `<p>`), `#scene` canvas.

## File structure

Create:
- `src/render/environment/moods.ts` — **PURE**: `Mood` type, `MOODS` (dawn/golden/dusk), `sunPosition`, `lerpColor`, `lerpMood`, `crossfadeT`, `nextMoodIndex`.
- `src/render/environment/moods.test.ts` — unit tests for the pure math/data.
- `src/render/environment/sky.ts` — Three.js `Sky` wrapper; `apply(mood)`.
- `src/render/environment/clouds.ts` — procedural soft-cloud sprite texture + drifting billboard field; `update(dt)`.
- `src/render/environment/environment.ts` — orchestrates sky + clouds + fog + lights + flock tint; `setMood(i)` with timed crossfade; `update(dt)`; `get mood()`, `get moodName()`.

Modify:
- `src/render/sceneEnv.ts` — slim to renderer/camera/scene + bloom `EffectComposer`; instantiate `Environment`; extend the returned object with `environment` and `composer`; update `resize`.
- `src/render/flockRenderer.ts` — add `setTint(hex: number)`.
- `src/render/playerBirdRenderer.ts` — add `setTint(hex: number)` (optional parity; keep the player warm — see Task 6).
- `src/main.ts` — instantiate nothing new (env owns it); render via `composer`; call `environment.update(dt)`; `M` cycles mood; `` ` `` (Backquote) toggles clean view; apply the mood's flock tint each frame; show mood in HUD.
- `src/ui/cockpit.ts` — add `showMood(name)`; grab `#mood` element.
- `index.html` — add a `#mood` stat row; fix the stale title; add `M mood · ~ clean` to the hint; keep `#hud` toggleable by id.
- `docs/ARCHITECTURE.md`, `docs/HANDOFF.md` — mark the beauty pass implemented at the end.

Delete: none.

---

## Chunk 1: Pure mood system (data + math)

> Fully unit-testable, no Three.js. This is the deterministic heart of the milestone; everything visual is driven by it.

### Task 1: `moods.ts` — presets + sun/colour/crossfade math

**Files:**
- Create: `src/render/environment/moods.ts`
- Test: `src/render/environment/moods.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// src/render/environment/moods.test.ts
import { describe, it, expect } from 'vitest';
import {
  MOODS, sunPosition, lerpColor, lerpMood, crossfadeT, nextMoodIndex, type Mood,
} from './moods';

describe('MOODS presets', () => {
  it('has exactly dawn, golden, dusk in order', () => {
    expect(MOODS.map((m) => m.name)).toEqual(['dawn', 'golden', 'dusk']);
  });
  it('every mood is fully specified (no NaN, sane fog ordering)', () => {
    for (const m of MOODS) {
      expect(Number.isFinite(m.sky.elevation)).toBe(true);
      expect(Number.isFinite(m.sky.azimuth)).toBe(true);
      expect(m.fog.near).toBeLessThan(m.fog.far);
      expect(m.key.intensity).toBeGreaterThan(0);
      expect(m.flockTint).toBeGreaterThanOrEqual(0);
      expect(m.flockTint).toBeLessThanOrEqual(0xffffff);
    }
  });
});

describe('sunPosition', () => {
  it('is a unit vector (radius 1) matching three\'s spherical convention', () => {
    const p = sunPosition(0, 0); // horizon, azimuth 0
    const len = Math.hypot(p.x, p.y, p.z);
    expect(len).toBeCloseTo(1, 6);
    // elevation 0 -> phi 90deg -> y ~ 0; azimuth 0 -> z = +1
    expect(p.y).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(1, 6);
  });
  it('rises as elevation increases (y grows)', () => {
    expect(sunPosition(60, 0).y).toBeGreaterThan(sunPosition(10, 0).y);
  });
});

describe('lerpColor', () => {
  it('returns the endpoints at t=0 and t=1', () => {
    expect(lerpColor(0x000000, 0xffffff, 0)).toBe(0x000000);
    expect(lerpColor(0x000000, 0xffffff, 1)).toBe(0xffffff);
  });
  it('blends channels at t=0.5', () => {
    // 0x000000 -> 0x204060 midpoint is 0x102030
    expect(lerpColor(0x000000, 0x204060, 0.5)).toBe(0x102030);
  });
});

describe('lerpMood', () => {
  const a = MOODS[0], b = MOODS[2];
  it('returns a at t=0 and b at t=1 (by value)', () => {
    expect(lerpMood(a, b, 0).sky.elevation).toBeCloseTo(a.sky.elevation, 6);
    expect(lerpMood(a, b, 1).fog.far).toBeCloseTo(b.fog.far, 6);
  });
  it('interpolates numeric fields at the midpoint', () => {
    const m = lerpMood(a, b, 0.5);
    expect(m.sky.elevation).toBeCloseTo((a.sky.elevation + b.sky.elevation) / 2, 6);
    expect(m.fog.near).toBeCloseTo((a.fog.near + b.fog.near) / 2, 6);
  });
});

describe('crossfadeT', () => {
  it('clamps to [0,1] over the duration', () => {
    expect(crossfadeT(0, 2)).toBe(0);
    expect(crossfadeT(1, 2)).toBeCloseTo(0.5, 6);
    expect(crossfadeT(2, 2)).toBe(1);
    expect(crossfadeT(5, 2)).toBe(1);
  });
  it('treats a zero/negative duration as an instant switch', () => {
    expect(crossfadeT(0, 0)).toBe(1);
  });
});

describe('nextMoodIndex', () => {
  it('wraps around the mood list', () => {
    expect(nextMoodIndex(0, MOODS.length)).toBe(1);
    expect(nextMoodIndex(MOODS.length - 1, MOODS.length)).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/render/environment/moods.test.ts` — Expected: FAIL (module missing).

- [ ] **Step 3: Implement `moods.ts`**

```ts
// src/render/environment/moods.ts
// PURE mood system — NO three.js import (runs in Vitest's node env). Drives the
// entire visual atmosphere; the Three.js layer only reads these values.

export interface Mood {
  name: string;
  sky: {
    turbidity: number;
    rayleigh: number;
    mieCoefficient: number;
    mieDirectionalG: number;
    elevation: number; // sun elevation in degrees above the horizon
    azimuth: number;   // sun azimuth in degrees
  };
  fog: { color: number; near: number; far: number };
  ambient: { color: number; intensity: number };
  key: { color: number; intensity: number }; // directional "sun" light
  flockTint: number; // multiplied into the flock material so birds read on bright skies
}

// Three moods, warm calming arc. Tuning is expected to change during playtest;
// keep the SHAPE stable (tests assert names/order/ranges, not exact values).
export const MOODS: Mood[] = [
  {
    name: 'dawn',
    sky: { turbidity: 6, rayleigh: 2.6, mieCoefficient: 0.005, mieDirectionalG: 0.8, elevation: 4, azimuth: 180 },
    fog: { color: 0xb9a7c9, near: 500, far: 2400 },
    ambient: { color: 0x8a9ccc, intensity: 0.7 },
    key: { color: 0xffd9c0, intensity: 1.1 },
    flockTint: 0x2a2740,
  },
  {
    name: 'golden',
    sky: { turbidity: 8, rayleigh: 1.4, mieCoefficient: 0.008, mieDirectionalG: 0.86, elevation: 9, azimuth: 165 },
    fog: { color: 0xe0a866, near: 550, far: 2600 },
    ambient: { color: 0xcaa070, intensity: 0.85 },
    key: { color: 0xffe0a0, intensity: 1.35 },
    flockTint: 0x3a2a18,
  },
  {
    name: 'dusk',
    sky: { turbidity: 10, rayleigh: 3.2, mieCoefficient: 0.006, mieDirectionalG: 0.82, elevation: 2, azimuth: 150 },
    fog: { color: 0x6a4a72, near: 450, far: 2200 },
    ambient: { color: 0x4a3f6a, intensity: 0.6 },
    key: { color: 0xffb98a, intensity: 0.95 },
    flockTint: 0x1a1230,
  },
];

/**
 * Sun unit vector from elevation/azimuth (degrees), matching three's
 * Spherical.setFromSphericalCoords(1, phi, theta) so sky.ts and lights agree.
 */
export function sunPosition(elevationDeg: number, azimuthDeg: number): { x: number; y: number; z: number } {
  const phi = ((90 - elevationDeg) * Math.PI) / 180;
  const theta = (azimuthDeg * Math.PI) / 180;
  const sinPhi = Math.sin(phi);
  return { x: sinPhi * Math.sin(theta), y: Math.cos(phi), z: sinPhi * Math.cos(theta) };
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Per-channel linear blend of two 0xRRGGBB colours; returns a 0xRRGGBB int. */
export function lerpColor(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const ar = (a >> 16) & 0xff, ag = (a >> 8) & 0xff, ab = a & 0xff;
  const br = (b >> 16) & 0xff, bg = (b >> 8) & 0xff, bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp01(t);

/** Interpolate two moods into a new Mood value (for the crossfade). */
export function lerpMood(a: Mood, b: Mood, t: number): Mood {
  const k = clamp01(t);
  return {
    name: k < 0.5 ? a.name : b.name,
    sky: {
      turbidity: lerp(a.sky.turbidity, b.sky.turbidity, k),
      rayleigh: lerp(a.sky.rayleigh, b.sky.rayleigh, k),
      mieCoefficient: lerp(a.sky.mieCoefficient, b.sky.mieCoefficient, k),
      mieDirectionalG: lerp(a.sky.mieDirectionalG, b.sky.mieDirectionalG, k),
      elevation: lerp(a.sky.elevation, b.sky.elevation, k),
      azimuth: lerp(a.sky.azimuth, b.sky.azimuth, k),
    },
    fog: {
      color: lerpColor(a.fog.color, b.fog.color, k),
      near: lerp(a.fog.near, b.fog.near, k),
      far: lerp(a.fog.far, b.fog.far, k),
    },
    ambient: { color: lerpColor(a.ambient.color, b.ambient.color, k), intensity: lerp(a.ambient.intensity, b.ambient.intensity, k) },
    key: { color: lerpColor(a.key.color, b.key.color, k), intensity: lerp(a.key.intensity, b.key.intensity, k) },
    flockTint: lerpColor(a.flockTint, b.flockTint, k),
  };
}

/** Normalized crossfade progress; duration<=0 means an instant switch. */
export function crossfadeT(elapsed: number, duration: number): number {
  if (duration <= 0) return 1;
  return clamp01(elapsed / duration);
}

/** Next mood index, wrapping. */
export function nextMoodIndex(current: number, count: number): number {
  return (current + 1) % count;
}
```

- [ ] **Step 4: Run to verify it passes** — `npx vitest run src/render/environment/moods.test.ts` — Expected: PASS. Then `npm test` — Expected: 23 prior + new file's tests all green; `npm run typecheck` clean. If a colour-midpoint assertion is off by rounding, keep the assertion and fix the maths (round-to-nearest), do not weaken the test.

- [ ] **Step 5: Commit**

```bash
git add src/render/environment/moods.ts src/render/environment/moods.test.ts
git commit -m "feat(render): pure mood system (dawn/golden/dusk) + crossfade math

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

> **Self-review checkpoint (Chunk 1):** the mood data + all interpolation/sun/crossfade math is pure and unit-tested. `moods.ts` imports nothing from `three`.

---

## Chunk 2: Three.js environment (sky, clouds, orchestrator, bloom)

> Integration/visual tasks — verify with `npm run typecheck` + `playtest-capture`. No new unit tests (Three.js/WebGL isn't unit-testable in the node env); the pure math is already covered. Keep the sim untouched.

### Task 2: `sky.ts` — procedural Sky driven by a Mood

**Files:** Create `src/render/environment/sky.ts`.

- [ ] **Step 1: Implement**

```ts
// src/render/environment/sky.ts
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { sunPosition, type Mood } from './moods';

/** Procedural atmospheric-scattering sky (three's Sky) + a sun direction. */
export class SkyDome {
  readonly mesh: Sky;
  /** Current sun unit vector — the light layer reuses this so shadows/keylight match. */
  readonly sun = new THREE.Vector3();

  constructor() {
    this.mesh = new Sky();
    this.mesh.scale.setScalar(450000); // large enough to sit behind everything
  }

  apply(mood: Mood): void {
    const u = this.mesh.material.uniforms;
    u.turbidity.value = mood.sky.turbidity;
    u.rayleigh.value = mood.sky.rayleigh;
    u.mieCoefficient.value = mood.sky.mieCoefficient;
    u.mieDirectionalG.value = mood.sky.mieDirectionalG;
    const p = sunPosition(mood.sky.elevation, mood.sky.azimuth);
    this.sun.set(p.x, p.y, p.z);
    u.sunPosition.value.copy(this.sun);
  }
}
```

- [ ] **Step 2: Typecheck** — `npm run typecheck` — Expected: clean.
- [ ] **Step 3: Commit**

```bash
git add src/render/environment/sky.ts
git commit -m "feat(render): procedural sky dome driven by a mood

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 3: `clouds.ts` — procedural soft-cloud sprites, drifting

**Files:** Create `src/render/environment/clouds.ts`.

> Design note: the sprite texture is generated procedurally (canvas radial-gradients) instead of a vendored PNG — fully clone-safe, no network, no licensing. A CC0 PNG can replace `makeCloudTexture()` later without touching the field logic.

- [ ] **Step 1: Implement**

```ts
// src/render/environment/clouds.ts
import * as THREE from 'three';

/** A soft round cloud puff texture drawn to a canvas (no external asset). */
function makeCloudTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  // A few overlapping soft radial blobs → a fluffy silhouette.
  const blob = (cx: number, cy: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  };
  blob(size * 0.5, size * 0.55, size * 0.42, 0.9);
  blob(size * 0.35, size * 0.5, size * 0.3, 0.7);
  blob(size * 0.65, size * 0.52, size * 0.32, 0.7);
  blob(size * 0.5, size * 0.42, size * 0.26, 0.6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Cloud { sprite: THREE.Sprite; speed: number; }

/**
 * A field of camera-facing cloud billboards that drift slowly along +X and wrap.
 * Decorative + fog-affected for depth. Not part of the sim — drifts on wall-clock dt.
 */
export class CloudField {
  private readonly group = new THREE.Group();
  private readonly clouds: Cloud[] = [];
  private readonly spanX: number;

  constructor(scene: THREE.Scene, halfX: number, halfY: number, halfZ: number, count = 22) {
    this.spanX = halfX * 4;
    const tex = makeCloudTexture();
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false, fog: true,
        opacity: 0.35 + Math.random() * 0.35, color: 0xffffff,
      });
      const sprite = new THREE.Sprite(mat);
      const scale = 180 + Math.random() * 320;
      sprite.scale.set(scale, scale * 0.6, 1);
      sprite.position.set(
        (Math.random() * 2 - 1) * this.spanX,
        halfY * (0.6 + Math.random() * 1.4),          // mostly above the flock
        (Math.random() * 2 - 1) * halfZ * 2.5,
      );
      this.clouds.push({ sprite, speed: 3 + Math.random() * 7 });
      this.group.add(sprite);
    }
    scene.add(this.group);
  }

  /** Tint the clouds toward the mood's key-light colour so they sit in the palette. */
  setTint(hex: number): void {
    for (const c of this.clouds) (c.sprite.material as THREE.SpriteMaterial).color.setHex(hex);
  }

  update(dt: number): void {
    for (const c of this.clouds) {
      c.sprite.position.x += c.speed * dt;
      if (c.sprite.position.x > this.spanX) c.sprite.position.x = -this.spanX;
    }
  }
}
```

- [ ] **Step 2: Typecheck** — `npm run typecheck` — Expected: clean.
- [ ] **Step 3: Commit**

```bash
git add src/render/environment/clouds.ts
git commit -m "feat(render): drifting billboard cloud field (procedural sprite)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 4: `environment.ts` — orchestrator with mood crossfade

**Files:** Create `src/render/environment/environment.ts`.

- [ ] **Step 1: Implement**

```ts
// src/render/environment/environment.ts
import * as THREE from 'three';
import { MOODS, lerpMood, crossfadeT, nextMoodIndex, type Mood } from './moods';
import { SkyDome } from './sky';
import { CloudField } from './clouds';

const CROSSFADE_SECONDS = 2;

/**
 * Owns the whole visual atmosphere: sky, clouds, fog, and lights, all driven by
 * the current Mood. `setMood` starts a timed crossfade; `update(dt)` advances the
 * fade and drifts the clouds. Render-only — reads nothing from the sim.
 */
export class Environment {
  private readonly sky: SkyDome;
  private readonly clouds: CloudField;
  private readonly ambient: THREE.AmbientLight;
  private readonly key: THREE.DirectionalLight;

  private index: number;
  private from: Mood;
  private to: Mood;
  private elapsed = 0;   // seconds into the current crossfade
  private fading = false;
  private current: Mood; // the live (possibly interpolated) mood

  constructor(private readonly scene: THREE.Scene, halfX: number, halfY: number, halfZ: number, startIndex = 0) {
    this.index = startIndex;
    this.from = this.to = this.current = MOODS[startIndex];

    this.sky = new SkyDome();
    scene.add(this.sky.mesh);
    this.clouds = new CloudField(scene, halfX, halfY, halfZ);

    scene.fog = new THREE.Fog(this.current.fog.color, this.current.fog.near, this.current.fog.far);
    this.ambient = new THREE.AmbientLight(this.current.ambient.color, this.current.ambient.intensity);
    this.key = new THREE.DirectionalLight(this.current.key.color, this.current.key.intensity);
    scene.add(this.ambient, this.key);

    this.applyMood(this.current);
  }

  get mood(): Mood { return this.current; }
  get moodName(): string { return this.to.name; } // the mood we're heading to / on

  /** Advance to the next mood with a smooth crossfade. */
  cycleMood(): void {
    this.index = nextMoodIndex(this.index, MOODS.length);
    this.from = this.current;
    this.to = MOODS[this.index];
    this.elapsed = 0;
    this.fading = true;
  }

  update(dt: number): void {
    if (this.fading) {
      this.elapsed += dt;
      const t = crossfadeT(this.elapsed, CROSSFADE_SECONDS);
      this.current = lerpMood(this.from, this.to, t);
      this.applyMood(this.current);
      if (t >= 1) this.fading = false;
    }
    this.clouds.update(dt);
  }

  private applyMood(m: Mood): void {
    this.sky.apply(m);
    // Mutate the existing Fog in place (set once in the constructor) rather than
    // reallocating every crossfade frame.
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(m.fog.color);
    fog.near = m.fog.near;
    fog.far = m.fog.far;
    this.ambient.color.setHex(m.ambient.color);
    this.ambient.intensity = m.ambient.intensity;
    this.key.color.setHex(m.key.color);
    this.key.intensity = m.key.intensity;
    this.key.position.copy(this.sky.sun).multiplyScalar(1000);
    this.clouds.setTint(m.key.color);
  }
}
```

- [ ] **Step 2: Typecheck** — `npm run typecheck` — Expected: clean.
- [ ] **Step 3: Commit**

```bash
git add src/render/environment/environment.ts
git commit -m "feat(render): environment orchestrator with mood crossfade

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 5: Slim `sceneEnv.ts` + bloom composer, wire `Environment`

**Files:** Modify `src/render/sceneEnv.ts`.

- [ ] **Step 1: Rewrite `sceneEnv.ts`** — remove the old gradient-sphere/grid/bounds/lights world-building (the `Environment` owns sky+clouds+fog+lights now); keep a subtle ground grid + bounds box for orientation (still valuable in flight); add the bloom composer and the `Environment`.

```ts
// src/render/sceneEnv.ts
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { BoidsConfig } from '../sim/flock';
import { Environment } from './environment/environment';

export interface SceneEnv {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  environment: Environment;
  resize(w: number, h: number): void;
}

export function createSceneEnv(canvas: HTMLCanvasElement, cfg: BoidsConfig): SceneEnv {
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 800000);
  camera.position.set(0, cfg.halfY * 1.5, cfg.halfZ * 2.0);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // filmic response for the sky HDR range
  renderer.toneMappingExposure = 0.6;

  // The environment owns sky, clouds, fog, and lights (mood-driven).
  const environment = new Environment(scene, cfg.halfX, cfg.halfY, cfg.halfZ);

  // Keep a faint ground grid + bounds for orientation while flying.
  const grid = new THREE.GridHelper(cfg.halfX * 3, 30, 0x54709c, 0x2a3a58);
  grid.position.y = -cfg.halfY;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.35;
  scene.add(grid);
  const box = new THREE.Box3(
    new THREE.Vector3(-cfg.halfX, -cfg.halfY, -cfg.halfZ),
    new THREE.Vector3(cfg.halfX, cfg.halfY, cfg.halfZ),
  );
  scene.add(new THREE.Box3Helper(box, new THREE.Color(0x3f5f96)));

  // Bloom composer for the soft sun/atmosphere glow.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.5, 0.85); // strength, radius, threshold
  composer.addPass(bloom);

  return {
    scene, camera, renderer, composer, environment,
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      bloom.setSize(w, h);
    },
  };
}
```

- [ ] **Step 2: Typecheck** — `npm run typecheck` — Expected: clean. (`src/main.ts` still calls `env.renderer.render(...)`; that keeps working — the composer isn't used until Task 6. No behaviour break yet.)
- [ ] **Step 3: Verify tests unaffected** — `npm test` — Expected: 23 pass (sim untouched).
- [ ] **Step 4: Commit**

```bash
git add src/render/sceneEnv.ts
git commit -m "feat(render): slim sceneEnv to renderer/camera + bloom composer, use Environment

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

> **Self-review checkpoint (Chunk 2):** sky, clouds, orchestrator, and the bloom composer exist and typecheck. Not yet visible until Task 6 wires the render loop + keys. `src/sim/` untouched.

---

## Chunk 3: Wiring, HUD, clean-view, docs

### Task 6: `flockRenderer` tint, `main.ts` loop/keys, cockpit + `index.html`

**Files:** Modify `src/render/flockRenderer.ts`, `src/main.ts`, `src/ui/cockpit.ts`, `index.html`. (Optional: `src/render/playerBirdRenderer.ts`.)

- [ ] **Step 1: Add `setTint` to `flockRenderer.ts`** — the material is a `MeshStandardMaterial`; expose a tint setter. Add this method to the class (the field is currently private `mesh`; add the method near `update`):

```ts
  /** Shift the flock's base colour toward `hex` so birds read against bright skies. */
  setTint(hex: number): void {
    (this.mesh.material as THREE.MeshStandardMaterial).color.setHex(hex);
  }
```

If the flock material isn't stored, capture it in the constructor (`this.mat = mat`) or cast `this.mesh.material`. Keep the existing base colour as the default; `setTint` blends the mood in.

> Note on tint: the mood `flockTint` values are DARK (they multiply down for silhouette contrast against bright skies). If in playtest the birds go too dark, the fix is to lighten the `flockTint` values in `moods.ts` — do not remove the tint. Keep the player bird warm/bright (its own colour) so the player stays findable; applying a tint to the player is optional and off by default.

- [ ] **Step 2: Wire `main.ts`** — three edits:

  (a) Render through the composer. Replace:
  ```ts
  env.renderer.render(env.scene, env.camera);
  ```
  with:
  ```ts
  env.composer.render();
  ```

  (b) Drive the environment + tint each frame. Immediately BEFORE the render call (after `flockR.update(flock)` etc.), add:
  ```ts
  env.environment.update(DT);
  flockR.setTint(env.environment.mood.flockTint);
  ```
  (Using `DT` here is fine — one visual update per animation frame; the crossfade is ~2s so frame-rate variance is imperceptible. If you prefer true wall-clock, pass the frame delta instead.)

  (c) Extend the keydown handler. The existing handler is:
  ```ts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'f' || e.key === 'F') modeManager.set('fly');
    else if (e.key === 'Escape') modeManager.set('god');
  });
  ```
  Add mood cycling and the clean-view toggle:
  ```ts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'f' || e.key === 'F') modeManager.set('fly');
    else if (e.key === 'Escape') modeManager.set('god');
    else if (e.key === 'm' || e.key === 'M') env.environment.cycleMood();
    else if (e.code === 'Backquote') { // ` / ~ toggles the dev HUD for a clean view
      const hud = document.getElementById('hud');
      if (hud) hud.style.display = hud.style.display === 'none' ? '' : 'none';
    }
  });
  ```

  (d) Show the current mood in the HUD — every frame (next to the existing `cockpit.showFlight(...)` call, not the 2 Hz block) so the label updates instantly on `M`:
  ```ts
  cockpit.showMood(env.environment.moodName);
  ```

- [ ] **Step 3: `cockpit.ts` — add `showMood`** — grab the element in the constructor and add the method:

```ts
  // in the constructor field declarations:
  private readonly moodEl = document.getElementById('mood');

  // new method:
  showMood(name: string): void {
    if (this.moodEl) this.moodEl.textContent = name;
  }
```

- [ ] **Step 4: `index.html`** — three small edits:
  - Fix the stale title line 37 `<h1>Murmuration · M1 God</h1>` → `<h1>Murmuration</h1>`.
  - Add a mood stat row after the `speed` row (line 44):
    ```html
    <div class="stat"><span>mood</span><b id="mood">dawn</b></div>
    ```
  - Update the hint `<p>` (line 65) to include the new keys — append ` · M mood · ~ clean` to the fly line:
    ```html
    <p style="margin-top:10px;font-size:10px;color:#6688aa;">god: drag orbit · scroll zoom · hold+drag predator · shift+scroll height<br />F fly · mouse steer · W/Shift throttle · Space flap · P predator/peer · Esc god<br />M mood · ~ clean view</p>
    ```

- [ ] **Step 5: Typecheck + full test run** — `npm run typecheck` (clean) and `npm test` (23 pass — sim untouched).

- [ ] **Step 6: Visual verification (all three moods + clean view)**

```bash
npm run dev &   # ensure :5173
.claude/skills/playtest-capture/scripts/capture.sh 2500 /tmp/beauty-dawn.png
```
Read `/tmp/beauty-dawn.png` — you should see the dawn sky, drifting clouds, soft bloom, the flock legible against it (grid still faintly visible). Then **manually** in a live browser: press `M` twice to crossfade dawn→golden→dusk (smooth, no hard cut), confirm the flock stays visible in each, and press `` ` ``/`~` to toggle the clean view (HUD disappears/reappears). Fly (`F`) and confirm the atmosphere looks good from the chase cam and FPS stays healthy. (Flight feel + final mood beauty are human gates.)

If bloom is too strong / washes out the birds, lower `UnrealBloomPass` strength (0.6 → ~0.4) and/or raise `toneMappingExposure`. If a mood's birds are too dark, lighten that mood's `flockTint`. These are tuning-only; keep the structure.

- [ ] **Step 7: Update docs + commit**

Update `docs/ARCHITECTURE.md` (add the `src/render/environment/` module + bloom composer to the module map and data flow; note moods/clean-view keys) and `docs/HANDOFF.md` (state = beauty pass done; next = peer behaviour (M3) or audio; log entry). Then:

```bash
git add -A
git commit -m "feat(app): mood cycling + clean-view toggle + bloom render (beauty pass)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Done criteria (verify before calling the beauty pass complete)

- [ ] Three moods (dawn/golden/dusk); `M` crossfades smoothly between them.
- [ ] Drifting billboard clouds + procedural sky + soft bloom read as calm atmosphere.
- [ ] `~` toggles a clean, immersive view (dev HUD hidden); tuning UI one keypress away.
- [ ] Flock stays legible in every mood (per-mood tint working).
- [ ] `npm test` green (23 sim + the new pure `moods` tests) + typecheck clean; God + Fly still work.
- [ ] Playtest confirms it *feels* like a space you want to linger in (human gate).
- [ ] Docs updated (ARCHITECTURE + HANDOFF).

## Deferred (not in this milestone)

Ambient audio (own milestone); Night/starfield + Storms (weather-mood milestone); fly-through volumetric clouds; bird-visual upgrades (species/animation); the optional HDRI-sky A/B (only if you want to compare — default stays procedural).
```
