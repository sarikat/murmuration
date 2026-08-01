import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig, type BoidsConfig } from './flock';
import { makeInfluence } from './influence';

const cfg = (over: Partial<BoidsConfig> = {}): BoidsConfig => ({
  ...defaultConfig, count: 200, ...over,
});
const run = (f: Flock, steps: number, pred = makeInfluence()) => {
  for (let s = 0; s < steps; s++) f.step(1 / 60, pred);
};

describe('Flock determinism', () => {
  it('same seed -> identical state after many steps', () => {
    const a = new Flock(cfg({ seed: 42 }));
    const b = new Flock(cfg({ seed: 42 }));
    run(a, 200); run(b, 200);
    expect(Array.from(a.posX)).toEqual(Array.from(b.posX));
    expect(Array.from(a.posY)).toEqual(Array.from(b.posY));
    expect(Array.from(a.posZ)).toEqual(Array.from(b.posZ));
    expect(Array.from(a.velY)).toEqual(Array.from(b.velY));
  });

  it('same seed + same scripted predator path -> identical', () => {
    const a = new Flock(cfg({ seed: 5 }));
    const b = new Flock(cfg({ seed: 5 }));
    for (let s = 0; s < 150; s++) {
      const p = makeInfluence({ active: true, role: 'predator', pos: { x: Math.sin(s / 10) * 50, y: 0, z: 0 } });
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
    run(f, 500, makeInfluence({ active: true, role: 'predator', pos: { x: 0, y: 0, z: 0 } }));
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

  it('single bird (no neighbors) stays finite', () => {
    const f = new Flock(cfg({ count: 1 }));
    run(f, 60, makeInfluence({ active: true, role: 'predator', pos: { x: 0, y: 0, z: 0 } }));
    expect(Number.isFinite(f.posX[0]) && Number.isFinite(f.posY[0]) && Number.isFinite(f.posZ[0])).toBe(true);
    expect(Number.isFinite(f.velX[0]) && Number.isFinite(f.velY[0]) && Number.isFinite(f.velZ[0])).toBe(true);
  });
});
