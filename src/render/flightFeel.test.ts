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
