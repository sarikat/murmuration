// src/render/environment/moods.test.ts
import { describe, it, expect } from 'vitest';
import {
  MOODS, sunPosition, keyLightDirection, MOON_HANDOVER_HI, MOON_HANDOVER_LO, lerpColor, lerpMood, crossfadeT, nextMoodIndex, type Mood,
} from './moods';

describe('MOODS presets', () => {
  it('has exactly dawn, golden, dusk in order', () => {
    expect(MOODS.map((m) => m.name)).toEqual(['dawn', 'golden', 'dusk', 'night']);
  });
  it('every mood is fully specified (no NaN, sane fog ordering)', () => {
    for (const m of MOODS) {
      expect(Number.isFinite(m.sky.elevation)).toBe(true);
      expect(Number.isFinite(m.sky.azimuth)).toBe(true);
      expect(m.fog.near).toBeLessThan(m.fog.far);
      expect(m.key.intensity).toBeGreaterThan(0);
      expect(m.flockTint).toBeGreaterThanOrEqual(0);
      expect(m.flockTint).toBeLessThanOrEqual(0xffffff);
      expect(m.terrain.color).toBeGreaterThanOrEqual(0);
      expect(m.terrain.color).toBeLessThanOrEqual(0xffffff);
      expect(m.trees.color).toBeGreaterThanOrEqual(0);
      expect(m.trees.color).toBeLessThanOrEqual(0xffffff);
    }
  });
  it('fog haze fully forms within streaming range (far <= 1600 < load radius)', () => {
    for (const m of MOODS) expect(m.fog.far).toBeLessThanOrEqual(1600);
  });
});

describe('sunPosition', () => {
  it('is a unit vector (radius 1) matching three\'s spherical convention', () => {
    const p = sunPosition(0, 0); // horizon, azimuth 0
    const len = Math.hypot(p.x, p.y, p.z);
    expect(len).toBeCloseTo(1, 6);
    // elevation 0 -> phi 90deg -> y ~ 0; azimuth 0 -> z = +1
    expect(p.y).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(1, 6);
  });
  it('rises as elevation increases (y grows)', () => {
    expect(sunPosition(60, 0).y).toBeGreaterThan(sunPosition(10, 0).y);
  });
  it('maps azimuth into the x/z plane (90deg -> +x)', () => {
    const p = sunPosition(0, 90);
    expect(p.x).toBeCloseTo(1, 6);
    expect(p.z).toBeCloseTo(0, 6);
  });
});

describe('lerpColor', () => {
  it('returns the endpoints at t=0 and t=1', () => {
    expect(lerpColor(0x000000, 0xffffff, 0)).toBe(0x000000);
    expect(lerpColor(0x000000, 0xffffff, 1)).toBe(0xffffff);
  });
  it('blends channels at t=0.5', () => {
    // 0x000000 -> 0x204060 midpoint is 0x102030
    expect(lerpColor(0x000000, 0x204060, 0.5)).toBe(0x102030);
  });
  it('clamps t outside [0,1] to the endpoints', () => {
    expect(lerpColor(0x102030, 0x405060, -1)).toBe(0x102030);
    expect(lerpColor(0x102030, 0x405060, 2)).toBe(0x405060);
  });
});

describe('lerpMood', () => {
  const a: Mood = MOODS[0], b: Mood = MOODS[2];
  it('returns a at t=0 and b at t=1 (by value)', () => {
    expect(lerpMood(a, b, 0).sky.elevation).toBeCloseTo(a.sky.elevation, 6);
    expect(lerpMood(a, b, 1).fog.far).toBeCloseTo(b.fog.far, 6);
  });
  it('interpolates numeric fields at the midpoint', () => {
    const m = lerpMood(a, b, 0.5);
    expect(m.sky.elevation).toBeCloseTo((a.sky.elevation + b.sky.elevation) / 2, 6);
    expect(m.fog.near).toBeCloseTo((a.fog.near + b.fog.near) / 2, 6);
  });
  it('blends terrain and tree colors', () => {
    expect(lerpMood(a, b, 0).terrain.color).toBe(a.terrain.color);
    expect(lerpMood(a, b, 1).terrain.color).toBe(b.terrain.color);
    expect(lerpMood(a, b, 0).trees.color).toBe(a.trees.color);
    expect(lerpMood(a, b, 1).trees.color).toBe(b.trees.color);
  });
  it('flips the reported name at the t=0.5 boundary', () => {
    expect(lerpMood(a, b, 0.499).name).toBe(a.name);
    expect(lerpMood(a, b, 0.5).name).toBe(b.name);
  });
});

describe('crossfadeT', () => {
  it('clamps to [0,1] over the duration', () => {
    expect(crossfadeT(0, 2)).toBe(0);
    expect(crossfadeT(1, 2)).toBeCloseTo(0.5, 6);
    expect(crossfadeT(2, 2)).toBe(1);
    expect(crossfadeT(5, 2)).toBe(1);
  });
  it('treats a zero/negative duration as an instant switch', () => {
    expect(crossfadeT(0, 0)).toBe(1);
    expect(crossfadeT(1, -2)).toBe(1);
  });
});

describe('nextMoodIndex', () => {
  it('wraps around the mood list', () => {
    expect(nextMoodIndex(0, MOODS.length)).toBe(1);
    expect(nextMoodIndex(MOODS.length - 1, MOODS.length)).toBe(0);
  });
});

describe('wraithRim', () => {
  it('is specified as a valid colour on every mood', () => {
    for (const m of MOODS) {
      expect(m.wraithRim).toBeGreaterThanOrEqual(0);
      expect(m.wraithRim).toBeLessThanOrEqual(0xffffff);
    }
  });

  it('sits above the mood fog in luminance so the dissolve edge separates', () => {
    // A rim darker than the haze it is seen against would sink into it.
    const lum = (hex: number) =>
      0.2126 * ((hex >> 16) & 0xff) + 0.7152 * ((hex >> 8) & 0xff) + 0.0722 * (hex & 0xff);
    for (const m of MOODS) expect(lum(m.wraithRim)).toBeGreaterThan(lum(m.fog.color));
  });

  it('is interpolated by lerpMood so it crossfades with the rest of the mood', () => {
    const a = MOODS[0], b = MOODS[2];
    expect(lerpMood(a, b, 0).wraithRim).toBe(a.wraithRim);
    expect(lerpMood(a, b, 1).wraithRim).toBe(b.wraithRim);
    expect(lerpMood(a, b, 0.5).wraithRim).toBe(lerpColor(a.wraithRim, b.wraithRim, 0.5));
  });
});

describe('night + moon handover', () => {
  it('only night is fully starry; stars stay in 0..1', () => {
    for (const m of MOODS) { expect(m.stars).toBeGreaterThanOrEqual(0); expect(m.stars).toBeLessThanOrEqual(1); }
    expect(MOODS.find((m) => m.name === 'night')!.stars).toBe(1);
    expect(MOODS.find((m) => m.name === 'dawn')!.stars).toBe(0);
  });
  it('key light is the sun while it is up', () => {
    const k = keyLightDirection(9, 165), s = sunPosition(9, 165);
    expect(k.x).toBeCloseTo(s.x); expect(k.y).toBeCloseTo(s.y); expect(k.z).toBeCloseTo(s.z);
  });
  it('after sunset the key light comes from above (the moon), never from under the world', () => {
    for (const m of MOODS) expect(keyLightDirection(m.sky.elevation, m.sky.azimuth).y).toBeGreaterThan(0);
    expect(keyLightDirection(-6, 150).y).toBeGreaterThan(0.15); // a low, raking moon — but above the world
  });
  it('the handover is continuous (no light jump mid-crossfade)', () => {
    let prev = keyLightDirection(MOON_HANDOVER_HI + 1, 150);
    for (let e = MOON_HANDOVER_HI + 1; e >= MOON_HANDOVER_LO - 1; e -= 0.05) {
      const k = keyLightDirection(e, 150);
      expect(Math.hypot(k.x - prev.x, k.y - prev.y, k.z - prev.z)).toBeLessThan(0.01); // < ~0.6° per 0.05° of sun
      expect(Math.hypot(k.x, k.y, k.z)).toBeCloseTo(1);
      prev = k;
    }
  });
});
