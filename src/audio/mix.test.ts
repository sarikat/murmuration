import { describe, it, expect } from 'vitest';
import { ambientMix } from './mix';

const base = { mode: 'fly' as const, speed: 28, minSpeed: 28, maxSpeed: 150, nearBirds: 0 };

describe('ambientMix', () => {
  it('wind rises and brightens with speed', () => {
    const slow = ambientMix(base), fast = ambientMix({ ...base, speed: 150 });
    expect(fast.windGain).toBeGreaterThan(slow.windGain);
    expect(fast.windCutoff).toBeGreaterThan(slow.windCutoff);
    expect(fast.windGain).toBeLessThanOrEqual(1);
  });
  it('god mode is a constant breeze regardless of the parked bird', () => {
    expect(ambientMix({ ...base, mode: 'god', speed: 150 }).windGain).toBe(ambientMix({ ...base, mode: 'god' }).windGain);
  });
  it('silent flock when no birds are near, swelling and saturating as they gather', () => {
    expect(ambientMix(base).flockGain).toBe(0);
    const a = ambientMix({ ...base, nearBirds: 30 }).flockGain;
    const b = ambientMix({ ...base, nearBirds: 120 }).flockGain;
    expect(b).toBeGreaterThan(a);
    expect(ambientMix({ ...base, nearBirds: 5000 }).flockGain).toBe(ambientMix({ ...base, nearBirds: 140 }).flockGain);
  });
  it('clamps out-of-range speeds', () => {
    expect(ambientMix({ ...base, speed: -50 }).windCutoff).toBe(ambientMix(base).windCutoff);
    expect(ambientMix({ ...base, speed: 9999 }).windGain).toBe(ambientMix({ ...base, speed: 150 }).windGain);
  });
});
