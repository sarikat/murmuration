import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig, type BoidsConfig, type FlockSpawn } from './flock';
import { makeInfluence } from './influence';
import { polarization } from './metrics';

const cfg = (over: Partial<BoidsConfig> = {}): BoidsConfig => ({ ...defaultConfig, ...over });
// Legacy-shaped roam volume centered at the origin; floor far below = inert.
const spawn = (over: Partial<FlockSpawn> = {}): FlockSpawn => ({
  count: 200, seed: 1, home: { x: 0, y: 0, z: 0 },
  halfX: 220, halfY: 130, halfZ: 220, floorY: -10000, ...over,
});
const run = (f: Flock, steps: number, pred = makeInfluence()) => {
  for (let s = 0; s < steps; s++) f.step(1 / 60, pred);
};

describe('Flock determinism', () => {
  it('same seed -> identical state after many steps', () => {
    const a = new Flock(cfg(), spawn({ seed: 42 }));
    const b = new Flock(cfg(), spawn({ seed: 42 }));
    run(a, 200); run(b, 200);
    expect(Array.from(a.posX)).toEqual(Array.from(b.posX));
    expect(Array.from(a.posY)).toEqual(Array.from(b.posY));
    expect(Array.from(a.posZ)).toEqual(Array.from(b.posZ));
    expect(Array.from(a.velY)).toEqual(Array.from(b.velY));
  });

  it('same seed + same scripted predator path -> identical', () => {
    const a = new Flock(cfg(), spawn({ seed: 5 }));
    const b = new Flock(cfg(), spawn({ seed: 5 }));
    for (let s = 0; s < 150; s++) {
      const p = makeInfluence({ active: true, role: 'predator', pos: { x: Math.sin(s / 10) * 50, y: 0, z: 0 } });
      a.step(1 / 60, p); b.step(1 / 60, p);
    }
    expect(Array.from(a.posX)).toEqual(Array.from(b.posX));
  });

  it('different seeds diverge', () => {
    const a = new Flock(cfg(), spawn({ seed: 1 }));
    const b = new Flock(cfg(), spawn({ seed: 2 }));
    run(a, 50); run(b, 50);
    expect(Array.from(a.posX)).not.toEqual(Array.from(b.posX));
  });
});

describe('Flock invariants', () => {
  it('never produces NaN/Infinity', () => {
    const f = new Flock(cfg(), spawn());
    run(f, 500, makeInfluence({ active: true, role: 'predator', pos: { x: 0, y: 0, z: 0 } }));
    for (let i = 0; i < f.count; i++) {
      expect(Number.isFinite(f.posX[i]) && Number.isFinite(f.posY[i]) && Number.isFinite(f.posZ[i])).toBe(true);
      expect(Number.isFinite(f.velX[i]) && Number.isFinite(f.velY[i]) && Number.isFinite(f.velZ[i])).toBe(true);
    }
  });

  it('respects max speed', () => {
    const f = new Flock(cfg(), spawn());
    run(f, 300);
    const max = f.cfg.maxSpeed + 1e-3;
    for (let i = 0; i < f.count; i++) {
      expect(Math.hypot(f.velX[i], f.velY[i], f.velZ[i])).toBeLessThanOrEqual(max);
    }
  });

  it('keeps birds within the roam bounds + margin (soft boundary)', () => {
    const f = new Flock(cfg(), spawn());
    run(f, 600);
    const slack = f.cfg.boundaryMargin * 2; // soft boundary allows some overshoot
    for (let i = 0; i < f.count; i++) {
      expect(Math.abs(f.posX[i])).toBeLessThanOrEqual(f.halfX + slack);
      expect(Math.abs(f.posY[i])).toBeLessThanOrEqual(f.halfY + slack);
      expect(Math.abs(f.posZ[i])).toBeLessThanOrEqual(f.halfZ + slack);
    }
  });

  it('roams around a non-origin home (home-relative boundary)', () => {
    const home = { x: 5000, y: 120, z: -3000 };
    const f = new Flock(cfg(), spawn({ home, floorY: -200 }));
    run(f, 600);
    const slack = f.cfg.boundaryMargin * 2;
    for (let i = 0; i < f.count; i++) {
      expect(Math.abs(f.posX[i] - home.x)).toBeLessThanOrEqual(f.halfX + slack);
      expect(Math.abs(f.posY[i] - home.y)).toBeLessThanOrEqual(f.halfY + slack);
      expect(Math.abs(f.posZ[i] - home.z)).toBeLessThanOrEqual(f.halfZ + slack);
    }
  });

  it('soft terrain floor keeps birds above floorY (with soft-force slack)', () => {
    // Floor cuts through the middle of the roam volume: birds must ride above it.
    const f = new Flock(cfg(), spawn({ floorY: -40 }));
    run(f, 600);
    const slack = f.cfg.boundaryMargin * 2;
    for (let i = 0; i < f.count; i++) {
      expect(f.posY[i]).toBeGreaterThanOrEqual(-40 - slack);
    }
  });

  it('applyOffset shifts positions and home exactly, preserving relative state', () => {
    const a = new Flock(cfg(), spawn({ seed: 9 }));
    const b = new Flock(cfg(), spawn({ seed: 9 }));
    run(a, 100); run(b, 100);
    b.applyOffset(1280, -2560);
    expect(b.home.x).toBe(a.home.x - 1280);
    expect(b.home.z).toBe(a.home.z + 2560);
    for (let i = 0; i < a.count; i++) {
      expect(b.posX[i] - b.home.x).toBeCloseTo(a.posX[i] - a.home.x, 3);
      expect(b.posZ[i] - b.home.z).toBeCloseTo(a.posZ[i] - a.home.z, 3);
      expect(b.posY[i]).toBe(a.posY[i]);
    }
  });

  it('single bird (no neighbors) stays finite', () => {
    const f = new Flock(cfg(), spawn({ count: 1 }));
    run(f, 60, makeInfluence({ active: true, role: 'predator', pos: { x: 0, y: 0, z: 0 } }));
    expect(Number.isFinite(f.posX[0]) && Number.isFinite(f.posY[0]) && Number.isFinite(f.posZ[0])).toBe(true);
    expect(Number.isFinite(f.velX[0]) && Number.isFinite(f.velY[0]) && Number.isFinite(f.velZ[0])).toBe(true);
  });
});

describe('topological neighbours (ADR 0019)', () => {
  const topo = (over: Partial<BoidsConfig> = {}) => cfg({ neighborMode: 'topological', ...over });

  it('is deterministic', () => {
    const a = new Flock(topo(), spawn({ seed: 9 }));
    const b = new Flock(topo(), spawn({ seed: 9 }));
    run(a, 200); run(b, 200);
    expect(Array.from(a.posX)).toEqual(Array.from(b.posX));
  });

  it('differs from the metric model (it is actually used)', () => {
    const a = new Flock(topo(), spawn({ seed: 9 }));
    const b = new Flock(cfg(), spawn({ seed: 9 }));
    run(a, 60); run(b, 60);
    expect(Array.from(a.posX)).not.toEqual(Array.from(b.posX));
  });

  // NOT asserted: that it organizes. With the metric-tuned weights it does not
  // (polarization ~0.3–0.5 vs 0.97) — see ADR 0019. Assert only stability.
  it('stays finite and speed-bounded', () => {
    const f = new Flock(topo(), spawn({ seed: 3 }));
    run(f, 900);
    for (let i = 0; i < f.count; i++) {
      expect(Number.isFinite(f.posX[i] + f.posY[i] + f.posZ[i])).toBe(true);
      expect(Math.hypot(f.velX[i], f.velY[i], f.velZ[i])).toBeLessThanOrEqual(defaultConfig.maxSpeed + 1e-3);
    }
    expect(polarization(f)).toBeGreaterThanOrEqual(0); // computable, no NaN
  });
});
