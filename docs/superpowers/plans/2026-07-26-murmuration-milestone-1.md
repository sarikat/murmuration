# Milestone 1 (3D murmuration, sim-first) Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a convincing, tunable 3D bird murmuration disturbed by a draggable predator sphere, observed from a God-mode cockpit, backed by a headless test suite.

**Architecture:** A pure, deterministic, headless 3D simulation (`src/sim/`) — seeded RNG, fixed-timestep `step()`, struct-of-arrays state, a 3D uniform-grid spatial hash for neighbor queries — with a thin Three.js render/app layer that only reads sim state. See `docs/superpowers/specs/2026-07-26-murmuration-milestone-1-design.md` and ADRs 0001–0006.

**Tech Stack:** TypeScript, Three.js, Vite, Vitest. Node pinned in `.nvmrc`.

---

## Context for the implementer

- Run tests: `npm test` (all) or `npx vitest run <path>` (one file). Typecheck: `npm run typecheck`. Dev: `npm run dev` (http://localhost:5173).
- The existing `src/sim/boids.ts`, `src/sim/boids.test.ts`, `src/render/renderer.ts` are **2D Phase 0 code, superseded by this milestone** (ADR 0004). This plan replaces them. `src/sim/rng.ts` is reused unchanged. `src/main.ts` and `index.html` are rewritten.
- Doctrine (ADR 0001): **no Three.js or DOM imports in `src/sim/`.** Keep it pure and deterministic.
- Commit after every task. Every commit message ends with:
  `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`
- Push target is private repo `sarikat/murmuration`; run `gh auth switch --user sarikat` before pushing.

## File structure

Create:
- `src/sim/vec3.ts` — object-based 3D vector helpers (used by render/predator/tests; NOT the hot loop).
- `src/sim/spatialHash.ts` — 3D uniform grid; `rebuild` + `forEachNeighbor`.
- `src/sim/spatialHash.test.ts` — brute-force equivalence + edge cases.
- `src/sim/flock.ts` — 3D SoA state, `BoidsConfig`, `defaultConfig`, `step(dt, predator?)`.
- `src/sim/flock.test.ts` — determinism, invariants.
- `src/sim/predator.ts` — `Predator` type + `makePredator`.
- `src/sim/metrics.ts` — **rewrite** for 3D (polarization, meanNearestNeighborDistance).
- `src/sim/metrics.test.ts` — **rewrite** for 3D (incl. predator-disturbs-order test).
- `src/render/flockRenderer.ts` — InstancedMesh of oriented birds.
- `src/render/predatorRenderer.ts` — the sphere.
- `src/render/sceneEnv.ts` — scene, lights, bounds box, perspective camera.
- `src/camera/godCamera.ts` — OrbitControls wrapper.
- `src/camera/modeManager.ts` — God | Hawk enum (Hawk stubbed).
- `src/input/predatorController.ts` — pointer → 3D predator position.
- `src/ui/cockpit.ts` — sliders + metrics HUD binding.

Rewrite: `src/main.ts`, `index.html`.
Delete: `src/sim/boids.ts`, `src/sim/boids.test.ts`, `src/render/renderer.ts`.

---

## Chunk 1: Sim foundations (vec3 + spatial hash)

### Task 1: Vec3 helpers

**Files:**
- Create: `src/sim/vec3.ts`

- [ ] **Step 1: Implement** (no test needed — trivial pure math, exercised by later tests)

```ts
// Object-based 3D vector helpers for render/input/tests.
// The flock hot loop uses inline SoA math for performance, not these.
export interface Vec3 { x: number; y: number; z: number }

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const length = (v: Vec3): number => Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
export const dist = (a: Vec3, b: Vec3): number => {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};
```

- [ ] **Step 2: Typecheck** — Run: `npm run typecheck` — Expected: no errors.
- [ ] **Step 3: Commit**

```bash
git add src/sim/vec3.ts
git commit -m "feat(sim): add Vec3 helpers

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 2: SpatialHash — brute-force equivalence (the critical correctness test)

**Files:**
- Create: `src/sim/spatialHash.ts`
- Test: `src/sim/spatialHash.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { SpatialHash } from './spatialHash';
import { mulberry32 } from './rng';

// Reference: brute-force neighbors of i within radius (indices, sorted).
function bruteForce(px: number[], py: number[], pz: number[], i: number, r: number): number[] {
  const out: number[] = [];
  const r2 = r * r;
  for (let j = 0; j < px.length; j++) {
    if (j === i) continue;
    const dx = px[j] - px[i], dy = py[j] - py[i], dz = pz[j] - pz[i];
    if (dx * dx + dy * dy + dz * dz <= r2) out.push(j);
  }
  return out.sort((a, b) => a - b);
}

describe('SpatialHash equivalence with brute force', () => {
  it('returns exactly the brute-force neighbor set (many seeds, radii, cell sizes)', () => {
    for (const seed of [1, 2, 3, 7, 42]) {
      const rand = mulberry32(seed);
      const n = 300;
      const px = Array.from({ length: n }, () => rand() * 200 - 100);
      const py = Array.from({ length: n }, () => rand() * 200 - 100);
      const pz = Array.from({ length: n }, () => rand() * 200 - 100);
      const fpx = Float32Array.from(px), fpy = Float32Array.from(py), fpz = Float32Array.from(pz);

      for (const cellSize of [5, 15, 40]) {
        const hash = new SpatialHash(cellSize);
        hash.rebuild(fpx, fpy, fpz, n);
        for (const radius of [8, 20, 55]) {
          for (const i of [0, 5, 123, 299]) {
            const got: number[] = [];
            hash.forEachNeighbor(i, radius, (j) => got.push(j));
            got.sort((a, b) => a - b);
            // brute-force over the Float32 values so rounding matches exactly
            const expected = bruteForce(
              Array.from(fpx), Array.from(fpy), Array.from(fpz), i, radius,
            );
            expect(got).toEqual(expected);
          }
        }
      }
    }
  });

  it('throws on non-positive cell size', () => {
    expect(() => new SpatialHash(0)).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails** — Run: `npx vitest run src/sim/spatialHash.test.ts` — Expected: FAIL (SpatialHash not implemented).

- [ ] **Step 3: Implement**

```ts
// 3D uniform-grid spatial hash for O(n) neighbor queries. ADR 0006.
// Correctness note: forEachNeighbor scans a cell neighborhood sized to the query
// radius and filters candidates by actual squared distance, so it returns EXACTLY
// the brute-force set within the radius regardless of cell size (cell size only
// affects performance, never correctness).
export class SpatialHash {
  readonly cellSize: number;
  private buckets = new Map<string, number[]>();
  private px!: Float32Array;
  private py!: Float32Array;
  private pz!: Float32Array;
  private n = 0;

  constructor(cellSize: number) {
    if (cellSize <= 0) throw new Error('SpatialHash: cellSize must be > 0');
    this.cellSize = cellSize;
  }

  private cell(v: number): number {
    return Math.floor(v / this.cellSize);
  }

  private key(cx: number, cy: number, cz: number): string {
    return cx + ',' + cy + ',' + cz;
  }

  rebuild(px: Float32Array, py: Float32Array, pz: Float32Array, n: number): void {
    this.px = px;
    this.py = py;
    this.pz = pz;
    this.n = n;
    this.buckets.clear();
    for (let i = 0; i < n; i++) {
      const k = this.key(this.cell(px[i]), this.cell(py[i]), this.cell(pz[i]));
      let b = this.buckets.get(k);
      if (b === undefined) {
        b = [];
        this.buckets.set(k, b);
      }
      b.push(i);
    }
  }

  /** Visit every j != i with squared-distance(i, j) <= radius^2. */
  forEachNeighbor(
    i: number,
    radius: number,
    visit: (j: number, d2: number, dx: number, dy: number, dz: number) => void,
  ): void {
    const r2 = radius * radius;
    const xi = this.px[i], yi = this.py[i], zi = this.pz[i];
    const span = Math.max(1, Math.ceil(radius / this.cellSize));
    const cx = this.cell(xi), cy = this.cell(yi), cz = this.cell(zi);
    for (let dx = -span; dx <= span; dx++) {
      for (let dy = -span; dy <= span; dy++) {
        for (let dz = -span; dz <= span; dz++) {
          const b = this.buckets.get(this.key(cx + dx, cy + dy, cz + dz));
          if (b === undefined) continue;
          for (let idx = 0; idx < b.length; idx++) {
            const j = b[idx];
            if (j === i) continue;
            const ddx = this.px[j] - xi, ddy = this.py[j] - yi, ddz = this.pz[j] - zi;
            const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
            if (d2 <= r2) visit(j, d2, ddx, ddy, ddz);
          }
        }
      }
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes** — Run: `npx vitest run src/sim/spatialHash.test.ts` — Expected: PASS (2 tests).
- [ ] **Step 5: Commit**

```bash
git add src/sim/spatialHash.ts src/sim/spatialHash.test.ts
git commit -m "feat(sim): 3D spatial hash with brute-force-equivalence test

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Chunk 2: Flock, predator, metrics (3D)

### Task 3: Predator type

**Files:**
- Create: `src/sim/predator.ts`

- [ ] **Step 1: Implement**

```ts
import type { Vec3 } from './vec3';

export interface Predator {
  pos: Vec3;
  fearRadius: number;   // birds within this distance flee
  fleeWeight: number;   // strength relative to the base rules
  active: boolean;      // false = ignored by the flock
}

export const makePredator = (over: Partial<Predator> = {}): Predator => ({
  pos: { x: 0, y: 0, z: 0 },
  fearRadius: 60,
  fleeWeight: 3.0,
  active: false,
  ...over,
});
```

- [ ] **Step 2: Typecheck** — `npm run typecheck` — Expected: no errors.
- [ ] **Step 3: Commit**

```bash
git add src/sim/predator.ts
git commit -m "feat(sim): add Predator type

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 4: Flock (3D) — determinism & invariants

**Files:**
- Create: `src/sim/flock.ts`
- Test: `src/sim/flock.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig, type BoidsConfig } from './flock';
import { makePredator } from './predator';

const cfg = (over: Partial<BoidsConfig> = {}): BoidsConfig => ({
  ...defaultConfig, count: 200, ...over,
});
const run = (f: Flock, steps: number, pred = makePredator()) => {
  for (let s = 0; s < steps; s++) f.step(1 / 60, pred);
};

describe('Flock determinism', () => {
  it('same seed -> identical state after many steps', () => {
    const a = new Flock(cfg({ seed: 42 }));
    const b = new Flock(cfg({ seed: 42 }));
    run(a, 200); run(b, 200);
    expect(Array.from(a.posX)).toEqual(Array.from(b.posX));
    expect(Array.from(a.posZ)).toEqual(Array.from(b.posZ));
    expect(Array.from(a.velY)).toEqual(Array.from(b.velY));
  });

  it('same seed + same scripted predator path -> identical', () => {
    const a = new Flock(cfg({ seed: 5 }));
    const b = new Flock(cfg({ seed: 5 }));
    for (let s = 0; s < 150; s++) {
      const p = makePredator({ active: true, pos: { x: Math.sin(s / 10) * 50, y: 0, z: 0 } });
      a.step(1 / 60, p); b.step(1 / 60, p);
    }
    expect(Array.from(a.posX)).toEqual(Array.from(b.posX));
  });

  it('different seeds diverge', () => {
    const a = new Flock(cfg({ seed: 1 }));
    const b = new Flock(cfg({ seed: 2 }));
    run(a, 50); run(b, 50);
    expect(Array.from(a.posX)).not.toEqual(Array.from(b.posX));
  });
});

describe('Flock invariants', () => {
  it('never produces NaN/Infinity', () => {
    const f = new Flock(cfg());
    run(f, 500, makePredator({ active: true, pos: { x: 0, y: 0, z: 0 } }));
    for (let i = 0; i < f.count; i++) {
      expect(Number.isFinite(f.posX[i]) && Number.isFinite(f.posY[i]) && Number.isFinite(f.posZ[i])).toBe(true);
      expect(Number.isFinite(f.velX[i]) && Number.isFinite(f.velY[i]) && Number.isFinite(f.velZ[i])).toBe(true);
    }
  });

  it('respects max speed', () => {
    const f = new Flock(cfg());
    run(f, 300);
    const max = f.cfg.maxSpeed + 1e-3;
    for (let i = 0; i < f.count; i++) {
      expect(Math.hypot(f.velX[i], f.velY[i], f.velZ[i])).toBeLessThanOrEqual(max);
    }
  });

  it('keeps birds within bounds + margin (soft boundary)', () => {
    const f = new Flock(cfg());
    run(f, 600);
    const { halfX, halfY, halfZ, boundaryMargin } = f.cfg;
    const slack = boundaryMargin * 2; // soft boundary allows some overshoot
    for (let i = 0; i < f.count; i++) {
      expect(Math.abs(f.posX[i])).toBeLessThanOrEqual(halfX + slack);
      expect(Math.abs(f.posY[i])).toBeLessThanOrEqual(halfY + slack);
      expect(Math.abs(f.posZ[i])).toBeLessThanOrEqual(halfZ + slack);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails** — `npx vitest run src/sim/flock.test.ts` — Expected: FAIL (Flock not implemented).

- [ ] **Step 3: Implement**

```ts
import { mulberry32 } from './rng';
import { SpatialHash } from './spatialHash';
import type { Predator } from './predator';

export interface BoidsConfig {
  count: number;
  halfX: number; halfY: number; halfZ: number; // half-extents of the volume (centered at origin)
  boundaryMargin: number;      // distance from the edge where turn-back begins
  boundaryTurnForce: number;   // strength of the soft boundary
  maxSpeed: number;
  maxForce: number;
  perceptionRadius: number;
  separationRadius: number;
  separationWeight: number;
  alignmentWeight: number;
  cohesionWeight: number;
  seed: number;
}

export const defaultConfig: BoidsConfig = {
  count: 1200,
  halfX: 220, halfY: 130, halfZ: 220,
  boundaryMargin: 60,
  boundaryTurnForce: 260,
  maxSpeed: 150,
  maxForce: 220,
  perceptionRadius: 45,
  separationRadius: 18,
  separationWeight: 1.7,
  alignmentWeight: 1.0,
  cohesionWeight: 0.9,
  seed: 1,
};

export class Flock {
  cfg: BoidsConfig;
  readonly posX: Float32Array; readonly posY: Float32Array; readonly posZ: Float32Array;
  readonly velX: Float32Array; readonly velY: Float32Array; readonly velZ: Float32Array;
  private readonly accX: Float32Array; private readonly accY: Float32Array; private readonly accZ: Float32Array;
  private readonly hash: SpatialHash;

  constructor(cfg: BoidsConfig) {
    this.cfg = cfg;
    const n = cfg.count;
    this.posX = new Float32Array(n); this.posY = new Float32Array(n); this.posZ = new Float32Array(n);
    this.velX = new Float32Array(n); this.velY = new Float32Array(n); this.velZ = new Float32Array(n);
    this.accX = new Float32Array(n); this.accY = new Float32Array(n); this.accZ = new Float32Array(n);
    this.hash = new SpatialHash(cfg.perceptionRadius);

    const rand = mulberry32(cfg.seed);
    for (let i = 0; i < n; i++) {
      this.posX[i] = (rand() * 2 - 1) * cfg.halfX;
      this.posY[i] = (rand() * 2 - 1) * cfg.halfY;
      this.posZ[i] = (rand() * 2 - 1) * cfg.halfZ;
      // random unit direction * speed
      const u = rand() * 2 - 1;
      const t = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const speed = cfg.maxSpeed * (0.5 + 0.5 * rand());
      this.velX[i] = Math.cos(t) * r * speed;
      this.velY[i] = u * speed;
      this.velZ[i] = Math.sin(t) * r * speed;
    }
  }

  get count(): number { return this.cfg.count; }

  step(dt: number, predator?: Predator): void {
    const c = this.cfg;
    const percSq = c.perceptionRadius * c.perceptionRadius;
    const sepSq = c.separationRadius * c.separationRadius;
    this.hash.rebuild(this.posX, this.posY, this.posZ, c.count);

    for (let i = 0; i < c.count; i++) {
      let sepX = 0, sepY = 0, sepZ = 0, sepN = 0;
      let aliX = 0, aliY = 0, aliZ = 0, aliN = 0;
      let cohX = 0, cohY = 0, cohZ = 0, cohN = 0;
      const xi = this.posX[i], yi = this.posY[i], zi = this.posZ[i];

      this.hash.forEachNeighbor(i, c.perceptionRadius, (j, d2, dx, dy, dz) => {
        if (d2 > percSq || d2 === 0) return;
        aliX += this.velX[j]; aliY += this.velY[j]; aliZ += this.velZ[j]; aliN++;
        cohX += this.posX[j]; cohY += this.posY[j]; cohZ += this.posZ[j]; cohN++;
        if (d2 < sepSq) {
          const inv = 1 / Math.sqrt(d2);
          sepX -= dx * inv * inv; sepY -= dy * inv * inv; sepZ -= dz * inv * inv; sepN++;
        }
      });

      let ax = 0, ay = 0, az = 0;
      const vx = this.velX[i], vy = this.velY[i], vz = this.velZ[i];

      if (aliN > 0) {
        const s = steer(aliX / aliN, aliY / aliN, aliZ / aliN, vx, vy, vz, c.maxSpeed, c.maxForce);
        ax += s.x * c.alignmentWeight; ay += s.y * c.alignmentWeight; az += s.z * c.alignmentWeight;
      }
      if (cohN > 0) {
        const s = steer(cohX / cohN - xi, cohY / cohN - yi, cohZ / cohN - zi, vx, vy, vz, c.maxSpeed, c.maxForce);
        ax += s.x * c.cohesionWeight; ay += s.y * c.cohesionWeight; az += s.z * c.cohesionWeight;
      }
      if (sepN > 0) {
        const s = steer(sepX, sepY, sepZ, vx, vy, vz, c.maxSpeed, c.maxForce);
        ax += s.x * c.separationWeight; ay += s.y * c.separationWeight; az += s.z * c.separationWeight;
      }

      // predator flee
      if (predator && predator.active) {
        const dx = xi - predator.pos.x, dy = yi - predator.pos.y, dz = zi - predator.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const fr2 = predator.fearRadius * predator.fearRadius;
        if (d2 < fr2 && d2 > 0) {
          const s = steer(dx, dy, dz, vx, vy, vz, c.maxSpeed, c.maxForce);
          ax += s.x * predator.fleeWeight; ay += s.y * predator.fleeWeight; az += s.z * predator.fleeWeight;
        }
      }

      // soft boundary: steer back toward center near the edges
      ax += boundaryAxis(xi, c.halfX, c.boundaryMargin, c.boundaryTurnForce);
      ay += boundaryAxis(yi, c.halfY, c.boundaryMargin, c.boundaryTurnForce);
      az += boundaryAxis(zi, c.halfZ, c.boundaryMargin, c.boundaryTurnForce);

      this.accX[i] = ax; this.accY[i] = ay; this.accZ[i] = az;
    }

    // integrate (semi-implicit Euler) + clamp speed
    for (let i = 0; i < c.count; i++) {
      let vx = this.velX[i] + this.accX[i] * dt;
      let vy = this.velY[i] + this.accY[i] * dt;
      let vz = this.velZ[i] + this.accZ[i] * dt;
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (sp > c.maxSpeed) { const k = c.maxSpeed / sp; vx *= k; vy *= k; vz *= k; }
      this.velX[i] = vx; this.velY[i] = vy; this.velZ[i] = vz;
      this.posX[i] += vx * dt; this.posY[i] += vy * dt; this.posZ[i] += vz * dt;
    }
  }
}

interface V3 { x: number; y: number; z: number }

function steer(
  tx: number, ty: number, tz: number,
  vx: number, vy: number, vz: number,
  maxSpeed: number, maxForce: number,
): V3 {
  const mag = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (mag === 0) return { x: 0, y: 0, z: 0 };
  let sx = (tx / mag) * maxSpeed - vx;
  let sy = (ty / mag) * maxSpeed - vy;
  let sz = (tz / mag) * maxSpeed - vz;
  const sm = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (sm > maxForce) { const k = maxForce / sm; sx *= k; sy *= k; sz *= k; }
  return { x: sx, y: sy, z: sz };
}

// Returns an inward force component when `p` is within `margin` of ±half.
function boundaryAxis(p: number, half: number, margin: number, force: number): number {
  const hi = half - margin;
  if (p > hi) return -force * ((p - hi) / margin);
  if (p < -hi) return force * ((-hi - p) / margin);
  return 0;
}
```

- [ ] **Step 4: Run test to verify it passes** — `npx vitest run src/sim/flock.test.ts` — Expected: PASS. If the bounds test overshoots, raise `boundaryTurnForce` or `boundaryMargin` in `defaultConfig` until it passes; do not loosen the test slack beyond `boundaryMargin * 2` without justification.
- [ ] **Step 5: Commit**

```bash
git add src/sim/flock.ts src/sim/flock.test.ts
git commit -m "feat(sim): 3D flock with soft boundary + predator flee

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 5: Metrics (3D) — rewrite

**Files:**
- Modify (rewrite): `src/sim/metrics.ts`
- Modify (rewrite): `src/sim/metrics.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig } from './flock';
import { makePredator } from './predator';
import { polarization, meanNearestNeighborDistance } from './metrics';

describe('polarization (3D)', () => {
  it('is ~1 when all birds share a heading', () => {
    const f = new Flock({ ...defaultConfig, count: 100, seed: 7 });
    for (let i = 0; i < f.count; i++) { f.velX[i] = 5; f.velY[i] = 0; f.velZ[i] = 0; }
    expect(polarization(f)).toBeCloseTo(1, 5);
  });

  it('rises as the flock self-organizes', () => {
    const f = new Flock({ ...defaultConfig, count: 500, seed: 3, alignmentWeight: 2 });
    const before = polarization(f);
    for (let s = 0; s < 1500; s++) f.step(1 / 60);
    expect(polarization(f)).toBeGreaterThan(before + 0.1);
  });
});

describe('predator disturbs the flock', () => {
  it('raises mean nearest-neighbor distance when active inside the flock', () => {
    const settle = new Flock({ ...defaultConfig, count: 500, seed: 9 });
    for (let s = 0; s < 600; s++) settle.step(1 / 60);
    const calm = meanNearestNeighborDistance(settle);

    const scared = new Flock({ ...defaultConfig, count: 500, seed: 9 });
    for (let s = 0; s < 600; s++) scared.step(1 / 60);
    const pred = makePredator({ active: true, fearRadius: 120, fleeWeight: 4, pos: { x: 0, y: 0, z: 0 } });
    for (let s = 0; s < 120; s++) scared.step(1 / 60, pred);

    expect(meanNearestNeighborDistance(scared)).toBeGreaterThan(calm);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/sim/metrics.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement**

```ts
import type { Flock } from './flock';

/** Order parameter: magnitude of mean heading. 0 = disorder, 1 = aligned. */
export function polarization(flock: Flock): number {
  const n = flock.count;
  if (n === 0) return 0;
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < n; i++) {
    const vx = flock.velX[i], vy = flock.velY[i], vz = flock.velZ[i];
    const m = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (m === 0) continue;
    sx += vx / m; sy += vy / m; sz += vz / m;
  }
  return Math.sqrt(sx * sx + sy * sy + sz * sz) / n;
}

/** Mean distance from each bird to its nearest neighbor (O(n^2); tests/analysis only). */
export function meanNearestNeighborDistance(flock: Flock): number {
  const n = flock.count;
  if (n < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    let best = Infinity;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = flock.posX[j] - flock.posX[i];
      const dy = flock.posY[j] - flock.posY[i];
      const dz = flock.posZ[j] - flock.posZ[i];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) best = d2;
    }
    total += Math.sqrt(best);
  }
  return total / n;
}
```

- [ ] **Step 4: Run to verify it passes** — `npx vitest run src/sim/metrics.test.ts` — Expected: PASS. If "predator disturbs" is flaky, increase `fearRadius`/`fleeWeight` or predator dwell steps; the effect is real and robust with strong-enough params.
- [ ] **Step 5: Delete superseded 2D files and confirm the whole suite is green**

```bash
git rm src/sim/boids.ts src/sim/boids.test.ts src/render/renderer.ts
npm test        # Expected: all sim tests pass (spatialHash, flock, metrics)
npm run typecheck
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(sim): 3D metrics + predator-disturbance test; drop 2D Phase 0

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

> **Self-review checkpoint (Chunk 2 complete):** the pure 3D sim is done and fully tested — spatial-hash correctness, determinism (incl. predator input), invariants, and metrics. This is the AI-loop-ready core.

---

## Chunk 3: Render + app layer (God mode)

> These tasks are integration/visual, not TDD — verify with `npm run typecheck` and the `playtest-capture` skill (`.claude/skills/playtest-capture/scripts/capture.sh`). Keep all Three.js/DOM code out of `src/sim/`.

### Task 6: Scene environment + god camera

**Files:**
- Create: `src/render/sceneEnv.ts`, `src/camera/godCamera.ts`

- [ ] **Step 1: Implement sceneEnv**

```ts
import * as THREE from 'three';
import type { BoidsConfig } from '../sim/flock';

export interface SceneEnv {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  resize(w: number, h: number): void;
}

export function createSceneEnv(canvas: HTMLCanvasElement, cfg: BoidsConfig): SceneEnv {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0e1a);
  scene.fog = new THREE.Fog(0x0a0e1a, 400, 1100);

  const camera = new THREE.PerspectiveCamera(55, 1, 1, 5000);
  camera.position.set(0, cfg.halfY + 120, cfg.halfZ + 420);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  scene.add(new THREE.AmbientLight(0x6688aa, 1.2));
  const key = new THREE.DirectionalLight(0xbad4ff, 1.1);
  key.position.set(1, 2, 1);
  scene.add(key);

  // bounds visualization
  const box = new THREE.Box3(
    new THREE.Vector3(-cfg.halfX, -cfg.halfY, -cfg.halfZ),
    new THREE.Vector3(cfg.halfX, cfg.halfY, cfg.halfZ),
  );
  scene.add(new THREE.Box3Helper(box, new THREE.Color(0x1d2b46)));

  return {
    scene, camera, renderer,
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    },
  };
}
```

- [ ] **Step 2: Implement godCamera** (OrbitControls wrapper)

```ts
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class GodCamera {
  readonly controls: OrbitControls;
  constructor(camera: THREE.Camera, dom: HTMLElement) {
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
  }
  update(): void { this.controls.update(); }
}
```

- [ ] **Step 3: Typecheck** — `npm run typecheck` — Expected: no errors.
- [ ] **Step 4: Commit**

```bash
git add src/render/sceneEnv.ts src/camera/godCamera.ts
git commit -m "feat(render): scene environment + god orbit camera

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 7: Flock + predator renderers

**Files:**
- Create: `src/render/flockRenderer.ts`, `src/render/predatorRenderer.ts`

- [ ] **Step 1: Implement flockRenderer**

```ts
import * as THREE from 'three';
import type { Flock } from '../sim/flock';

const FORWARD = new THREE.Vector3(0, 0, 1);

export class FlockRenderer {
  private readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();

  constructor(scene: THREE.Scene, count: number) {
    const geom = new THREE.ConeGeometry(1.1, 4, 5);
    geom.rotateX(Math.PI / 2); // cone points +Y by default; orient nose to +Z (verify visually, flip sign if reversed)
    const mat = new THREE.MeshStandardMaterial({ color: 0x9fd3ff, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geom, mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  update(flock: Flock): void {
    for (let i = 0; i < flock.count; i++) {
      this.dummy.position.set(flock.posX[i], flock.posY[i], flock.posZ[i]);
      this.dir.set(flock.velX[i], flock.velY[i], flock.velZ[i]);
      if (this.dir.lengthSq() > 1e-6) {
        this.dir.normalize();
        this.quat.setFromUnitVectors(FORWARD, this.dir);
        this.dummy.quaternion.copy(this.quat);
      }
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
```

- [ ] **Step 2: Implement predatorRenderer**

```ts
import * as THREE from 'three';
import type { Predator } from '../sim/predator';

export class PredatorRenderer {
  private readonly mesh: THREE.Mesh;
  constructor(scene: THREE.Scene, radius: number) {
    const geom = new THREE.SphereGeometry(radius, 24, 16);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff5a4d, transparent: true, opacity: 0.35 });
    this.mesh = new THREE.Mesh(geom, mat);
    scene.add(this.mesh);
  }
  update(pred: Predator): void {
    this.mesh.visible = pred.active;
    this.mesh.position.set(pred.pos.x, pred.pos.y, pred.pos.z);
  }
}
```

- [ ] **Step 3: Typecheck + commit**

```bash
npm run typecheck
git add src/render/flockRenderer.ts src/render/predatorRenderer.ts
git commit -m "feat(render): instanced flock + predator sphere renderers

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 8: Mode manager + predator controller

**Files:**
- Create: `src/camera/modeManager.ts`, `src/input/predatorController.ts`

- [ ] **Step 1: Implement modeManager** (Hawk stubbed)

```ts
export type Mode = 'god' | 'hawk';

export class ModeManager {
  private _mode: Mode = 'god';
  constructor(private onChange: (m: Mode) => void) {}
  get mode(): Mode { return this._mode; }
  set(m: Mode): void {
    if (m === 'hawk') { console.info('Hawk mode is stubbed in Milestone 1.'); return; }
    this._mode = m;
    this.onChange(m);
  }
}
```

- [ ] **Step 2: Implement predatorController** (pointer → 3D on a movable horizontal plane)

```ts
import * as THREE from 'three';
import type { Predator } from '../sim/predator';

// Maps the cursor onto a horizontal plane (y = height) inside the volume.
// Scroll wheel (with Shift) raises/lowers the plane. Left-drag activates flee.
export class PredatorController {
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private height = 0;

  constructor(
    private dom: HTMLElement,
    private camera: THREE.Camera,
    private predator: Predator,
    private halfY: number,
  ) {
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerdown', () => { this.predator.active = true; });
    window.addEventListener('pointerup', () => { this.predator.active = false; });
    dom.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onMove = (e: PointerEvent) => {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.ray.setFromCamera(this.ndc, this.camera as THREE.PerspectiveCamera);
    this.plane.constant = -this.height; // plane y = height
    if (this.ray.ray.intersectPlane(this.plane, this.hit)) {
      this.predator.pos.x = this.hit.x;
      this.predator.pos.y = this.height;
      this.predator.pos.z = this.hit.z;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (!e.shiftKey) return; // plain wheel = zoom (OrbitControls); Shift+wheel = predator height
    e.preventDefault();
    this.height = THREE.MathUtils.clamp(this.height - Math.sign(e.deltaY) * 8, -this.halfY, this.halfY);
  };
}
```

- [ ] **Step 3: Typecheck + commit**

```bash
npm run typecheck
git add src/camera/modeManager.ts src/input/predatorController.ts
git commit -m "feat(app): mode manager (hawk stub) + predator controller

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 9: Cockpit (sliders + metrics HUD)

**Files:**
- Create: `src/ui/cockpit.ts`
- Modify: `index.html` (HUD markup + sliders; keep the existing dark style, update ranges/ids to match)

- [ ] **Step 1: Rewrite `index.html`** — reuse the Phase 0 HUD styling; provide range inputs with ids `separationWeight`, `alignmentWeight`, `cohesionWeight`, `maxSpeed`, `perceptionRadius`, `fearRadius`, plus stat spans `count`, `fps`, `pol`, `nnd`, and a `<canvas id="scene">`. (Copy the Phase 0 `<style>` block verbatim; only the controls list changes.)

- [ ] **Step 2: Implement cockpit**

```ts
import type { BoidsConfig } from '../sim/flock';
import type { Predator } from '../sim/predator';

type NumKey = 'separationWeight' | 'alignmentWeight' | 'cohesionWeight' | 'maxSpeed' | 'perceptionRadius';

export class Cockpit {
  private readonly pol = document.getElementById('pol')!;
  private readonly nnd = document.getElementById('nnd')!;
  private readonly fps = document.getElementById('fps')!;

  constructor(cfg: BoidsConfig, predator: Predator) {
    (['separationWeight', 'alignmentWeight', 'cohesionWeight', 'maxSpeed', 'perceptionRadius'] as NumKey[])
      .forEach((k) => this.bind(k, (v) => { (cfg[k] as number) = v; }));
    this.bind('fearRadius', (v) => { predator.fearRadius = v; });
    document.getElementById('count')!.textContent = String(cfg.count);
  }

  private bind(id: string, apply: (v: number) => void): void {
    const input = document.getElementById(id) as HTMLInputElement | null;
    const label = document.getElementById(`${id}-val`);
    if (!input) return;
    const sync = () => { const v = parseFloat(input.value); apply(v); if (label) label.textContent = input.value; };
    input.addEventListener('input', sync);
    sync();
  }

  showMetrics(polarization: number, nnDist: number, fps: number): void {
    this.pol.textContent = polarization.toFixed(3);
    this.nnd.textContent = nnDist.toFixed(1);
    this.fps.textContent = String(fps);
  }
}
```

- [ ] **Step 3: Typecheck + commit**

```bash
npm run typecheck
git add src/ui/cockpit.ts index.html
git commit -m "feat(ui): god-mode cockpit (live sliders + metrics)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 10: Wire it all in `main.ts` + verify visually

**Files:**
- Modify (rewrite): `src/main.ts`

- [ ] **Step 1: Rewrite `main.ts`**

```ts
import { Flock, defaultConfig, type BoidsConfig } from './sim/flock';
import { makePredator } from './sim/predator';
import { polarization, meanNearestNeighborDistance } from './sim/metrics';
import { createSceneEnv } from './render/sceneEnv';
import { GodCamera } from './camera/godCamera';
import { FlockRenderer } from './render/flockRenderer';
import { PredatorRenderer } from './render/predatorRenderer';
import { PredatorController } from './input/predatorController';
import { Cockpit } from './ui/cockpit';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const cfg: BoidsConfig = { ...defaultConfig };
const flock = new Flock(cfg);
const predator = makePredator({ active: false });

const env = createSceneEnv(canvas, cfg);
const god = new GodCamera(env.camera, canvas);
const flockR = new FlockRenderer(env.scene, cfg.count);
const predR = new PredatorRenderer(env.scene, 1); // scaled by fearRadius each frame via geometry? keep radius=fearRadius:
// Simpler: recreate not needed — set sphere scale from fearRadius in the loop is overkill for M1;
// use a fixed visual radius equal to default fearRadius.
new PredatorController(canvas, env.camera, predator, cfg.halfY);
const cockpit = new Cockpit(cfg, predator);

function resize() { env.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

// Optional warmup for screenshots (playtest-capture skill).
const warmup = parseInt(new URLSearchParams(location.search).get('warmup') ?? '0', 10);
for (let s = 0; s < warmup; s++) flock.step(1 / 60, predator);

const DT = 1 / 60;
let last = performance.now();
let acc = 0;
let frames = 0, fpsAt = last;

function frame(now: number) {
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= DT) { flock.step(DT, predator); acc -= DT; }
  flockR.update(flock);
  predR.update(predator);
  god.update();
  env.renderer.render(env.scene, env.camera);

  frames++;
  if (now - fpsAt >= 500) {
    const fps = Math.round((frames * 1000) / (now - fpsAt));
    frames = 0; fpsAt = now;
    cockpit.showMetrics(polarization(flock), meanNearestNeighborDistance(sample(flock)), fps);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// meanNearestNeighborDistance is O(n^2); sample a subset for the live HUD.
function sample(f: Flock): Flock {
  return f; // For M1 with ~1200 birds this is acceptable at 2 Hz; optimize later if the HUD stutters.
}
```

> Note: if the 2 Hz `meanNearestNeighborDistance` over ~1200 birds stalls the HUD, compute it over the first N=300 birds instead (add a `count` param to the metric). Otherwise leave as-is.

- [ ] **Step 2: Typecheck** — `npm run typecheck` — Expected: no errors.

- [ ] **Step 3: Visual verification via playtest-capture**

```bash
npm run dev &                     # start dev server in background
# wait until it responds, then:
.claude/skills/playtest-capture/scripts/capture.sh 2500 /tmp/m1.png
```
Open `/tmp/m1.png` (Read tool). Expected: a cohesive 3D murmuration inside the bounds box, birds oriented along travel, polarization high in the HUD. Verify bird cones point along motion (if reversed, flip the `geom.rotateX` sign in `flockRenderer.ts`). Drag in the live browser to confirm the predator sphere scatters the flock.

- [ ] **Step 4: Full green check**

```bash
npm test && npm run typecheck
```
Expected: all sim tests pass, typecheck clean.

- [ ] **Step 5: Update docs + commit**

Update `docs/ARCHITECTURE.md` (move Milestone 1 from "in design" to "implemented", correct any module names that changed) and `docs/HANDOFF.md` (state = M1 done; next = hawk flight / obstacles; log entry). Then:

```bash
git add -A
git commit -m "feat(app): wire God-mode 3D murmuration (Milestone 1 complete)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
git push origin main   # ensure: gh auth switch --user sarikat
```

---

## Done criteria (verify all before calling M1 complete)

- [ ] 3D murmuration flies convincingly (grid-accelerated, soft boundary) — confirmed via playtest-capture.
- [ ] God orbit camera works (drag to orbit, wheel to zoom).
- [ ] Draggable predator sphere visibly scatters & reforms the flock.
- [ ] Cockpit: live sliders + metrics (polarization, nearest-neighbor distance, fps).
- [ ] `npm test` green (spatial-hash equivalence, determinism incl. predator input, invariants, metrics, predator-disturbance) + `npm run typecheck` clean.
- [ ] Docs updated (ARCHITECTURE + HANDOFF); pushed to `sarikat/murmuration`.

## Deferred (do NOT build in M1)

Hawk flight & camera; obstacles/wind/food; scoring/objectives; GPU compute; topological neighbors. Add ADRs + a new plan when these come up.
```
