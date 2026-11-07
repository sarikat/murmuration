import { describe, it, expect } from 'vitest';
import { WraithTrail, moteAlpha, moteSize, MAX_PARTICLES, MAX_SPAWN_PER_STEP, LIFE_MAX } from './wraithTrail';

describe('mote curves', () => {
  it('alpha is 0 at birth and death (no popping), positive between', () => {
    expect(moteAlpha(0)).toBe(0); expect(moteAlpha(1)).toBe(0);
    expect(moteAlpha(0.3)).toBeGreaterThan(0);
  });
  it('size grows monotonically — smoke expands', () => {
    let prev = -1;
    for (let u = 0; u <= 1; u += 0.05) { expect(moteSize(u)).toBeGreaterThan(prev); prev = moteSize(u); }
  });
});

describe('WraithTrail', () => {
  it('carries fractional emission (0.4 motes/frame still emits)', () => {
    const t = new WraithTrail();
    let n = 0;
    for (let i = 0; i < 10; i++) n += t.emitCount(24, 1 / 60);
    expect(n).toBe(4);
  });
  it('caps a stall', () => {
    expect(new WraithTrail().emitCount(1e6, 5)).toBe(MAX_SPAWN_PER_STEP);
  });
  it('a full pool overwrites the oldest instead of growing', () => {
    const t = new WraithTrail();
    for (let i = 0; i < MAX_PARTICLES + 10; i++) t.spawn(i, 0, 0, 0, 0, 0, 0);
    expect(t.x[0]).toBe(MAX_PARTICLES); // slot 0 now holds the 1025th spawn
  });
  it('motes slow down, drift up, and die', () => {
    const t = new WraithTrail(() => 0.5);
    t.spawn(0, 0, 0, 50, 0, 0, 0);
    t.step(0.2);
    expect(t.vx[0]).toBeLessThan(50);
    expect(t.vy[0]).toBeGreaterThan(0);
    for (let s = 0; s < 200; s++) t.step(1 / 60);
    expect(t.alive(0)).toBe(false);
    expect(LIFE_MAX).toBeLessThan(200 / 60);
  });
  it('rebase shifts every mote', () => {
    const t = new WraithTrail();
    t.spawn(100, 5, 200, 0, 0, 0, 0);
    t.applyOffset(40, -60);
    expect(t.x[0]).toBe(60); expect(t.z[0]).toBe(260); expect(t.y[0]).toBe(5);
  });
  it('is deterministic for a given rand', () => {
    const a = new WraithTrail(), b = new WraithTrail();
    for (let i = 0; i < 20; i++) { a.spawn(i, 0, 0, 1, 2, 3); b.spawn(i, 0, 0, 1, 2, 3); }
    expect(Array.from(a.vx)).toEqual(Array.from(b.vx));
  });
});
