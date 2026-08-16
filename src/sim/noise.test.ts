import { describe, it, expect } from 'vitest';
import { hash2, valueNoise2, fbm2 } from './noise';

describe('hash2', () => {
  it('is deterministic for the same inputs', () => {
    expect(hash2(12, -34, 99)).toBe(hash2(12, -34, 99));
  });
  it('stays in [0, 1)', () => {
    for (let i = -50; i <= 50; i += 7) {
      for (let j = -50; j <= 50; j += 11) {
        const h = hash2(i, j, 1234);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThan(1);
      }
    }
  });
  it('changes with each input (coords and seed)', () => {
    expect(hash2(1, 2, 3)).not.toBe(hash2(2, 1, 3));
    expect(hash2(1, 2, 3)).not.toBe(hash2(1, 2, 4));
    expect(hash2(-1, 2, 3)).not.toBe(hash2(1, 2, 3));
  });
  it('has a roughly uniform mean over a large sample', () => {
    let sum = 0;
    let n = 0;
    for (let i = -100; i < 100; i++) {
      for (let j = -100; j < 100; j++) { sum += hash2(i, j, 7); n++; }
    }
    expect(sum / n).toBeGreaterThan(0.45);
    expect(sum / n).toBeLessThan(0.55);
  });
});

describe('valueNoise2', () => {
  it('is deterministic', () => {
    expect(valueNoise2(3.7, -8.2, 42)).toBe(valueNoise2(3.7, -8.2, 42));
  });
  it('stays in [-1, 1]', () => {
    for (let i = 0; i < 500; i++) {
      const v = valueNoise2(i * 0.371 - 90, i * -0.713 + 40, 5);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it('is continuous (small step -> small change), including across integer lines', () => {
    const eps = 1e-4;
    // Probe around several points, deliberately straddling lattice lines.
    const probes = [0, 1, -1, 2.999, -3.0001, 17, -42];
    for (const px of probes) {
      for (const pz of probes) {
        const v0 = valueNoise2(px - eps, pz, 9);
        const v1 = valueNoise2(px + eps, pz, 9);
        expect(Math.abs(v1 - v0)).toBeLessThan(0.01);
        const w0 = valueNoise2(px, pz - eps, 9);
        const w1 = valueNoise2(px, pz + eps, 9);
        expect(Math.abs(w1 - w0)).toBeLessThan(0.01);
      }
    }
  });
  it('has no seam at negative coordinates (cell width stays 1 across zero)', () => {
    // If floor were replaced by |0, the cell (-1, 0) would collapse into (0, 1)
    // and the function would mirror around 0. Check values differ across zero
    // and continuity holds right at it (covered above); also check the cell
    // interpolates between distinct corners on the negative side.
    const a = valueNoise2(-0.25, 0.5, 11);
    const b = valueNoise2(0.25, 0.5, 11);
    expect(a).not.toBe(b);
    // Mirror check: noise(-x) should NOT equal noise(x) in general.
    let mirrored = 0;
    for (let i = 1; i <= 20; i++) {
      if (valueNoise2(-i * 0.37, 2.5, 11) === valueNoise2(i * 0.37, 2.5, 11)) mirrored++;
    }
    expect(mirrored).toBe(0);
  });
});

describe('fbm2', () => {
  it('is deterministic', () => {
    expect(fbm2(12.34, -56.78, 3, 4)).toBe(fbm2(12.34, -56.78, 3, 4));
  });
  it('stays in [-1, 1]', () => {
    for (let i = 0; i < 500; i++) {
      const v = fbm2(i * 1.113 - 250, i * -0.617 + 120, 21, 4);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it('adds detail with more octaves (octave counts differ)', () => {
    expect(fbm2(5.3, 8.1, 2, 1)).not.toBe(fbm2(5.3, 8.1, 2, 4));
  });
  it('is continuous', () => {
    const eps = 1e-4;
    for (const p of [0, -7.5, 123.4, -3000.2]) {
      const v0 = fbm2(p - eps, p, 6, 4);
      const v1 = fbm2(p + eps, p, 6, 4);
      expect(Math.abs(v1 - v0)).toBeLessThan(0.02);
    }
  });
});
