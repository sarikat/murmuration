import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig, type BoidsConfig } from './boids';

const cfg = (over: Partial<BoidsConfig> = {}): BoidsConfig => ({
  ...defaultConfig,
  count: 200,
  ...over,
});

const run = (f: Flock, steps: number) => {
  for (let s = 0; s < steps; s++) f.step(1 / 60);
};

describe('determinism', () => {
  it('same seed produces identical state after many steps', () => {
    const a = new Flock(cfg({ seed: 42 }));
    const b = new Flock(cfg({ seed: 42 }));
    run(a, 200);
    run(b, 200);
    expect(Array.from(a.posX)).toEqual(Array.from(b.posX));
    expect(Array.from(a.velX)).toEqual(Array.from(b.velX));
  });

  it('different seeds diverge', () => {
    const a = new Flock(cfg({ seed: 1 }));
    const b = new Flock(cfg({ seed: 2 }));
    run(a, 50);
    run(b, 50);
    expect(Array.from(a.posX)).not.toEqual(Array.from(b.posX));
  });
});

describe('invariants', () => {
  it('never produces NaN or Infinity', () => {
    const f = new Flock(cfg());
    run(f, 500);
    for (let i = 0; i < f.count; i++) {
      expect(Number.isFinite(f.posX[i])).toBe(true);
      expect(Number.isFinite(f.posY[i])).toBe(true);
      expect(Number.isFinite(f.velX[i])).toBe(true);
      expect(Number.isFinite(f.velY[i])).toBe(true);
    }
  });

  it('respects the max-speed limit', () => {
    const f = new Flock(cfg());
    run(f, 300);
    const max = f.cfg.maxSpeed + 1e-3;
    for (let i = 0; i < f.count; i++) {
      expect(Math.hypot(f.velX[i], f.velY[i])).toBeLessThanOrEqual(max);
    }
  });

  it('keeps every bird inside the toroidal bounds', () => {
    const f = new Flock(cfg());
    run(f, 300);
    for (let i = 0; i < f.count; i++) {
      expect(f.posX[i]).toBeGreaterThanOrEqual(0);
      expect(f.posX[i]).toBeLessThan(f.cfg.width);
      expect(f.posY[i]).toBeGreaterThanOrEqual(0);
      expect(f.posY[i]).toBeLessThan(f.cfg.height);
    }
  });
});
