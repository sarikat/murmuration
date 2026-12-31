import { describe, it, expect } from 'vitest';
import { RES, ResolutionGovernor, initialPixelRatio } from './adaptiveResolution';

describe('adaptive resolution', () => {
  it('caps the starting ratio lower on touch devices', () => {
    expect(initialPixelRatio(3, false)).toBe(RES.maxDesktop);
    expect(initialPixelRatio(3, true)).toBe(RES.maxTouch);
    expect(initialPixelRatio(1, true)).toBe(1);
  });

  it('holds steady while the frame rate is fine', () => {
    const g = new ResolutionGovernor(1.5);
    for (let i = 0; i < 100; i++) expect(g.sample(60, 0.5)).toBeNull();
    expect(g.ratio).toBe(1.5);
  });

  it('ignores a brief hitch', () => {
    const g = new ResolutionGovernor(1.5);
    expect(g.sample(20, 0.5)).toBeNull();
    expect(g.sample(60, 0.5)).toBeNull();
    expect(g.sample(20, 0.5)).toBeNull();
    expect(g.ratio).toBe(1.5);
  });

  it('steps down under sustained low fps, and stops at the floor', () => {
    const g = new ResolutionGovernor(1.5);
    const seen: number[] = [];
    for (let i = 0; i < 200; i++) { const r = g.sample(25, 0.5); if (r !== null) seen.push(r); }
    expect(seen[0]).toBe(1.25);
    expect(seen.at(-1)).toBe(RES.min);
    expect(g.ratio).toBe(RES.min);
  });
});
