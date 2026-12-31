import { describe, it, expect } from 'vitest';
import { STICK, stickAxis, stickToControl, clampKnob, isTap } from './touchStick';

describe('touch stick', () => {
  it('ignores a resting thumb inside the deadzone', () => {
    expect(stickAxis(0)).toBe(0);
    expect(stickAxis(STICK.deadzone)).toBe(0);
    expect(stickAxis(-STICK.deadzone)).toBe(0);
  });

  it('reaches full deflection at the rim and stays there beyond it', () => {
    expect(stickAxis(STICK.reach)).toBeCloseTo(1);
    expect(stickAxis(STICK.reach * 3)).toBeCloseTo(1);
    expect(stickAxis(-STICK.reach * 3)).toBeCloseTo(-1);
  });

  it('is monotonic and softer than linear near the centre', () => {
    let prev = 0;
    for (let d = 0; d <= STICK.reach; d += 2) {
      const v = stickAxis(d);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    const half = STICK.deadzone + (STICK.reach - STICK.deadzone) / 2;
    expect(stickAxis(half)).toBeLessThan(0.5);
  });

  it('horizontal drag is inverted (drag right banks left); drag up pulls the nose up', () => {
    const r = stickToControl(STICK.reach, 0);
    expect(r.yaw).toBeLessThan(-0.99);
    expect(r.pitch).toBeCloseTo(0);
    const up = stickToControl(0, -STICK.reach);
    expect(up.pitch).toBeCloseTo(STICK.pitchGain);
    expect(up.yaw).toBeCloseTo(0);
  });

  it('keeps the knob inside the ring', () => {
    const k = clampKnob(300, 400, 50);
    expect(Math.hypot(k.x, k.y)).toBeCloseTo(50);
    expect(k.x / k.y).toBeCloseTo(300 / 400);
    expect(clampKnob(10, 0, 50)).toEqual({ x: 10, y: 0 });
  });

  it('tells a tap from a drag or a hold', () => {
    expect(isTap(120, 3)).toBe(true);
    expect(isTap(120, 40)).toBe(false);
    expect(isTap(600, 2)).toBe(false);
  });
});
