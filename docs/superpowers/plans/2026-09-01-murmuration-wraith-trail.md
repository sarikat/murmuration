# Wraith Trail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the player bird's outer-wing geometry with a world-space particle wake, so the wing tapers out of existence and glowing motes continue its shape into the air.

**Architecture:** A pure, node-tested ring-buffer pool (`wraithTrail.ts`) owns particle state and math; a Three-only renderer (`wraithTrailRenderer.ts`) owns a `THREE.Points` with a small additive shader and samples the wing rig for emission. Particles are stored in render-space world coordinates and join the ADR-0014 floating-origin rebase. Mirrors the existing `wraith.ts` / `wraithMaterial.ts` pure/Three split.

**Tech Stack:** TypeScript 5.6 (strict) · Three.js 0.169.0 (pinned) · Vite 5.4 · Vitest 2.1 (node env)

**Spec:** `docs/superpowers/specs/2026-08-22-murmuration-wraith-trail-design.md`

## Global Constraints

- **`src/sim/` is untouched.** This is a render-only pass. `git diff main --stat -- src/sim/` must remain empty at every commit (ADR 0001). The one exception is *reading* `src/sim/rng.ts`, which is allowed — `src/render/` already imports from `src/sim/`.
- **Pure modules must not import Three.** `wraithTrail.ts` has no `import * as THREE`. This is what lets it run in Vitest's node env (`vitest.config.ts` sets `environment: 'node'`, `include: ['src/**/*.test.ts']`).
- **Three-importing modules get no unit tests.** `wraithTrailRenderer.ts` is verified by eye, per project convention.
- **No new dependencies.** Three 0.169.0 is pinned with a committed lockfile.
- **Reuse `mulberry32` from `src/sim/rng.ts`.** Do not write a second PRNG.
- **Headless capture cannot verify this feature.** It loses the player bird entirely and advances a nondeterministic number of frames. Do not attempt A/B capture; the acceptance gate is a human playtest with the HUD `solidity` readout.
- Test count is **110 before this plan**, 134 after Task 1, 135 after Task 4.

---

### Task 1: Pure trail pool and math

**Files:**
- Create: `src/render/wraithTrail.ts`
- Test: `src/render/wraithTrail.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `MAX_PARTICLES`, `EMIT_RATE_MAX`, `PARTICLE_LIFE`, `MAX_SPAWN_PER_STEP`, `FADE_IN`, `DRAG_TAU`, `BUOYANCY`, `SIZE_BIRTH`, `SIZE_DEATH`, `BIRTH_VEL_FRACTION`, `SCATTER`, `TrailPool`, `createTrailPool()`, `emissionRate(solidity, speedRatio)`, `spawnCount(pool, rate, dt)`, `spawnParticle(pool, x, y, z, vx, vy, vz, life)`, `sampleEmission(pool, ax, ay, az, bx, by, bz, vx, vy, vz, count, rand)`, `LIFE_JITTER_MIN`, `LIFE_JITTER_RANGE`, `integrateTrail(pool, dt)`, `particleAlpha(age, life)`, `particleSize(age, life)`, `applyTrailOffset(pool, dx, dz)`, `clearTrail(pool)`, `countAlive(pool)`.

- [ ] **Step 1: Write the failing test**

Create `src/render/wraithTrail.test.ts`:

```typescript
// src/render/wraithTrail.test.ts
import { describe, it, expect } from 'vitest';
import { mulberry32 } from '../sim/rng';
import {
  createTrailPool, emissionRate, spawnCount, spawnParticle, sampleEmission,
  integrateTrail, particleAlpha, particleSize, applyTrailOffset, clearTrail, countAlive,
  MAX_PARTICLES, EMIT_RATE_MAX, PARTICLE_LIFE, MAX_SPAWN_PER_STEP,
  SIZE_BIRTH, SIZE_DEATH, BIRTH_VEL_FRACTION,
} from './wraithTrail';

const DT = 1 / 60;

/** Spawn one particle at the origin with no velocity and the default life. */
function spawnOne(pool: ReturnType<typeof createTrailPool>, life = PARTICLE_LIFE) {
  spawnParticle(pool, 1, 2, 3, 0, 0, 0, life);
}

describe('emissionRate', () => {
  it('is zero when the bird is fully material', () => {
    expect(emissionRate(1, 1)).toBe(0);
  });

  it('is maximal when fully ghosted at cruise speed', () => {
    expect(emissionRate(0, 1)).toBeCloseTo(EMIT_RATE_MAX, 6);
  });

  it('scales down with airspeed — a hovering ghost barely smokes', () => {
    expect(emissionRate(0, 0.25)).toBeCloseTo(EMIT_RATE_MAX * 0.25, 6);
  });

  it('clamps a speed ratio above cruise so diving cannot flood the pool', () => {
    expect(emissionRate(0, 5)).toBeCloseTo(EMIT_RATE_MAX, 6);
  });
});

describe('spawnCount — fractional emission accounting', () => {
  it('still emits when the rate is under one particle per frame', () => {
    // 30/s at 60fps is 0.5 per frame. Without a fractional carry this floors
    // to 0 every single frame and the trail never appears at low rates.
    const pool = createTrailPool();
    let total = 0;
    for (let i = 0; i < 60; i++) total += spawnCount(pool, 30, DT);
    expect(total).toBe(30);
  });

  it('caps a single absurd dt so a tab-stall cannot spiral', () => {
    const pool = createTrailPool();
    expect(spawnCount(pool, EMIT_RATE_MAX, 30)).toBe(MAX_SPAWN_PER_STEP);
    // The carry is dropped, not banked, or the next frame spikes too.
    expect(pool.pending).toBe(0);
  });

  it('emits nothing at rate zero', () => {
    const pool = createTrailPool();
    expect(spawnCount(pool, 0, DT)).toBe(0);
  });
});

describe('ring buffer', () => {
  it('starts empty', () => {
    expect(countAlive(createTrailPool())).toBe(0);
  });

  it('overwrites the oldest slot instead of growing the arrays', () => {
    const pool = createTrailPool();
    for (let i = 0; i < MAX_PARTICLES + 50; i++) spawnOne(pool);
    expect(pool.x.length).toBe(MAX_PARTICLES);
    expect(countAlive(pool)).toBe(MAX_PARTICLES);
  });

  it('clearTrail kills every particle and resets the carry', () => {
    const pool = createTrailPool();
    for (let i = 0; i < 100; i++) spawnOne(pool);
    spawnCount(pool, 30, DT);
    clearTrail(pool);
    expect(countAlive(pool)).toBe(0);
    expect(pool.pending).toBe(0);
  });
});

describe('sampleEmission', () => {
  it('spawns exactly the count asked for', () => {
    const pool = createTrailPool();
    sampleEmission(pool, 0, 0, 0, 10, 0, 0, 0, 0, 0, 7, mulberry32(1));
    expect(countAlive(pool)).toBe(7);
  });

  it('lands every mote on the wrist-to-tip segment', () => {
    const pool = createTrailPool();
    sampleEmission(pool, 0, 5, 0, 10, 5, 0, 0, 0, 0, 200, mulberry32(2));
    for (let i = 0; i < 200; i++) {
      expect(pool.x[i]).toBeGreaterThanOrEqual(0);
      expect(pool.x[i]).toBeLessThanOrEqual(10);
      expect(pool.y[i]).toBeCloseTo(5, 4);
    }
  });

  it('births motes slower than the bird, so the bird outruns its own wake', () => {
    const pool = createTrailPool();
    // rand pinned at 0.5 zeroes the scatter term, isolating the fraction.
    sampleEmission(pool, 0, 0, 0, 1, 0, 0, 100, 0, 0, 1, () => 0.5);
    expect(pool.vx[0]).toBeCloseTo(100 * BIRTH_VEL_FRACTION, 4);
    expect(pool.vx[0]).toBeLessThan(100);
  });
});

describe('integrateTrail', () => {
  it('retires a particle once its age reaches its life', () => {
    const pool = createTrailPool();
    spawnOne(pool, 0.5);
    expect(countAlive(pool)).toBe(1);
    for (let i = 0; i < Math.ceil(0.5 / DT) + 1; i++) integrateTrail(pool, DT);
    expect(countAlive(pool)).toBe(0);
  });

  it('carries a moving particle along its velocity', () => {
    const pool = createTrailPool();
    spawnParticle(pool, 0, 0, 0, 10, 0, 0, PARTICLE_LIFE);
    integrateTrail(pool, 0.1);
    expect(pool.x[0]).toBeGreaterThan(0.5);
  });

  it('lifts a still particle — motes rise as they slow', () => {
    const pool = createTrailPool();
    spawnParticle(pool, 0, 0, 0, 0, 0, 0, PARTICLE_LIFE);
    for (let i = 0; i < 30; i++) integrateTrail(pool, DT);
    expect(pool.y[0]).toBeGreaterThan(0);
  });

  it('is a no-op at dt = 0', () => {
    const pool = createTrailPool();
    spawnParticle(pool, 0, 0, 0, 10, 0, 0, PARTICLE_LIFE);
    integrateTrail(pool, 0);
    expect(pool.x[0]).toBe(0);
    expect(pool.age[0]).toBe(0);
    // ...and a negative dt must not run time backwards either.
    integrateTrail(pool, -1);
    expect(pool.age[0]).toBe(0);
  });

  it('never produces NaN under absurd input', () => {
    const pool = createTrailPool();
    spawnParticle(pool, 0, 0, 0, 1e6, -1e6, 1e6, PARTICLE_LIFE);
    for (let i = 0; i < 200; i++) integrateTrail(pool, DT);
    expect(Number.isFinite(pool.x[0])).toBe(true);
    expect(Number.isFinite(pool.y[0])).toBe(true);
    expect(Number.isFinite(pool.z[0])).toBe(true);
  });
});

describe('curves', () => {
  it('alpha is zero at both ends so motes never pop in or out', () => {
    expect(particleAlpha(0, PARTICLE_LIFE)).toBe(0);
    expect(particleAlpha(PARTICLE_LIFE, PARTICLE_LIFE)).toBe(0);
  });

  it('alpha is positive in between and never exceeds 1', () => {
    for (const u of [0.05, 0.2, 0.5, 0.8, 0.95]) {
      const a = particleAlpha(u * PARTICLE_LIFE, PARTICLE_LIFE);
      expect(a).toBeGreaterThan(0);
      expect(a).toBeLessThanOrEqual(1);
    }
  });

  it('size grows monotonically — smoke expands as it disperses', () => {
    expect(particleSize(0, PARTICLE_LIFE)).toBeCloseTo(SIZE_BIRTH, 6);
    expect(particleSize(PARTICLE_LIFE, PARTICLE_LIFE)).toBeCloseTo(SIZE_DEATH, 6);
    expect(particleSize(0.5, PARTICLE_LIFE)).toBeGreaterThan(particleSize(0.2, PARTICLE_LIFE));
  });

  it('a zero-life particle is invisible rather than NaN', () => {
    expect(particleAlpha(0, 0)).toBe(0);
  });
});

describe('applyTrailOffset — ADR 0014 floating origin', () => {
  it('shifts live particles by exactly -dx / -dz and leaves y alone', () => {
    const pool = createTrailPool();
    spawnParticle(pool, 100, 50, 200, 0, 0, 0, PARTICLE_LIFE);
    applyTrailOffset(pool, 1280, -2560);
    expect(pool.x[0]).toBeCloseTo(100 - 1280, 3);
    expect(pool.y[0]).toBeCloseTo(50, 6);
    expect(pool.z[0]).toBeCloseTo(200 + 2560, 3);
  });

  it('does not disturb ages, so the rebase cannot change the wake length', () => {
    const pool = createTrailPool();
    spawnOne(pool);
    integrateTrail(pool, 0.4);
    const age = pool.age[0];
    applyTrailOffset(pool, 1280, 1280);
    expect(pool.age[0]).toBe(age);
    expect(countAlive(pool)).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/render/wraithTrail.test.ts`
Expected: FAIL — `Failed to resolve import "./wraithTrail"`.

- [ ] **Step 3: Write the implementation**

Create `src/render/wraithTrail.ts`:

```typescript
// src/render/wraithTrail.ts
// PURE trail math — NO three.js import (runs in Vitest's node env).
// Owns the particle pool: emission accounting, integration, and the curves the
// renderer feeds to its attributes. World coordinates here are RENDER-space,
// so this pool joins the ADR-0014 floating-origin rebase via applyTrailOffset.

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

// --- Budget ---

/** Fixed pool size. At EMIT_RATE_MAX per wing over PARTICLE_LIFE the steady
 *  state is ~780 alive, so this leaves headroom without reallocating. */
export const MAX_PARTICLES = 1024;
/** Particles per second per wing at full ghost and cruise speed. */
export const EMIT_RATE_MAX = 260;
/** Base seconds a mote lives (the renderer jitters this per particle). */
export const PARTICLE_LIFE = 1.5;
/** Ceiling on spawns in one call, so a long tab-stall cannot spiral. */
export const MAX_SPAWN_PER_STEP = 64;

// --- Curves ---

/** Fraction of life spent brightening. ~90ms at PARTICLE_LIFE. */
export const FADE_IN = 0.06;
export const SIZE_BIRTH = 0.5;
export const SIZE_DEATH = 2.2;

// --- Integration ---

/** Seconds for a mote's velocity to fall to 1/e. */
export const DRAG_TAU = 0.5;
/** Upward acceleration (u/s^2) — motes rise as they slow. */
export const BUOYANCY = 0.6;
/** Fraction of the bird's velocity a mote is born with. Below 1 so the bird
 *  visibly outruns its own wake, which is the whole point of a world-space
 *  trail rather than an attached veil. */
export const BIRTH_VEL_FRACTION = 0.35;
/** Random velocity scatter (u/s) added at birth, so the wake has body. */
export const SCATTER = 2.5;

/**
 * Parallel arrays, ring-buffered. A particle is alive iff `age < life`; dead
 * slots are simply rendered at alpha 0 rather than compacted out, which keeps
 * the draw call a single fixed-size buffer.
 */
export interface TrailPool {
  x: Float32Array; y: Float32Array; z: Float32Array;
  vx: Float32Array; vy: Float32Array; vz: Float32Array;
  age: Float32Array; life: Float32Array;
  /** Next slot to write. Wraps, overwriting the oldest particle. */
  head: number;
  /** Fractional emission carry — see spawnCount. */
  pending: number;
}

export function createTrailPool(): TrailPool {
  const f = () => new Float32Array(MAX_PARTICLES);
  // age and life both start at 0, so `age < life` is false: all slots dead.
  return { x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), age: f(), life: f(), head: 0, pending: 0 };
}

/** Particles per second per wing. Zero when material; scales with airspeed. */
export function emissionRate(solidity: number, speedRatio: number): number {
  return EMIT_RATE_MAX * (1 - clamp01(solidity)) * clamp01(speedRatio);
}

/**
 * How many particles to spawn this frame, carrying the fraction forward.
 * Without the carry, any rate below one particle per frame floors to zero
 * every frame and the trail never appears at all.
 */
export function spawnCount(pool: TrailPool, rate: number, dt: number): number {
  if (dt <= 0 || rate <= 0) return 0;
  pool.pending += rate * dt;
  let n = Math.floor(pool.pending);
  if (n > MAX_SPAWN_PER_STEP) {
    // Drop the backlog rather than banking it, or the next frame spikes too.
    n = MAX_SPAWN_PER_STEP;
    pool.pending = 0;
  } else {
    pool.pending -= n;
  }
  return n;
}

/** Life jitter: each mote lives PARTICLE_LIFE * [MIN, MIN + RANGE]. */
export const LIFE_JITTER_MIN = 0.7;
export const LIFE_JITTER_RANGE = 0.6;

export function spawnParticle(
  pool: TrailPool,
  x: number, y: number, z: number,
  vx: number, vy: number, vz: number,
  life: number,
): void {
  const i = pool.head;
  pool.head = (pool.head + 1) % MAX_PARTICLES;
  pool.x[i] = x; pool.y[i] = y; pool.z[i] = z;
  pool.vx[i] = vx; pool.vy[i] = vy; pool.vz[i] = vz;
  pool.age[i] = 0; pool.life[i] = life;
}

/**
 * Spawn `count` motes uniformly along the segment (ax,ay,az)->(bx,by,bz),
 * born with a fraction of the bird's velocity plus scatter.
 *
 * `rand` is injected rather than calling Math.random: it is what makes
 * emission unit-testable, and it keeps the trail off the global RNG state.
 * Pass mulberry32 from src/sim/rng.ts.
 */
export function sampleEmission(
  pool: TrailPool,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  vx: number, vy: number, vz: number,
  count: number,
  rand: () => number,
): void {
  for (let k = 0; k < count; k++) {
    const t = rand();
    const life = PARTICLE_LIFE * (LIFE_JITTER_MIN + LIFE_JITTER_RANGE * rand());
    spawnParticle(
      pool,
      ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t,
      vx * BIRTH_VEL_FRACTION + (rand() - 0.5) * SCATTER,
      vy * BIRTH_VEL_FRACTION + (rand() - 0.5) * SCATTER,
      vz * BIRTH_VEL_FRACTION + (rand() - 0.5) * SCATTER,
      life,
    );
  }
}

export function integrateTrail(pool: TrailPool, dt: number): void {
  if (dt <= 0) return;
  const damp = Math.exp(-dt / DRAG_TAU);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (pool.age[i] >= pool.life[i]) continue;
    pool.vx[i] *= damp; pool.vy[i] *= damp; pool.vz[i] *= damp;
    pool.vy[i] += BUOYANCY * dt;
    pool.x[i] += pool.vx[i] * dt;
    pool.y[i] += pool.vy[i] * dt;
    pool.z[i] += pool.vz[i] * dt;
    pool.age[i] += dt;
  }
}

/** Brighten fast, fall off quadratically. Zero at both ends so nothing pops. */
export function particleAlpha(age: number, life: number): number {
  if (life <= 0) return 0;
  const u = age / life;
  if (u <= 0 || u >= 1) return 0;
  const fade = u < FADE_IN ? u / FADE_IN : 1;
  const tail = 1 - u;
  return fade * tail * tail;
}

export function particleSize(age: number, life: number): number {
  if (life <= 0) return SIZE_BIRTH;
  return SIZE_BIRTH + (SIZE_DEATH - SIZE_BIRTH) * clamp01(age / life);
}

/**
 * Join the floating-origin rebase (ADR 0014). Shifts every slot — including
 * dead ones, which is harmless and keeps the loop branch-free. Ages are
 * untouched: a frame change must not shorten the wake.
 */
export function applyTrailOffset(pool: TrailPool, dx: number, dz: number): void {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    pool.x[i] -= dx;
    pool.z[i] -= dz;
  }
}

/** Kill every particle. Used on god<->fly transitions so a stale wake does
 *  not reappear hanging where the bird used to be. */
export function clearTrail(pool: TrailPool): void {
  pool.age.fill(0);
  pool.life.fill(0);
  pool.pending = 0;
}

export function countAlive(pool: TrailPool): number {
  let n = 0;
  for (let i = 0; i < MAX_PARTICLES; i++) if (pool.age[i] < pool.life[i]) n++;
  return n;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/sarika/Code/personal/murmuration && npx vitest run src/render/wraithTrail.test.ts && npx tsc --noEmit`
Expected: 24 passed, typecheck silent.

- [ ] **Step 5: Verify the sim is untouched**

Run: `cd /Users/sarika/Code/personal/murmuration && git diff main --stat -- src/sim/`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
cd /Users/sarika/Code/personal/murmuration
git add src/render/wraithTrail.ts src/render/wraithTrail.test.ts
git commit -m "feat(render): pure wraith trail pool — ring buffer, emission, curves"
```

---

### Task 2: Expose the wing emitter line

**Files:**
- Modify: `src/render/wraith.ts` (export `OUTER_WING_SPAN`)
- Modify: `src/render/playerBirdRenderer.ts` (add `emitterSegments`, update matrices)

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `OUTER_WING_SPAN` exported from `./wraith`; `PlayerBirdRenderer.emitterSegments: readonly (readonly [THREE.Vector3, THREE.Vector3])[]` — two world-space `[wrist, tip]` segments, right wing then left, valid only after `update()` has run this frame.

- [ ] **Step 1: Export the span constant**

In `src/render/wraith.ts`, the wing extents are currently module-private. Change the outer-wing line from:

```typescript
const OUTER_WING_SPAN = 1.8;  // wrist x=0 -> swept tip x=1.8
```

to:

```typescript
/** Exported so the trail renderer can sample the emitter line from wrist to
 *  swept tip in the same local space the fray weights are authored in. */
export const OUTER_WING_SPAN = 1.8;  // wrist x=0 -> swept tip x=1.8
```

- [ ] **Step 2: Add the segment buffers to the renderer**

In `src/render/playerBirdRenderer.ts`, extend the import on line 3:

```typescript
import { initialWraithState, stepWraith, wraithVisuals, OUTER_WING_SPAN } from './wraith';
```

Then add these fields next to the existing `private wraith = initialWraithState();`:

```typescript
  /** Reused so the per-frame emitter sampling allocates nothing. */
  private readonly segs: [THREE.Vector3, THREE.Vector3][] = [
    [new THREE.Vector3(), new THREE.Vector3()],
    [new THREE.Vector3(), new THREE.Vector3()],
  ];

  /** World-space [wrist, tip] for each outer wing panel — the wraith trail's
   *  emitter line. Right wing first, then left. Valid only after update() has
   *  run this frame. */
  get emitterSegments(): readonly (readonly [THREE.Vector3, THREE.Vector3])[] {
    return this.segs;
  }
```

- [ ] **Step 3: Sample the rig at the end of update()**

In `update()`, immediately after the four rotation assignments that currently end the method (`this.leftWrist.rotation.z = wristAngle;`), append:

```typescript
    // Emission samples the rig, so the matrices must reflect the rotations
    // just written — otherwise the wake is born one frame behind the wing.
    // localToWorld walks the whole chain, so the left wing's mirror group
    // (scale.x = -1) and the root's scale 1.5 both handle themselves.
    this.root.updateMatrixWorld(true);
    this.segs[0][0].set(0, 0, 0);
    this.rightWrist.localToWorld(this.segs[0][0]);
    this.segs[0][1].set(OUTER_WING_SPAN, 0, 0);
    this.rightWrist.localToWorld(this.segs[0][1]);
    this.segs[1][0].set(0, 0, 0);
    this.leftWrist.localToWorld(this.segs[1][0]);
    this.segs[1][1].set(OUTER_WING_SPAN, 0, 0);
    this.leftWrist.localToWorld(this.segs[1][1]);
```

- [ ] **Step 4: Verify the existing suite still passes**

Run: `cd /Users/sarika/Code/personal/murmuration && npx tsc --noEmit && npx vitest run`
Expected: typecheck silent, 134 passed. (`wraith.test.ts` imports from `./wraith`; adding an export cannot break it.)

- [ ] **Step 5: Commit**

```bash
cd /Users/sarika/Code/personal/murmuration
git add src/render/wraith.ts src/render/playerBirdRenderer.ts
git commit -m "feat(render): expose the outer-wing emitter line for the trail"
```

---

### Task 3: The trail renderer, wired into the frame loop

**Files:**
- Create: `src/render/wraithTrailRenderer.ts`
- Modify: `src/main.ts` (construct, per-frame update, rebase, mode-change flush)

**Interfaces:**
- Consumes: everything Task 1 produces; `PlayerBirdRenderer.emitterSegments` and `.solidity` from Task 2.
- Produces: `TrailEmitterFrame` interface; `WraithTrailRenderer` class with `update(frame: TrailEmitterFrame | null, rimHex: number): void`, `applyOffset(dx: number, dz: number): void`, `clear(): void`.

- [ ] **Step 1: Write the renderer**

Create `src/render/wraithTrailRenderer.ts`:

```typescript
// src/render/wraithTrailRenderer.ts
import * as THREE from 'three';
import { mulberry32 } from '../sim/rng';
import {
  createTrailPool, emissionRate, spawnCount, sampleEmission, integrateTrail,
  particleAlpha, particleSize, applyTrailOffset, clearTrail,
  MAX_PARTICLES,
  type TrailPool,
} from './wraithTrail';

/** Everything the trail needs from the bird for one frame. */
export interface TrailEmitterFrame {
  /** World-space [wrist, tip] per outer wing panel. */
  segments: readonly (readonly [THREE.Vector3, THREE.Vector3])[];
  /** The bird's world velocity. */
  vel: { x: number; y: number; z: number };
  /** 0 ghost, 1 material. */
  solidity: number;
  /** speed / cruiseSpeed. */
  speedRatio: number;
}

/** Screen-space point size scale; tuned against the 42u chase distance. */
const POINT_SCALE = 260;

/**
 * The wraith's wake: glowing motes shed from the outer wings, left behind in
 * world space so the bird outruns them.
 *
 * Additive, depth-tested but not depth-written, so it needs no back-to-front
 * sort and cannot flicker against the wings — the same reasoning that made the
 * dissolve use `discard` rather than alpha (ADR 0015). Deliberately NOT built
 * with onBeforeCompile: additive light has no sensible fog term (fog blends
 * toward a colour; additive must attenuate toward zero), and the wake lives
 * within ~100u of the camera against fog that reaches zero at 1300-1600u.
 */
export class WraithTrailRenderer {
  private readonly pool: TrailPool = createTrailPool();
  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly alphas = new Float32Array(MAX_PARTICLES);
  private readonly sizes = new Float32Array(MAX_PARTICLES);
  private readonly geom = new THREE.BufferGeometry();
  private readonly points: THREE.Points;
  private readonly uColor = { value: new THREE.Color(0xffffff) };
  private readonly rand = mulberry32(0x5eed17);
  private lastTime = -1;

  constructor(scene: THREE.Scene) {
    this.geom.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geom.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.geom.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: { uColor: this.uColor },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      vertexShader: `
        attribute float aAlpha;
        attribute float aSize;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // Standard size attenuation, clamped so a mote passing the near
          // plane cannot fill the screen.
          gl_PointSize = clamp(aSize * (${POINT_SCALE.toFixed(1)} / -mv.z), 1.0, 64.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          // Round, soft-edged mote from the point sprite's own coords.
          vec2 d = gl_PointCoord - vec2(0.5);
          float r2 = dot(d, d);
          if (r2 > 0.25) discard;
          float soft = 1.0 - smoothstep(0.0, 0.25, r2);
          gl_FragColor = vec4(uColor, vAlpha * soft);
        }`,
    });

    this.points = new THREE.Points(this.geom, material);
    // Positions change every frame, so a bounding sphere would always be
    // stale and the wake would vanish at the screen edge.
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  /** Pass `null` to keep integrating without emitting (god mode). */
  update(frame: TrailEmitterFrame | null, rimHex: number): void {
    // Wall-clock, like playerBirdRenderer — this is render-only motion.
    const now = performance.now() / 1000;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, now - this.lastTime);
    this.lastTime = now;

    if (frame && frame.segments.length > 0) {
      const rate = emissionRate(frame.solidity, frame.speedRatio) * frame.segments.length;
      const n = spawnCount(this.pool, rate, dt);
      // Split the frame's spawns evenly across the wings, remainder to the
      // first. Sampling itself lives in the pure module so it stays tested.
      const per = Math.floor(n / frame.segments.length);
      for (let w = 0; w < frame.segments.length; w++) {
        const count = per + (w === 0 ? n % frame.segments.length : 0);
        if (count === 0) continue;
        const seg = frame.segments[w];
        sampleEmission(
          this.pool,
          seg[0].x, seg[0].y, seg[0].z,
          seg[1].x, seg[1].y, seg[1].z,
          frame.vel.x, frame.vel.y, frame.vel.z,
          count, this.rand,
        );
      }
    }

    integrateTrail(this.pool, dt);

    const p = this.pool;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.positions[i * 3] = p.x[i];
      this.positions[i * 3 + 1] = p.y[i];
      this.positions[i * 3 + 2] = p.z[i];
      this.alphas[i] = particleAlpha(p.age[i], p.life[i]);
      this.sizes[i] = particleSize(p.age[i], p.life[i]);
    }
    this.geom.getAttribute('position').needsUpdate = true;
    this.geom.getAttribute('aAlpha').needsUpdate = true;
    this.geom.getAttribute('aSize').needsUpdate = true;
    this.uColor.value.setHex(rimHex);
  }

  /** Join the floating-origin rebase (ADR 0014). */
  applyOffset(dx: number, dz: number): void {
    applyTrailOffset(this.pool, dx, dz);
  }

  clear(): void {
    clearTrail(this.pool);
  }
}
```

- [ ] **Step 2: Construct it in main.ts**

In `src/main.ts`, add to the imports next to the `PlayerBirdRenderer` import on line 14:

```typescript
import { WraithTrailRenderer } from './render/wraithTrailRenderer';
```

Immediately after `playerBirdRenderer.setVisible(false);` (line 55), add:

```typescript
const wraithTrail = new WraithTrailRenderer(env.scene);
```

- [ ] **Step 3: Flush the wake on mode changes**

In the `ModeManager` callback, add `wraithTrail.clear();` to **both** branches — after `playerBirdRenderer.setVisible(true);` and after `playerBirdRenderer.setVisible(false);`. Without this, entering god mode, flying elsewhere and returning shows a stale wake hanging where the bird used to be.

- [ ] **Step 4: Join the rebase**

In `maybeRebase()`, add a line directly after `env.environment.applyOffset(dx, dz);`:

```typescript
  wraithTrail.applyOffset(dx, dz);
```

- [ ] **Step 5: Drive it from the frame loop**

Replace the fly/god block in the frame loop with:

```typescript
  if (modeManager.mode === 'fly') {
    // In fly mode the influence rides the player bird; don't draw the red
    // predator sphere on top of them (it's the God-mode drag cursor).
    predR.setVisible(false);
    playerBirdRenderer.update(playerBird, env.environment.mood.wraithRim);
    wraithTrail.update({
      segments: playerBirdRenderer.emitterSegments,
      vel: playerBird.vel,
      solidity: playerBirdRenderer.solidity,
      speedRatio: playerBird.speed / playerBird.cfg.cruiseSpeed,
    }, env.environment.mood.wraithRim);
  } else {
    predR.update(influence);
    god.update();
    // Keep integrating with no emission, so any motes still in the air finish
    // their lives instead of freezing.
    wraithTrail.update(null, env.environment.mood.wraithRim);
  }
```

- [ ] **Step 6: Verify**

Run: `cd /Users/sarika/Code/personal/murmuration && npx tsc --noEmit && npx vitest run && git diff main --stat -- src/sim/`
Expected: typecheck silent, 134 passed, no sim diff.

- [ ] **Step 7: Commit**

```bash
cd /Users/sarika/Code/personal/murmuration
git add src/render/wraithTrailRenderer.ts src/main.ts
git commit -m "feat(render): world-space wraith trail — additive motes shed from the wings"
```

---

### Task 4: Let the outer wing end in smoke

**Files:**
- Modify: `src/render/wraith.ts` (`MAX_DISSOLVE` 0.92 -> 1.0)
- Test: `src/render/wraith.test.ts` (one new assertion)

**Interfaces:**
- Consumes: nothing new.
- Produces: no signature changes.

This comes **after** Task 3 deliberately. Raising the cap before the particles exist leaves a frame of the build where the wingtip is simply missing with nothing in its place.

- [ ] **Step 1: Write the failing test**

Add to the `describe('wraithVisuals', ...)` block in `src/render/wraith.test.ts`:

```typescript
  it('erases the outer wingtip entirely, so smoke can continue it', () => {
    // The shader front is `aFray - (1 - dissolve)` and the discard test is
    // `noise < front` on noise in [0,1]. At the swept tip aFray is 1, so the
    // front must reach 1 for the panel to vanish rather than just thin out —
    // that is what lets the particle wake take over from the geometry.
    const front = (aFray: number) => Math.max(0, aFray - (1 - wraithVisuals(0).dissolve));
    expect(front(frayWeight('outerWing', 1.8, 0))).toBeCloseTo(1, 6);
    // The wrist is only partly eroded, so the wing tapers rather than snapping.
    expect(front(frayWeight('outerWing', 0, 0))).toBeCloseTo(0.35, 6);
    // The body core still cannot erode at all — the legibility floor.
    expect(front(frayWeight('body', 0, 0))).toBe(0);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/sarika/Code/personal/murmuration && npx vitest run src/render/wraith.test.ts`
Expected: FAIL — `expected 0.92 to be close to 1`.

- [ ] **Step 3: Raise the cap**

In `src/render/wraith.ts`, replace the `MAX_DISSOLVE` declaration and its doc comment with:

```typescript
/** Ceiling on dissolve. The shader's erosion front is `aFray - (1 - dissolve)`,
 *  so this is where the front stops.
 *
 *  At 1.0 the front is exactly `aFray`: the outer wing goes from 35% eroded at
 *  the wrist to COMPLETELY gone at the swept tip, so the panel tapers out of
 *  existence right where the particle wake takes over from the geometry.
 *
 *  The legibility floor is structural, not this cap: frayWeight is identically
 *  0 over the body, so the head, beak and amber eyes cannot erode at any
 *  dissolve. That is why the cap can safely sit at its maximum. (An earlier
 *  0.65 parked the front on the wrist and left ~75% of the silhouette
 *  incapable of fraying; the bird just read as a bird.) */
export const MAX_DISSOLVE = 1.0;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/sarika/Code/personal/murmuration && npx vitest run && npx tsc --noEmit`
Expected: 135 passed, typecheck silent.

- [ ] **Step 5: Commit**

```bash
cd /Users/sarika/Code/personal/murmuration
git add src/render/wraith.ts src/render/wraith.test.ts
git commit -m "feat(render): outer wing dissolves to nothing where the smoke takes over"
```

---

### Task 5: Record the decision and refresh the living docs

**Files:**
- Create: `docs/adr/0016-wraith-trail-world-space-wake.md`
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/HANDOFF.md`

**Interfaces:** none — documentation only.

- [ ] **Step 1: Write ADR 0016**

Create `docs/adr/0016-wraith-trail-world-space-wake.md`. Follow the house format used by `docs/adr/0015-wraith-pass-dissolving-player-bird.md` (Status / Date / Context / Decision / Consequences). It must cover:

- **Context:** ADR 0015's mesh erosion playtested as *decay*, not as a wraith — a frayed edge is still an edge with a definite last pixel.
- **Decision:** the outer wing panel becomes an emitter rather than geometry; a world-space particle wake continues its shape. Pure pool in `wraithTrail.ts`, Three renderer in `wraithTrailRenderer.ts`, same split as `wraith.ts` / `wraithMaterial.ts`.
- **Decision:** the pool joins the ADR-0014 rebase via `applyOffset`. State this explicitly — it is the part that would rot silently, and the symptom (a wake snapping sideways after ~2 minutes of flight) appears long after anyone is still looking.
- **Decision:** a purpose-built `ShaderMaterial` rather than `onBeforeCompile`, reversing ADR 0015's choice *for this object only*. Give the reason: additive light has no sensible fog term, and the wake lives within ~100u of the camera against fog that reaches zero at 1300-1600u. Record the limitation that a longer-lived trail would need explicit distance attenuation.
- **Correction to ADR 0015:** that ADR claims the legibility floor comes from capping dissolve at 0.65. That is wrong. The floor comes from `frayWeight` being identically 0 over the body, which is why the cap can now sit at 1.0 without the bird losing its head. **Do not edit ADR 0015** — per `CLAUDE.md`, ADRs are superseded or corrected in a later ADR, never rewritten.
- **Consequences:** player bird only, never the flock (1594 birds x a trail each is a different program); fixed 1024-particle budget with the oldest overwritten under load; headless capture cannot verify any of it.

Mark it **Accepted** with today's date.

- [ ] **Step 2: Update ARCHITECTURE.md**

Add `src/render/wraithTrail.ts` (pure, tested) and `src/render/wraithTrailRenderer.ts` (Three, visual-only) to the module map, matching how `wraith.ts` / `wraithMaterial.ts` are already listed. Update the test count to **135**. Add the trail to the current-state description of the player bird.

- [ ] **Step 3: Update HANDOFF.md**

Rewrite the NEXT SESSION section to reflect that the trail is implemented and awaiting a feel playtest. List the tuning knobs with their file and current value: `EMIT_RATE_MAX` (260), `PARTICLE_LIFE` (1.5), `BIRTH_VEL_FRACTION` (0.35), `BUOYANCY` (0.6), `SIZE_BIRTH`/`SIZE_DEATH` (0.5/2.2) in `wraithTrail.ts`; `POINT_SCALE` (260) in `wraithTrailRenderer.ts`. Keep the existing warning that headless capture cannot see the player bird. Add a log entry.

- [ ] **Step 4: Verify**

Run: `cd /Users/sarika/Code/personal/murmuration && npx vitest run && npx tsc --noEmit && git diff main --stat -- src/sim/`
Expected: 135 passed, typecheck silent, no sim diff.

- [ ] **Step 5: Commit**

```bash
cd /Users/sarika/Code/personal/murmuration
git add docs/
git commit -m "docs: ADR 0016 wraith trail; refresh architecture + handoff"
```

---

## Acceptance

Automated checks (`npx vitest run` at 135 green, `npx tsc --noEmit` silent, `git diff main --stat -- src/sim/` empty) are necessary but **not sufficient**. The feature is not done until a human has flown it, because headless capture loses the player bird entirely.

Playtest recipe — `npm run dev -- --port 5180 --strictPort`, then:

1. Press `F`, click to lock the mouse.
2. Stop touching `W` and `Space`. Watch the HUD `solidity` fall toward 0 over ~3s. The outer wings should thin away into motes, and the wake should hang behind you as you fly on.
3. Look back with `C`. The wake should still be where you left it, not following you.
4. Flap. Solidity snaps to ~1 in ~0.15s, the wings re-form as geometry, and emission should visibly choke off.
5. Cycle moods with `M`. The motes should change colour with the world.
6. `Esc` to god mode and back — no stale wake should reappear.

Likely tuning targets after the playtest, in order: `EMIT_RATE_MAX`, `POINT_SCALE`, `BIRTH_VEL_FRACTION`.
