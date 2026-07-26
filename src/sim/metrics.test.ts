import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig } from './boids';
import { polarization } from './metrics';

describe('polarization', () => {
  it('is ~1 when every bird flies the same way', () => {
    const f = new Flock({ ...defaultConfig, count: 100, seed: 7 });
    for (let i = 0; i < f.count; i++) {
      f.velX[i] = 10;
      f.velY[i] = 0;
    }
    expect(polarization(f)).toBeCloseTo(1, 5);
  });

  it('is ~0 when velocities cancel out', () => {
    const f = new Flock({ ...defaultConfig, count: 100, seed: 7 });
    for (let i = 0; i < f.count; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      f.velX[i] = 10 * dir;
      f.velY[i] = 0;
    }
    expect(polarization(f)).toBeCloseTo(0, 5);
  });

  it('rises as the flock self-organizes (emergent alignment)', () => {
    const f = new Flock({ ...defaultConfig, count: 400, seed: 3, alignmentWeight: 2 });
    const before = polarization(f);
    for (let s = 0; s < 1500; s++) f.step(1 / 60);
    const after = polarization(f);
    // Random headings start near 0; alignment should pull the flock together.
    expect(after).toBeGreaterThan(before + 0.1);
  });
});
