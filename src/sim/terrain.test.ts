import { describe, it, expect } from 'vitest';
import { Terrain, defaultTerrainConfig } from './terrain';

const make = (seed = 1) => new Terrain({ seed, ...defaultTerrainConfig });

describe('Terrain', () => {
  it('is deterministic: same seed -> same heights everywhere', () => {
    const a = make(7);
    const b = make(7);
    for (const [x, z] of [[0, 0], [12345.6, -9876.5], [-100000, 250000]]) {
      expect(a.heightAt(x, z)).toBe(b.heightAt(x, z));
    }
  });

  it('different seeds differ', () => {
    expect(make(1).heightAt(500, 500)).not.toBe(make(2).heightAt(500, 500));
  });

  it('heights stay within baseY ± amplitude', () => {
    const t = make(3);
    const { baseY, amplitude } = t.cfg;
    for (let i = 0; i < 400; i++) {
      const h = t.heightAt(i * 137.7 - 30000, i * -91.3 + 12000);
      expect(h).toBeGreaterThanOrEqual(baseY - amplitude);
      expect(h).toBeLessThanOrEqual(baseY + amplitude);
    }
  });

  it('is continuous over small steps', () => {
    const t = make(4);
    for (const p of [0, -641.2, 99999.9]) {
      const h0 = t.heightAt(p, p);
      const h1 = t.heightAt(p + 0.1, p);
      expect(Math.abs(h1 - h0)).toBeLessThan(1);
    }
  });

  it('maxHeightIn is >= sampled interior heights and deterministic', () => {
    const t = make(5);
    const max = t.maxHeightIn(1000, -2000, 200);
    expect(max).toBe(make(5).maxHeightIn(1000, -2000, 200));
    // The max over the sample grid dominates arbitrary grid-point samples.
    for (let i = 0; i <= 8; i++) {
      const h = t.heightAt(1000 - 200 + (400 * i) / 8, -2000);
      expect(max).toBeGreaterThanOrEqual(h);
    }
    expect(max).toBeGreaterThanOrEqual(t.heightAt(1000, -2000));
  });
});
