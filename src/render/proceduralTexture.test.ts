import { describe, it, expect } from 'vitest';
import { stopsAt, radialGlow, cloudPuff, crescentMoon } from './proceduralTexture';

const alpha = (px: Uint8Array, size: number, x: number, y: number) => px[(y * size + x) * 4 + 3];

describe('procedural textures', () => {
  it('interpolates gradient stops and clamps at the ends', () => {
    const s = [[0, 1], [0.5, 0.2], [1, 0]] as const;
    expect(stopsAt(s, -1)).toBe(1);
    expect(stopsAt(s, 0.25)).toBeCloseTo(0.6);
    expect(stopsAt(s, 2)).toBe(0);
  });

  it('glow is opaque at the centre and clear at the corners', () => {
    const px = radialGlow(64, [[0, 1], [1, 0]]);
    expect(alpha(px, 64, 32, 32)).toBeGreaterThan(240);
    expect(alpha(px, 64, 0, 0)).toBe(0);
  });

  it('cloud puff is smooth: no speckle between neighbouring texels', () => {
    const n = 128, px = cloudPuff(n);
    expect(alpha(px, n, 64, 70)).toBeGreaterThan(200);
    expect(alpha(px, n, 0, 0)).toBe(0);
    let worst = 0;
    for (let y = 0; y < n; y++) for (let x = 1; x < n; x++) {
      worst = Math.max(worst, Math.abs(alpha(px, n, x, y) - alpha(px, n, x - 1, y)));
      const o = (y * n + x) * 4;
      expect(px[o]).toBe(255); expect(px[o + 1]).toBe(255); expect(px[o + 2]).toBe(255);
    }
    expect(worst).toBeLessThan(12);
  });

  it('moon: lit limb on the right, earthshine on the left, clear outside', () => {
    const n = 256, px = crescentMoon(n);
    const R = n * 0.42;
    const right = alpha(px, n, Math.round(n / 2 + R * 0.8), n / 2);
    const left = alpha(px, n, Math.round(n / 2 - R * 0.5), n / 2);
    expect(right).toBeGreaterThan(240);
    expect(left).toBeGreaterThan(5);
    expect(left).toBeLessThan(40);
    expect(alpha(px, n, 2, 2)).toBe(0);
  });
});
