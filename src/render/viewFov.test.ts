import { describe, it, expect } from 'vitest';
import { BASE_FOV, MAX_FOV, fovForAspect } from './viewFov';

describe('fovForAspect', () => {
  it('leaves landscape and square screens at the base FOV', () => {
    expect(fovForAspect(16 / 9)).toBe(BASE_FOV);
    expect(fovForAspect(1)).toBe(BASE_FOV);
  });
  it('widens for an upright phone, but never past the cap', () => {
    const v = fovForAspect(390 / 844);
    expect(v).toBeGreaterThan(BASE_FOV);
    expect(v).toBeLessThanOrEqual(MAX_FOV);
    expect(fovForAspect(0.2)).toBe(MAX_FOV);
  });
  it('has no jump where it starts widening', () => {
    for (let a = 0.6; a < 0.9; a += 0.005) {
      expect(Math.abs(fovForAspect(a + 0.005) - fovForAspect(a))).toBeLessThan(0.6);
    }
  });
  it('survives a zero-size viewport', () => {
    expect(fovForAspect(0)).toBe(BASE_FOV);
    expect(fovForAspect(NaN)).toBe(BASE_FOV);
  });
});
