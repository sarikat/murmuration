import { describe, it, expect } from 'vitest';
import { shimmerAlpha, SHIMMER_NEAR_0, SHIMMER_NEAR_1, SHIMMER_FAR_1, SHIMMER_FAR_0, SHIMMER_PEAK } from './shimmer';

describe('shimmerAlpha', () => {
  it('is invisible up close (the real flock is there) and beyond the far edge', () => {
    expect(shimmerAlpha(0)).toBe(0);
    expect(shimmerAlpha(SHIMMER_NEAR_0)).toBe(0);
    expect(shimmerAlpha(SHIMMER_FAR_0)).toBe(0);
    expect(shimmerAlpha(1e5)).toBe(0);
  });
  it('peaks on the plateau', () => {
    expect(shimmerAlpha(SHIMMER_NEAR_1)).toBeCloseTo(SHIMMER_PEAK);
    expect(shimmerAlpha((SHIMMER_NEAR_1 + SHIMMER_FAR_1) / 2)).toBeCloseTo(SHIMMER_PEAK);
  });
  it('is monotonic on each ramp (no flicker as you fly)', () => {
    let prev = -1;
    for (let d = SHIMMER_NEAR_0; d <= SHIMMER_NEAR_1; d += 10) { const a = shimmerAlpha(d); expect(a).toBeGreaterThanOrEqual(prev); prev = a; }
    prev = 2;
    for (let d = SHIMMER_FAR_1; d <= SHIMMER_FAR_0; d += 10) { const a = shimmerAlpha(d); expect(a).toBeLessThanOrEqual(prev); prev = a; }
  });
  it('is mostly faded in by the time a flock deactivates/activates (2000u), so streaming is never seen', () => {
    expect(shimmerAlpha(2000)).toBeGreaterThan(0.9 * SHIMMER_PEAK);
  });
});
