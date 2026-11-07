import { describe, it, expect } from 'vitest';
import { birdTraits, flapEffort, FLAP_HZ_MIN, FLAP_HZ_MAX, SCALE_MIN, SCALE_MAX, GLIDE, type BirdTraits } from './birdTraits';

const t = (): BirdTraits => ({ phase: 0, hz: 0, scale: 0 });

describe('birdTraits', () => {
  it('is deterministic per (seed, index)', () => {
    expect(birdTraits(7, 42, t())).toEqual(birdTraits(7, 42, t()));
  });
  it('stays in range across many birds', () => {
    for (let i = 0; i < 2000; i++) {
      const b = birdTraits(123, i, t());
      expect(b.hz).toBeGreaterThanOrEqual(FLAP_HZ_MIN); expect(b.hz).toBeLessThan(FLAP_HZ_MAX);
      expect(b.scale).toBeGreaterThanOrEqual(SCALE_MIN); expect(b.scale).toBeLessThan(SCALE_MAX);
      expect(b.phase).toBeGreaterThanOrEqual(0); expect(b.phase).toBeLessThan(Math.PI * 2);
    }
  });
  it('varies between birds and between flocks (no lockstep wingbeats)', () => {
    const phases = new Set(Array.from({ length: 100 }, (_, i) => birdTraits(1, i, t()).phase.toFixed(3)));
    expect(phases.size).toBeGreaterThan(95);
    expect(birdTraits(1, 5, t()).phase).not.toBe(birdTraits(2, 5, t()).phase);
  });
  it('spreads phases roughly uniformly', () => {
    const bins = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) bins[Math.floor(birdTraits(9, i, t()).phase / (Math.PI / 2))]++;
    for (const b of bins) expect(b).toBeGreaterThan(850);
  });
});

describe('flapEffort', () => {
  it('level flight = 1, climbing works harder, diving glides', () => {
    expect(flapEffort(0, 150)).toBe(1);
    expect(flapEffort(150, 150)).toBeCloseTo(1.6);
    expect(flapEffort(-150, 150)).toBeCloseTo(GLIDE);
    expect(flapEffort(-999, 150)).toBeCloseTo(GLIDE);
  });
});
