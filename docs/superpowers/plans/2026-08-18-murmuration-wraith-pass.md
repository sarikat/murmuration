# Wraith Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the player bird a wraith — a solid raptor core whose extremities dissolve into smoke, materializing under effort and coming apart on the glide, rimmed in the current mood's light.

**Architecture:** Render-only. Pure feel math in `src/render/wraith.ts` (no Three.js, node-testable, mirroring `flightFeel.ts`); a `MeshStandardMaterial` with `onBeforeCompile` injection in `src/render/wraithMaterial.ts`; a build-time `aFray` vertex attribute deciding where the bird frays; a new per-mood `wraithRim` colour following the existing `flockTint` precedent.

**Tech Stack:** TypeScript 5.6, Three.js 0.169.0 (pinned, lockfile committed), Vitest 2.1, Vite 5.4.

**Spec:** `docs/superpowers/specs/2026-08-18-murmuration-wraith-pass-design.md`
**ADR:** `docs/adr/0015-wraith-pass-dissolving-player-bird.md`

## Global Constraints

- **`src/sim/` MUST NOT be modified.** ADR 0001: the sim is pure, deterministic, headless. This pass is render-only; determinism holds by construction.
- **Files under test must not import Three.js.** `wraith.ts` and `moods.ts` run in Vitest's node env. `wraithMaterial.ts` and `playerBirdRenderer.ts` import Three and are therefore NOT unit-tested — they are verified visually.
- **Baseline: 83 tests green, typecheck clean** (verified 2026-08-18). Every task must leave both true.
- **Solidity decay half-life must stay above `FLAP_BURST` (0.9s)**, or solidity flickers inside a single wingbeat animation.
- **A single flap must not saturate solidity.** Ordinary cruising involves regular flapping; saturation would hide the effect entirely.
- **God-mode rendering must stay pixel-identical.** The player bird is hidden in God mode; any diff means something leaked.
- Branch: `wraith-pass`. Commit after every task.

---

### Task 1: Pure wraith math (`render/wraith.ts`)

**Files:**
- Create: `src/render/wraith.ts`
- Test: `src/render/wraith.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `interface WraithState { charge: number; solidity: number }`
  - `function initialWraithState(): WraithState`
  - `function stepWraith(state: WraithState, speedDelta: number, dt: number): WraithState`
  - `function wraithVisuals(solidity: number): { dissolve: number; rimIntensity: number }`
  - `type FrayPart = 'body' | 'innerWing' | 'outerWing' | 'tail'`
  - `function frayWeight(part: FrayPart, x: number, z: number): number`
  - Exported constants: `MAX_DISSOLVE`, `CHARGE_HALF_LIFE`, `ATTACK_TAU`, `EFFORT_GAIN`, `RIM_MIN`, `RIM_MAX`

**Why two state variables.** `charge` jumps instantly when effort happens and then bleeds away; `solidity` chases `charge` with a short time constant so the bird eases into being rather than popping. One variable cannot do both.

**Why effort is the speed delta.** Drag continuously pulls speed toward `minSpeed`, so any sustained rise *is* exertion. A flap is a large instantaneous jump (`flapImpulse: 50`); held throttle is a sustained modest positive delta. `throttle` itself is a `ControlInput` on `step()` and is invisible to the render layer.

- [ ] **Step 1: Write the failing test**

Create `src/render/wraith.test.ts`:

```typescript
// src/render/wraith.test.ts
import { describe, it, expect } from 'vitest';
import {
  initialWraithState, stepWraith, wraithVisuals, frayWeight,
  MAX_DISSOLVE, CHARGE_HALF_LIFE, RIM_MIN, RIM_MAX,
} from './wraith';

const FLAP_DELTA = 50;   // sim's flapImpulse
const FLAP_BURST = 0.9;  // playerBirdRenderer's wingbeat burst length
const DT = 1 / 60;

/** Advance `seconds` of glide (drag makes the speed delta negative). */
function glide(state = initialWraithState(), seconds = 1) {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = stepWraith(s, -0.4, DT);
  return s;
}

describe('stepWraith — effort raises solidity', () => {
  it('starts fully ghosted', () => {
    const s = initialWraithState();
    expect(s.solidity).toBe(0);
    expect(s.charge).toBe(0);
  });

  it('a single flap does NOT saturate solidity', () => {
    // If one flap pinned solidity to 1, ordinary cruising would hide the pass.
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    for (let i = 0; i < 10; i++) s = stepWraith(s, -0.4, DT); // let it settle in
    expect(s.solidity).toBeGreaterThan(0.05);
    expect(s.solidity).toBeLessThan(0.6);
  });

  it('sustained flapping reaches full solidity', () => {
    let s = initialWraithState();
    for (let beat = 0; beat < 8; beat++) {
      s = stepWraith(s, FLAP_DELTA, DT);            // the flap frame
      for (let i = 0; i < 12; i++) s = stepWraith(s, -0.4, DT); // 0.2s of coast
    }
    expect(s.solidity).toBeGreaterThan(0.9);
  });

  it('held throttle accumulates solidity more slowly than flapping', () => {
    let throttled = initialWraithState();
    for (let i = 0; i < 60; i++) throttled = stepWraith(throttled, 0.5, DT); // 1s of push
    const flapped = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    expect(throttled.solidity).toBeGreaterThan(0);
    expect(throttled.charge).toBeLessThan(flapped.charge);
  });

  it('materializes to ~95% of charge within 0.15s of a flap', () => {
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    const target = s.charge;
    for (let i = 0; i < Math.round(0.15 / DT); i++) s = stepWraith(s, -0.4, DT);
    expect(s.solidity).toBeGreaterThan(target * 0.85);
  });
});

describe('stepWraith — decay back to ghost', () => {
  it('ignores negative speed deltas (drag is not effort)', () => {
    const s = stepWraith(initialWraithState(), -50, DT);
    expect(s.charge).toBe(0);
  });

  it('decays toward the ghost floor over a long glide', () => {
    let s = initialWraithState();
    for (let beat = 0; beat < 8; beat++) s = stepWraith(s, FLAP_DELTA, DT);
    expect(glide(s, 8).solidity).toBeLessThan(0.05);
  });

  it('decays SLOWER than one wingbeat burst, so solidity cannot flicker mid-flap', () => {
    // Half-life must exceed FLAP_BURST or the bird strobes inside one animation.
    expect(CHARGE_HALF_LIFE).toBeGreaterThan(FLAP_BURST);
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    const peak = glide(s, 0.15).solidity;
    expect(glide(s, FLAP_BURST).solidity).toBeGreaterThan(peak * 0.4);
  });

  it('halves the charge over exactly one half-life', () => {
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    const start = s.charge;
    expect(glide(s, CHARGE_HALF_LIFE).charge).toBeCloseTo(start / 2, 2);
  });
});

describe('stepWraith — numerical safety', () => {
  it('is a no-op at dt = 0', () => {
    const before = glide(stepWraith(initialWraithState(), FLAP_DELTA, DT), 0.2);
    const after = stepWraith(before, 0, 0);
    expect(after.solidity).toBeCloseTo(before.solidity, 12);
    expect(after.charge).toBeCloseTo(before.charge, 12);
  });

  it('clamps solidity and charge into [0,1] under absurd input', () => {
    let s = initialWraithState();
    for (let i = 0; i < 200; i++) s = stepWraith(s, 1e6, DT);
    expect(s.charge).toBeLessThanOrEqual(1);
    expect(s.solidity).toBeLessThanOrEqual(1);
    expect(s.solidity).toBeGreaterThanOrEqual(0);
  });

  it('never produces NaN', () => {
    let s = initialWraithState();
    for (let i = 0; i < 500; i++) s = stepWraith(s, i % 30 === 0 ? FLAP_DELTA : -0.4, DT);
    expect(Number.isFinite(s.solidity)).toBe(true);
    expect(Number.isFinite(s.charge)).toBe(true);
  });
});

describe('wraithVisuals', () => {
  it('is maximally dissolved when fully ghosted', () => {
    expect(wraithVisuals(0).dissolve).toBeCloseTo(MAX_DISSOLVE, 6);
  });

  it('is not dissolved at all when fully material', () => {
    expect(wraithVisuals(1).dissolve).toBe(0);
  });

  it('never dissolves past the inner wing (aFray 0.35)', () => {
    // The shader front is `aFray - (1 - dissolve)`; erosion begins where
    // aFray > 1 - dissolve. Capping dissolve at 0.65 keeps the front outboard
    // of the wrist, so a body, inner wings, tail root and eyes always remain.
    expect(MAX_DISSOLVE).toBeLessThanOrEqual(0.65);
    expect(1 - wraithVisuals(0).dissolve).toBeGreaterThanOrEqual(0.35);
  });

  it('runs rim intensity OPPOSITE to solidity', () => {
    expect(wraithVisuals(0).rimIntensity).toBeCloseTo(RIM_MAX, 6);
    expect(wraithVisuals(1).rimIntensity).toBeCloseTo(RIM_MIN, 6);
  });

  it('keeps a rim floor so the bird stays legible against dusk fog', () => {
    expect(RIM_MIN).toBeGreaterThan(0);
    for (const s of [0, 0.25, 0.5, 0.75, 1]) {
      expect(wraithVisuals(s).rimIntensity).toBeGreaterThanOrEqual(RIM_MIN);
    }
  });
});

describe('frayWeight', () => {
  it('never frays the body', () => {
    expect(frayWeight('body', 0, 0)).toBe(0);
    expect(frayWeight('body', 2, 2)).toBe(0);
  });

  it('ramps the inner wing from the shoulder to the wrist', () => {
    expect(frayWeight('innerWing', 0, 0)).toBeCloseTo(0, 6);
    expect(frayWeight('innerWing', 1.5, 0)).toBeCloseTo(0.35, 6);
  });

  it('continues the outer wing from the wrist to the swept tip', () => {
    expect(frayWeight('outerWing', 0, 0)).toBeCloseTo(0.35, 6);
    expect(frayWeight('outerWing', 1.8, 0)).toBeCloseTo(1, 6);
  });

  it('is continuous across the wrist joint', () => {
    expect(frayWeight('outerWing', 0, 0)).toBeCloseTo(frayWeight('innerWing', 1.5, 0), 6);
  });

  it('ramps the tail from root to feather notches', () => {
    expect(frayWeight('tail', 0, 0)).toBeCloseTo(0, 6);
    expect(frayWeight('tail', 0, -1.38)).toBeCloseTo(1, 6);
  });

  it('clamps into [0,1] outside the authored extents', () => {
    expect(frayWeight('outerWing', 99, 0)).toBe(1);
    expect(frayWeight('innerWing', -99, 0)).toBe(0);
    expect(frayWeight('tail', 0, -99)).toBe(1);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/render/wraith.test.ts`
Expected: FAIL — `Failed to resolve import "./wraith"`.

- [ ] **Step 3: Write the implementation**

Create `src/render/wraith.ts`:

```typescript
// src/render/wraith.ts
// PURE wraith math — NO three.js import (runs in Vitest's node env).
// Maps flight state to the dissolve/rim parameters the wraith material reads.

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

// --- Tuning constants (playtest is expected to move these) ---

/** Solidity gained per unit of positive speed change. The sim's flapImpulse is
 *  50, so one flap charges ~0.35 — deliberately partial. */
export const EFFORT_GAIN = 0.007;

/** Seconds for the effort charge to halve. MUST stay above playerBirdRenderer's
 *  FLAP_BURST (0.9s), or solidity flickers inside a single wingbeat. */
export const CHARGE_HALF_LIFE = 1.75;

/** Attack time constant: solidity reaches ~95% of charge in ~3 * ATTACK_TAU,
 *  i.e. ~0.15s. Small enough to feel immediate, large enough not to pop. */
export const ATTACK_TAU = 0.05;

/** Ceiling on dissolve. The shader's erosion front is `aFray - (1 - dissolve)`,
 *  so 0.65 keeps the front outboard of the wrist (aFray 0.35): a body, two
 *  inner wings, a tail root and the eyes always survive. The legibility floor. */
export const MAX_DISSOLVE = 0.65;

/** Rim intensity when fully material / fully ghosted. RIM_MIN is a floor, not
 *  zero, so a dark bird stays legible against dusk's dark fog. */
export const RIM_MIN = 0.35;
export const RIM_MAX = 1.0;

// --- Where the bird frays ---

export type FrayPart = 'body' | 'innerWing' | 'outerWing' | 'tail';

/** Local-space extents the wing/tail shapes are authored in
 *  (see playerBirdRenderer's make*Geometry functions). */
const INNER_WING_SPAN = 1.5;  // shoulder x=0 -> wrist x=1.5
const OUTER_WING_SPAN = 1.8;  // wrist x=0 -> swept tip x=1.8
const TAIL_LENGTH = 1.38;     // root z=0 -> feather notches z=-1.38
const WRIST_FRAY = 0.35;      // fray weight at the wrist, shared by both panels

/**
 * Fray weight (0..1) for a vertex, from the local coordinates each part is
 * authored in. 0 never dissolves; 1 frays hardest. Continuous across the wrist
 * joint so the wing does not show a seam as it comes apart.
 */
export function frayWeight(part: FrayPart, x: number, z: number): number {
  switch (part) {
    case 'body':
      return 0;
    case 'innerWing':
      return clamp01(x / INNER_WING_SPAN) * WRIST_FRAY;
    case 'outerWing':
      return WRIST_FRAY + clamp01(x / OUTER_WING_SPAN) * (1 - WRIST_FRAY);
    case 'tail':
      return clamp01(-z / TAIL_LENGTH);
  }
}

// --- Solidity dynamics ---

export interface WraithState {
  /** Effort accumulator: jumps on exertion, bleeds away at CHARGE_HALF_LIFE. */
  charge: number;
  /** What the material actually reads; chases `charge` at ATTACK_TAU. */
  solidity: number;
}

export const initialWraithState = (): WraithState => ({ charge: 0, solidity: 0 });

/**
 * Advance the wraith one frame.
 *
 * `speedDelta` is the change in the player's speed since the last frame. Drag
 * continuously pulls speed toward minSpeed, so any POSITIVE delta is exertion:
 * a large jump is a flap, a small sustained one is held throttle. Negative
 * deltas are drag and contribute nothing.
 */
export function stepWraith(state: WraithState, speedDelta: number, dt: number): WraithState {
  if (dt <= 0) return state;

  const effort = speedDelta > 0 ? speedDelta * EFFORT_GAIN : 0;
  const decayed = state.charge * Math.pow(0.5, dt / CHARGE_HALF_LIFE);
  const charge = clamp01(decayed + effort);

  // Exponential approach — frame-rate independent, unlike a raw lerp factor.
  const k = 1 - Math.exp(-dt / ATTACK_TAU);
  const solidity = clamp01(state.solidity + (charge - state.solidity) * k);

  return { charge, solidity };
}

/** Map solidity to what the material needs. Dissolve and rim run opposite: the
 *  ghost is heavily dissolved and strongly rimmed; the material bird is neither. */
export function wraithVisuals(solidity: number): { dissolve: number; rimIntensity: number } {
  const s = clamp01(solidity);
  return {
    dissolve: MAX_DISSOLVE * (1 - s),
    rimIntensity: RIM_MIN + (RIM_MAX - RIM_MIN) * (1 - s),
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/render/wraith.test.ts`
Expected: PASS, 23 tests.

- [ ] **Step 5: Run the full suite and typecheck**

Run: `npm test && npm run typecheck`
Expected: 106 tests green (83 baseline + 23 new), typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/render/wraith.ts src/render/wraith.test.ts
git commit -m "feat(render): pure wraith math (solidity dynamics, fray weights)"
```

---

### Task 2: Per-mood rim colour (`environment/moods.ts`)

**Files:**
- Modify: `src/render/environment/moods.ts` (the `Mood` interface, all three presets, `lerpMood`)
- Test: `src/render/environment/moods.test.ts` (extend)

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `Mood.wraithRim: number` — a hex colour, live-crossfaded by `lerpMood`. Task 4 reads it as `env.environment.mood.wraithRim`.

This follows `flockTint` exactly — same shape, same place in the interface, same treatment in `lerpMood`. Because `Environment.mood` returns the *live interpolated* mood, the rim crossfades with no new machinery.

- [ ] **Step 1: Write the failing test**

Append to `src/render/environment/moods.test.ts`:

```typescript
describe('wraithRim', () => {
  it('is specified as a valid colour on every mood', () => {
    for (const m of MOODS) {
      expect(m.wraithRim).toBeGreaterThanOrEqual(0);
      expect(m.wraithRim).toBeLessThanOrEqual(0xffffff);
    }
  });

  it('sits above the mood fog in luminance so the dissolve edge separates', () => {
    // A rim darker than the haze it is seen against would sink into it.
    const lum = (hex: number) =>
      0.2126 * ((hex >> 16) & 0xff) + 0.7152 * ((hex >> 8) & 0xff) + 0.0722 * (hex & 0xff);
    for (const m of MOODS) expect(lum(m.wraithRim)).toBeGreaterThan(lum(m.fog.color));
  });

  it('is interpolated by lerpMood so it crossfades with the rest of the mood', () => {
    const a = MOODS[0], b = MOODS[2];
    expect(lerpMood(a, b, 0).wraithRim).toBe(a.wraithRim);
    expect(lerpMood(a, b, 1).wraithRim).toBe(b.wraithRim);
    expect(lerpMood(a, b, 0.5).wraithRim).toBe(lerpColor(a.wraithRim, b.wraithRim, 0.5));
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/render/environment/moods.test.ts`
Expected: FAIL — typecheck/runtime error, `m.wraithRim` is `undefined`.

- [ ] **Step 3: Add the field to the interface**

In `src/render/environment/moods.ts`, add to the `Mood` interface immediately after the `flockTint` line:

```typescript
  wraithRim: number; // player-bird rim + dissolve-edge colour; the mood's light on the wraith
```

- [ ] **Step 4: Add the field to all three presets**

Add one line to each preset, immediately after its `flockTint` line:

```typescript
    // dawn — rose, reading against the 0xb9a7c9 haze
    wraithRim: 0xffb7c8,
```

```typescript
    // golden — warm gold, continuous with the key light
    wraithRim: 0xffc070,
```

```typescript
    // dusk — hot ember against 0x6a4a72; the strongest contrast of the three
    wraithRim: 0xff8a5a,
```

- [ ] **Step 5: Add the field to `lerpMood`**

In `lerpMood`'s returned object, immediately after the `flockTint:` line:

```typescript
    wraithRim: lerpColor(a.wraithRim, b.wraithRim, k),
```

- [ ] **Step 6: Run the tests and typecheck**

Run: `npm test -- src/render/environment/moods.test.ts && npm run typecheck`
Expected: PASS. Typecheck clean — if any other construction of a `Mood` literal exists it will now fail to compile, which is the point.

- [ ] **Step 7: Run the full suite**

Run: `npm test`
Expected: 109 tests green (106 + 3 new).

- [ ] **Step 8: Commit**

```bash
git add src/render/environment/moods.ts src/render/environment/moods.test.ts
git commit -m "feat(render): per-mood wraithRim colour, crossfaded like flockTint"
```

---

### Task 3: The wraith material (`render/wraithMaterial.ts`)

**Files:**
- Create: `src/render/wraithMaterial.ts`

**Interfaces:**
- Consumes: nothing at runtime (Task 1's values are passed in by Task 4).
- Produces:
  - `interface WraithUniforms { uDissolve: { value: number }; uRimIntensity: { value: number }; uRimColor: { value: THREE.Color }; uTime: { value: number } }`
  - `function createWraithMaterial(opts: { color: number; emissive: number; doubleSide: boolean }): { material: THREE.MeshStandardMaterial; uniforms: WraithUniforms }`
  - `function setFrayAttribute(geom: THREE.BufferGeometry, part: FrayPart): void`

**No unit tests.** This file imports Three.js, so it cannot run in Vitest's node env — the project's convention (see `flightFeel.ts` / `moods.ts` headers) is that Three-importing modules are verified visually. The math it depends on is already tested in Task 1.

**Why `onBeforeCompile` and not a `ShaderMaterial`.** Everything in this world sits in linear fog reaching zero at 1300–1600u. Injection inherits three's fog, lighting and tone mapping; a hand-written `ShaderMaterial` would have to reimplement them and would get fog subtly wrong, which is exactly the thing that makes an object look pasted on.

**Why `discard` and not alpha blending.** Two overlapping wings plus a tail would fight over sort order with depth-write off, and the seams would flicker in frame constantly at a chase cam. `discard` has correct depth and needs no sorting; the hot edge band hides its aliasing and feeds the existing bloom composer.

- [ ] **Step 1: Write the material factory**

Create `src/render/wraithMaterial.ts`:

```typescript
// src/render/wraithMaterial.ts
import * as THREE from 'three';
import { frayWeight, type FrayPart } from './wraith';

/** Width of the glowing band before the discard threshold. Wider reads softer
 *  and blooms more; narrower reads like a sharper tear. */
const EDGE_WIDTH = 0.12;
/** Object-space frequency of the dissolve noise — how coarse the tatters are. */
const NOISE_SCALE = 3.5;
/** How fast the dissolve edge crawls (Hz-ish; deliberately slow and uneasy). */
const NOISE_DRIFT = 0.08;
/** Fresnel falloff exponent for the rim. Higher = tighter to the silhouette. */
const RIM_POWER = 3.0;

export interface WraithUniforms {
  uDissolve: { value: number };
  uRimIntensity: { value: number };
  uRimColor: { value: THREE.Color };
  uTime: { value: number };
}

/**
 * Write the `aFray` attribute (0..1, where this vertex sits on the
 * body→wingtip gradient) onto a geometry. Must be called before the geometry
 * is first rendered. Reads the geometry's own local coordinates, so it must be
 * called on the un-transformed shape.
 */
export function setFrayAttribute(geom: THREE.BufferGeometry, part: FrayPart): void {
  const pos = geom.getAttribute('position');
  const fray = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    fray[i] = frayWeight(part, pos.getX(i), pos.getZ(i));
  }
  geom.setAttribute('aFray', new THREE.BufferAttribute(fray, 1));
}

/**
 * A MeshStandardMaterial with the wraith dissolve + rim spliced into its
 * shader. Keeps three's fog, lighting and tone mapping intact.
 *
 * Returns the material and its uniforms — the caller writes the uniforms every
 * frame from `wraithVisuals()`.
 */
export function createWraithMaterial(opts: {
  color: number; emissive: number; doubleSide: boolean;
}): { material: THREE.MeshStandardMaterial; uniforms: WraithUniforms } {
  const uniforms: WraithUniforms = {
    uDissolve: { value: 0 },
    uRimIntensity: { value: 0 },
    uRimColor: { value: new THREE.Color(0xffffff) },
    uTime: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: opts.color,
    emissive: opts.emissive,
    emissiveIntensity: 0.6,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDissolve = uniforms.uDissolve;
    shader.uniforms.uRimIntensity = uniforms.uRimIntensity;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uTime = uniforms.uTime;

    // --- vertex: carry aFray and the object-space position to the fragment ---
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aFray;
         varying float vFray;
         varying vec3 vObjPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vFray = aFray;
         vObjPos = position;`
      );

    // --- fragment: dissolve (discard + hot edge) and the fresnel rim ---
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uDissolve;
         uniform float uRimIntensity;
         uniform vec3 uRimColor;
         uniform float uTime;
         varying float vFray;
         varying vec3 vObjPos;

         float wraithHash(vec3 p) {
           p = fract(p * 0.1031);
           p += dot(p, p.yzx + 33.33);
           return fract((p.x + p.y) * p.z);
         }

         float wraithNoise(vec3 p) {
           vec3 i = floor(p);
           vec3 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           float n000 = wraithHash(i);
           float n100 = wraithHash(i + vec3(1.0, 0.0, 0.0));
           float n010 = wraithHash(i + vec3(0.0, 1.0, 0.0));
           float n110 = wraithHash(i + vec3(1.0, 1.0, 0.0));
           float n001 = wraithHash(i + vec3(0.0, 0.0, 1.0));
           float n101 = wraithHash(i + vec3(1.0, 0.0, 1.0));
           float n011 = wraithHash(i + vec3(0.0, 1.0, 1.0));
           float n111 = wraithHash(i + vec3(1.0, 1.0, 1.0));
           return mix(
             mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
             f.z);
         }

         /** How far the erosion front has advanced at this fragment.
          *  The front sweeps inboard from the wingtips as uDissolve grows;
          *  where aFray <= 1 - uDissolve nothing erodes at all. */
         float wraithErosion() {
           return max(0.0, vFray - (1.0 - uDissolve));
         }`
      )
      // Discard as early as possible — before any lighting work is done.
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
         float wErosion = wraithErosion();
         // Object-space sampling: the pattern is locked to the bird, so it does
         // not swim across the surface as the bird flies.
         float wNoise = wraithNoise(vObjPos * ${NOISE_SCALE.toFixed(2)} + vec3(0.0, uTime * ${NOISE_DRIFT.toFixed(3)}, 0.0));
         if (wNoise < wErosion) discard;`
      )
      // Rim + burning edge, added to the lit result just before output.
      .replace(
        '#include <opaque_fragment>',
        `{
           vec3 wV = normalize(vViewPosition);
           float wFresnel = pow(1.0 - clamp(dot(normalize(normal), wV), 0.0, 1.0), ${RIM_POWER.toFixed(1)});
           outgoingLight += uRimColor * wFresnel * uRimIntensity;
           // The band just inside the discard threshold burns — this both hides
           // discard aliasing and feeds the bloom composer.
           float wEdge = 1.0 - smoothstep(wErosion, wErosion + ${EDGE_WIDTH.toFixed(2)}, wNoise);
           outgoingLight += uRimColor * wEdge * step(0.001, wErosion);
         }
         #include <opaque_fragment>`
      );
  };

  // Materials that differ only by onBeforeCompile source must not share a
  // cached program. Three keys the cache on this.
  material.customProgramCacheKey = () => 'wraith';

  return { material, uniforms };
}
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: clean.

- [ ] **Step 3: Run the full suite (nothing should regress)**

Run: `npm test`
Expected: 109 tests green. This file has no tests of its own by design.

- [ ] **Step 4: Commit**

```bash
git add src/render/wraithMaterial.ts
git commit -m "feat(render): wraith material — dissolve discard + burning edge + fresnel rim"
```

---

### Task 4: Wire the wraith into the bird and the loop

**Files:**
- Modify: `src/render/playerBirdRenderer.ts`
- Modify: `src/main.ts:175`

**Interfaces:**
- Consumes: `initialWraithState`, `stepWraith`, `wraithVisuals` from `./wraith`; `createWraithMaterial`, `setFrayAttribute` from `./wraithMaterial`; `Mood.wraithRim` from Task 2.
- Produces: `PlayerBirdRenderer.update(bird: PlayerBird, rimHex: number): void` — the only signature change in the pass.

- [ ] **Step 1: Import and add state in `playerBirdRenderer.ts`**

Add to the imports at the top:

```typescript
import { initialWraithState, stepWraith, wraithVisuals } from './wraith';
import { createWraithMaterial, setFrayAttribute, type WraithUniforms } from './wraithMaterial';
```

Add these fields to the class, next to `private flapT = FLAP_BURST;`:

```typescript
  private readonly uniforms: WraithUniforms[] = [];
  private wraith = initialWraithState();
  private elapsed = 0; // wall-clock seconds, drives the dissolve drift
```

- [ ] **Step 2: Swap the materials in the constructor**

Replace the `bodyMat` / `wingMat` / `beakMat` declarations with:

```typescript
    // Shadowy palette: near-black with a whisper of violet so the silhouette
    // still reads against dark terrain; feathers slightly warmer than body.
    const bodyW = createWraithMaterial({ color: 0x16121f, emissive: 0x0d0a16, doubleSide: false });
    const wingW = createWraithMaterial({ color: 0x1a1526, emissive: 0x0d0a16, doubleSide: true });
    // The beak takes the wraith material so it catches the rim, but its aFray
    // is 0 everywhere ('body'), so it never frays.
    const beakW = createWraithMaterial({ color: 0x3a3050, emissive: 0x0d0a16, doubleSide: false });
    const bodyMat = bodyW.material;
    const wingMat = wingW.material;
    const beakMat = beakW.material;
    this.uniforms.push(bodyW.uniforms, wingW.uniforms, beakW.uniforms);
    // Amber eyes stay MeshBasic and untouched — the constant identity anchor
    // that survives at every level of dissolve.
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
```

- [ ] **Step 3: Tag every geometry with its fray weight**

`setFrayAttribute` must be called on each geometry before first render. Add these calls immediately after each geometry is created.

After `bodyGeom.rotateX(Math.PI / 2);`:

```typescript
    setFrayAttribute(bodyGeom, 'body');
```

After the `head` mesh is created, and for the beak, add:

```typescript
    setFrayAttribute(head.geometry, 'body');
    setFrayAttribute(beak.geometry, 'body');
```

Replace the tail creation line with:

```typescript
    const tailGeom = makeTailGeometry();
    setFrayAttribute(tailGeom, 'tail');
    const tail = new THREE.Mesh(tailGeom, wingMat);
```

Replace the wing geometry creation lines with:

```typescript
    const innerGeom = makeInnerWingGeometry();
    const outerGeom = makeOuterWingGeometry();
    setFrayAttribute(innerGeom, 'innerWing');
    setFrayAttribute(outerGeom, 'outerWing');
```

- [ ] **Step 4: Drive the uniforms in `update`**

Change the signature:

```typescript
  update(bird: PlayerBird, rimHex: number): void {
```

The delta must be captured *before* `prevSpeed` is overwritten, so this replaces the existing flap-detect block wholesale rather than being inserted around it. Replace these three lines:

```typescript
    if (this.prevSpeed >= 0 && bird.speed - this.prevSpeed > FLAP_DETECT) this.flapT = 0;
    this.prevSpeed = bird.speed;
    this.flapT += dt;
```

with:

```typescript
    // A sudden speed jump is the sim's flap impulse — start a wingbeat burst.
    const speedDelta = this.prevSpeed >= 0 ? bird.speed - this.prevSpeed : 0;
    if (speedDelta > FLAP_DETECT) this.flapT = 0;
    this.prevSpeed = bird.speed;
    this.flapT += dt;

    // Effort solidifies: drag always pulls speed down, so a positive delta is
    // exertion — a big jump is a flap, a small sustained one is held throttle.
    this.elapsed += dt;
    this.wraith = stepWraith(this.wraith, speedDelta, dt);
    const { dissolve, rimIntensity } = wraithVisuals(this.wraith.solidity);
    for (const u of this.uniforms) {
      u.uDissolve.value = dissolve;
      u.uRimIntensity.value = rimIntensity;
      u.uRimColor.value.setHex(rimHex);
      u.uTime.value = this.elapsed;
    }
```

- [ ] **Step 5: Add the debug override for headless capture**

`?warmup=N` cannot reach the materialized end of the range, so the solid half would otherwise be unreviewable without a human. Add this field to the class:

```typescript
  /** `?solidity=0.0..1.0` pins solidity for headless capture (see the
   *  playtest-capture skill). NaN when absent, which means "simulate normally". */
  private readonly forcedSolidity =
    Number(new URLSearchParams(location.search).get('solidity') ?? NaN);
```

And in `update`, immediately after the `stepWraith` line:

```typescript
    const solidity = Number.isFinite(this.forcedSolidity)
      ? this.forcedSolidity
      : this.wraith.solidity;
```

Then change the destructuring line to use it:

```typescript
    const { dissolve, rimIntensity } = wraithVisuals(solidity);
```

- [ ] **Step 6: Pass the mood rim in `main.ts`**

At `src/main.ts:175`, change:

```typescript
    playerBirdRenderer.update(playerBird);
```

to:

```typescript
    playerBirdRenderer.update(playerBird, env.environment.mood.wraithRim);
```

- [ ] **Step 7: Typecheck and run the full suite**

Run: `npm run typecheck && npm test`
Expected: typecheck clean, 109 tests green. `src/sim/` untouched, so every determinism test still passes unchanged.

- [ ] **Step 8: Verify visually across all three moods and both states**

Run the dev server on its own port (the sarikatt project often holds 5173/5174):

```bash
npm run dev -- --port 5180 --strictPort
```

Using the `playtest-capture` skill, capture six frames — each mood at both ends of the range:

```
?warmup=600&solidity=0    # ghosted: wingtips and tail should have no fixed edge
?warmup=600&solidity=1    # material: a solid dark raptor, minimal rim
```

Cycle moods with `M`. Check each of:
- **Ghosted** — extremities break up; body, inner wings, tail root and both amber eyes always remain.
- **Material** — no visible erosion anywhere; the bird reads as a normally-lit dark raptor.
- **Dusk legibility** — the bird is still findable against `0x6a4a72` fog at `solidity=0`.
- **Bloom budget** — golden hour does NOT blow out. The beauty pass was tuned down (bloom 0.22/0.4/0.95, exposure 0.42) precisely because bright moods clipped, and this adds a hot emissive edge at centre frame. This is the most likely thing to need retuning.
- **Flat shading** — the dissolve edge reads against the faceted normals rather than fighting them.
- **God mode** — press `Esc`; the player bird is hidden there, so the God view must be pixel-identical to before this pass.

- [ ] **Step 9: Commit**

```bash
git add src/render/playerBirdRenderer.ts src/main.ts
git commit -m "feat(render): wire the wraith into the player bird and the flight loop"
```

---

### Task 5: Update the living docs

**Files:**
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/HANDOFF.md`

`CLAUDE.md` requires both to stay accurate to the code at all times: "If code and docs disagree, the docs are a bug."

- [ ] **Step 1: Update `ARCHITECTURE.md`**

Add `render/wraith.ts` and `render/wraithMaterial.ts` to the module map, noting `wraith.ts` is pure/no-Three like `flightFeel.ts` and `environment/moods.ts`. Update the testing-strategy test count from 83 to 109. Remove "bird-visual upgrades" from the Deferred list and add the newly deferred items: wingtip smoke trails, solidity reacting to flock proximity, flock-bird visual treatment.

- [ ] **Step 2: Update `HANDOFF.md`**

Rewrite "NEXT SESSION — START HERE" to say the wraith pass is BUILT and awaiting the interactive feel playtest (the attack/decay curve and whether the ghost↔material transition reads). Move the wraith pass from Roadmap into "Where things stand". Remove the ⚠️ note about the uncommitted eagle — it is committed as of this branch. Close the "Player-bird mesh/appearance distinctness" open question. Add tuning knobs: `wraith.ts` (`EFFORT_GAIN`, `CHARGE_HALF_LIFE`, `ATTACK_TAU`, `MAX_DISSOLVE`, `RIM_MIN`/`RIM_MAX`), `wraithMaterial.ts` (`EDGE_WIDTH`, `NOISE_SCALE`, `NOISE_DRIFT`, `RIM_POWER`), and per-mood `wraithRim`. Append a dated log entry.

- [ ] **Step 3: Commit**

```bash
git add docs/ARCHITECTURE.md docs/HANDOFF.md
git commit -m "docs: mark the wraith pass implemented; refresh handoff + architecture"
```

---

## Done when

- 109 tests green, typecheck clean, `src/sim/` untouched (`git diff main --stat -- src/sim/` is empty).
- All six mood × state captures reviewed; dusk legible, golden hour not blown out.
- God mode pixel-identical to `main`.
- **Human playtest gate:** the feel of the ghost↔material transition. The tuning constants are expected to move as a result — that is the point of naming them.
