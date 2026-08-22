// src/render/wraith.test.ts
import { describe, it, expect } from 'vitest';
import {
  initialWraithState, stepWraith, wraithVisuals, frayWeight,
  MAX_DISSOLVE, CHARGE_HALF_LIFE, RIM_MIN, RIM_MAX,
} from './wraith';

const FLAP_DELTA = 50;   // sim's flapImpulse
const FLAP_BURST = 0.9;  // playerBirdRenderer's wingbeat burst length
const DT = 1 / 60;

/** Advance `seconds` of glide (drag makes the speed delta negative). */
function glide(state = initialWraithState(), seconds = 1) {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = stepWraith(s, -0.4, DT);
  return s;
}

describe('stepWraith — effort raises solidity', () => {
  it('starts fully ghosted', () => {
    const s = initialWraithState();
    expect(s.solidity).toBe(0);
    expect(s.charge).toBe(0);
  });

  it('a single flap does NOT saturate solidity', () => {
    // If one flap pinned solidity to 1, ordinary cruising would hide the pass.
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    for (let i = 0; i < 10; i++) s = stepWraith(s, -0.4, DT); // let it settle in
    expect(s.solidity).toBeGreaterThan(0.05);
    expect(s.solidity).toBeLessThan(0.6);
  });

  it('sustained flapping reaches full solidity', () => {
    let s = initialWraithState();
    for (let beat = 0; beat < 8; beat++) {
      s = stepWraith(s, FLAP_DELTA, DT);            // the flap frame
      for (let i = 0; i < 12; i++) s = stepWraith(s, -0.4, DT); // 0.2s of coast
    }
    expect(s.solidity).toBeGreaterThan(0.9);
  });

  it('held throttle accumulates solidity more slowly than flapping', () => {
    let throttled = initialWraithState();
    for (let i = 0; i < 60; i++) throttled = stepWraith(throttled, 0.5, DT); // 1s of push
    const flapped = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    expect(throttled.solidity).toBeGreaterThan(0);
    expect(throttled.charge).toBeLessThan(flapped.charge);
  });

  it('materializes to ~95% of charge within 0.15s of a flap', () => {
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    const target = s.charge;
    for (let i = 0; i < Math.round(0.15 / DT); i++) s = stepWraith(s, -0.4, DT);
    expect(s.solidity).toBeGreaterThan(target * 0.85);
  });
});

describe('stepWraith — decay back to ghost', () => {
  it('ignores negative speed deltas (drag is not effort)', () => {
    const s = stepWraith(initialWraithState(), -50, DT);
    expect(s.charge).toBe(0);
  });

  it('decays toward the ghost floor over a long glide', () => {
    let s = initialWraithState();
    for (let beat = 0; beat < 8; beat++) s = stepWraith(s, FLAP_DELTA, DT);
    expect(glide(s, 8).solidity).toBeLessThan(0.05);
  });

  it('decays SLOWER than one wingbeat burst, so solidity cannot flicker mid-flap', () => {
    // Half-life must exceed FLAP_BURST or the bird strobes inside one animation.
    expect(CHARGE_HALF_LIFE).toBeGreaterThan(FLAP_BURST);
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    const peak = glide(s, 0.15).solidity;
    expect(glide(s, FLAP_BURST).solidity).toBeGreaterThan(peak * 0.4);
  });

  it('halves the charge over exactly one half-life', () => {
    let s = stepWraith(initialWraithState(), FLAP_DELTA, DT);
    const start = s.charge;
    expect(glide(s, CHARGE_HALF_LIFE).charge).toBeCloseTo(start / 2, 2);
  });
});

describe('stepWraith — numerical safety', () => {
  it('is a no-op at dt = 0', () => {
    const before = glide(stepWraith(initialWraithState(), FLAP_DELTA, DT), 0.2);
    const after = stepWraith(before, 0, 0);
    expect(after.solidity).toBeCloseTo(before.solidity, 12);
    expect(after.charge).toBeCloseTo(before.charge, 12);
  });

  it('clamps solidity and charge into [0,1] under absurd input', () => {
    let s = initialWraithState();
    for (let i = 0; i < 200; i++) s = stepWraith(s, 1e6, DT);
    expect(s.charge).toBeLessThanOrEqual(1);
    expect(s.solidity).toBeLessThanOrEqual(1);
    expect(s.solidity).toBeGreaterThanOrEqual(0);
  });

  it('never produces NaN', () => {
    let s = initialWraithState();
    for (let i = 0; i < 500; i++) s = stepWraith(s, i % 30 === 0 ? FLAP_DELTA : -0.4, DT);
    expect(Number.isFinite(s.solidity)).toBe(true);
    expect(Number.isFinite(s.charge)).toBe(true);
  });
});

describe('wraithVisuals', () => {
  it('is maximally dissolved when fully ghosted', () => {
    expect(wraithVisuals(0).dissolve).toBeCloseTo(MAX_DISSOLVE, 6);
  });

  it('is not dissolved at all when fully material', () => {
    expect(wraithVisuals(1).dissolve).toBe(0);
  });

  it('never dissolves the body core, however ghosted', () => {
    // The legibility floor is STRUCTURAL, not a cap on dissolve: frayWeight is
    // identically 0 over the body, and the shader front is
    // `aFray - (1 - dissolve)`, so body, head, beak and eyes cannot erode even
    // at full dissolve. This is what keeps the bird a bird.
    expect(frayWeight('body', 0, 0)).toBe(0);
    expect(frayWeight('body', 99, -99)).toBe(0);
    const front = 1 - wraithVisuals(0).dissolve;
    expect(frayWeight('body', 99, -99)).toBeLessThan(front);
    // ...and the shoulder end of each wing stays welded to it.
    expect(frayWeight('innerWing', 0, 0)).toBeLessThan(front);
  });

  it('carries the erosion front INBOARD of the wrist', () => {
    // Regression on the first playtest: a 0.65 cap parked the front exactly at
    // the wrist (aFray 0.35), so the inner wings, body and tail root were
    // arithmetically incapable of fraying. At the chase camera that left ~75%
    // of the silhouette hard-edged and the bird read as an ordinary bird.
    expect(1 - wraithVisuals(0).dissolve).toBeLessThan(0.35);
  });

  it('runs rim intensity OPPOSITE to solidity', () => {
    expect(wraithVisuals(0).rimIntensity).toBeCloseTo(RIM_MAX, 6);
    expect(wraithVisuals(1).rimIntensity).toBeCloseTo(RIM_MIN, 6);
  });

  it('keeps a rim floor so the bird stays legible against dusk fog', () => {
    expect(RIM_MIN).toBeGreaterThan(0);
    for (const s of [0, 0.25, 0.5, 0.75, 1]) {
      expect(wraithVisuals(s).rimIntensity).toBeGreaterThanOrEqual(RIM_MIN);
    }
  });
});

describe('frayWeight', () => {
  it('never frays the body', () => {
    expect(frayWeight('body', 0, 0)).toBe(0);
    expect(frayWeight('body', 2, 2)).toBe(0);
  });

  it('ramps the inner wing from the shoulder to the wrist', () => {
    expect(frayWeight('innerWing', 0, 0)).toBeCloseTo(0, 6);
    expect(frayWeight('innerWing', 1.5, 0)).toBeCloseTo(0.35, 6);
  });

  it('continues the outer wing from the wrist to the swept tip', () => {
    expect(frayWeight('outerWing', 0, 0)).toBeCloseTo(0.35, 6);
    expect(frayWeight('outerWing', 1.8, 0)).toBeCloseTo(1, 6);
  });

  it('is continuous across the wrist joint', () => {
    expect(frayWeight('outerWing', 0, 0)).toBeCloseTo(frayWeight('innerWing', 1.5, 0), 6);
  });

  it('ramps the tail from root to feather notches', () => {
    expect(frayWeight('tail', 0, 0)).toBeCloseTo(0, 6);
    expect(frayWeight('tail', 0, -1.38)).toBeCloseTo(1, 6);
  });

  it('clamps into [0,1] outside the authored extents', () => {
    expect(frayWeight('outerWing', 99, 0)).toBe(1);
    expect(frayWeight('innerWing', -99, 0)).toBe(0);
    expect(frayWeight('tail', 0, -99)).toBe(1);
  });
});
