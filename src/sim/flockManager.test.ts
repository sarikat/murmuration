import { describe, it, expect } from 'vitest';
import { FlockManager } from './flockManager';
import { defaultConfig } from './flock';
import { Terrain, defaultTerrainConfig } from './terrain';
import { flockSpecForRegion, REGION_SIZE } from './worldGen';
import { makeInfluence } from './influence';

const SEED = 1;
const terrain = new Terrain({ seed: SEED, ...defaultTerrainConfig });
const make = () => new FlockManager({ ...defaultConfig }, terrain, SEED);
const DT = 1 / 60;

/** First region with a flock, scanning outward from the origin. */
function firstFlockRegion(): { rx: number; rz: number } {
  for (let r = 0; r < 10; r++) {
    for (let rx = -r; rx <= r; rx++) {
      for (let rz = -r; rz <= r; rz++) {
        if (Math.max(Math.abs(rx), Math.abs(rz)) !== r) continue;
        if (flockSpecForRegion(rx, rz, SEED, terrain)) return { rx, rz };
      }
    }
  }
  throw new Error('no flock region found near origin');
}

describe('FlockManager', () => {
  it('activates at most 3 flocks near the center', () => {
    const m = make();
    m.update(DT, { x: 0, y: 0, z: 0 });
    expect(m.active.size).toBeGreaterThan(0);
    expect(m.active.size).toBeLessThanOrEqual(3);
    expect(m.totalBirds()).toBe([...m.active.values()].reduce((s, f) => s + f.count, 0));
  });

  it('same seed + same walk path -> identical bird state', () => {
    const walk = (m: FlockManager) => {
      const inf = makeInfluence({ active: true, role: 'predator' });
      const pos = { x: 0, y: 0, z: 0 };
      for (let s = 0; s < 400; s++) {
        pos.x = s * 4; // fly +X at 240 u/s
        inf.pos = { x: pos.x, y: 0, z: 0 };
        m.update(DT, pos, inf);
      }
    };
    const a = make();
    const b = make();
    walk(a); walk(b);
    expect([...a.active.keys()]).toEqual([...b.active.keys()]);
    for (const key of a.active.keys()) {
      const fa = a.active.get(key)!;
      const fb = b.active.get(key)!;
      expect(Array.from(fa.posX)).toEqual(Array.from(fb.posX));
      expect(Array.from(fa.posY)).toEqual(Array.from(fb.posY));
      expect(Array.from(fa.posZ)).toEqual(Array.from(fb.posZ));
    }
  });

  it('deactivates far flocks and regenerates an identical initial flock on return', () => {
    const { rx, rz } = firstFlockRegion();
    const spec = flockSpecForRegion(rx, rz, SEED, terrain)!;
    const near = { x: spec.home.x, y: 0, z: spec.home.z };
    const far = { x: spec.home.x + 6000, y: 0, z: spec.home.z };
    const key = `${rx},${rz}`;

    const m = make();
    m.update(DT, near);
    expect(m.active.has(key)).toBe(true);
    const firstGen = m.active.get(key)!;

    // Walk far away: the flock deactivates (scan happens every 30 steps).
    for (let s = 0; s < 60; s++) m.update(DT, far);
    expect(m.active.has(key)).toBe(false);

    // Return: a NEW flock instance regenerates from the same deterministic spec.
    for (let s = 0; s < 60; s++) m.update(DT, near);
    expect(m.active.has(key)).toBe(true);
    const secondGen = m.active.get(key)!;
    expect(secondGen).not.toBe(firstGen);
    expect(secondGen.home).toEqual(firstGen.home);
    expect(secondGen.count).toBe(firstGen.count);
    // The whole journey replayed on a second manager lands in an identical state.
    const m2 = make();
    m2.update(DT, near);
    for (let s = 0; s < 60; s++) m2.update(DT, far);
    for (let s = 0; s < 60; s++) m2.update(DT, near);
    expect(Array.from(secondGen.posX)).toEqual(Array.from(m2.active.get(key)!.posX));
    expect(Array.from(secondGen.posY)).toEqual(Array.from(m2.active.get(key)!.posY));
  });

  it('nearestTo returns the closest active flock', () => {
    const m = make();
    m.update(DT, { x: 0, y: 0, z: 0 });
    const pos = { x: 0, y: 0, z: 0 };
    const nearest = m.nearestTo(pos);
    expect(nearest).not.toBeNull();
    for (const f of m.active.values()) {
      const dN = Math.hypot(nearest!.home.x - pos.x, nearest!.home.z - pos.z);
      const d = Math.hypot(f.home.x - pos.x, f.home.z - pos.z);
      expect(dN).toBeLessThanOrEqual(d);
    }
  });

  it('applyOffset preserves region identity and relative geometry', () => {
    const a = make();
    const b = make();
    a.update(DT, { x: 0, y: 0, z: 0 });
    b.update(DT, { x: 0, y: 0, z: 0 });
    const shift = 2 * REGION_SIZE;
    b.applyOffset(shift, -shift);
    // Same regions stay active, and relative geometry (bird minus home) is preserved.
    expect([...b.active.keys()]).toEqual([...a.active.keys()]);
    for (const key of a.active.keys()) {
      const fa = a.active.get(key)!;
      const fb = b.active.get(key)!;
      expect(fb.home.x).toBeCloseTo(fa.home.x - shift, 6);
      expect(fb.home.z).toBeCloseTo(fa.home.z + shift, 6);
      // Vertical quantities are absolute — a horizontal rebase can't touch them.
      expect(fb.home.y).toBe(fa.home.y);
      expect(fb.floorY).toBe(fa.floorY);
      for (let i = 0; i < fa.count; i++) {
        expect(fb.posX[i] - fb.home.x).toBeCloseTo(fa.posX[i] - fa.home.x, 3);
        expect(fb.posZ[i] - fb.home.z).toBeCloseTo(fa.posZ[i] - fa.home.z, 3);
        expect(fb.posY[i]).toBe(fa.posY[i]);
      }
    }
    // Scanning keeps working in the shifted frame (same absolute center).
    for (let s = 0; s < 60; s++) b.update(DT, { x: -shift, y: 0, z: shift });
    expect([...b.active.keys()]).toEqual([...a.active.keys()]);
  });
});

describe('FlockManager.flocksWithin', () => {
  it('lists active and inactive flocks within range, flagged, nearest first', () => {
    const m = make();
    m.update(DT, { x: 0, y: 0, z: 0 });
    const far = m.flocksWithin({ x: 0, y: 0, z: 0 }, 6000);
    expect(far.filter((f) => f.active).length).toBe(m.active.size);
    expect(far.some((f) => !f.active)).toBe(true);
    for (const f of far) {
      expect(f.active).toBe(m.active.has(`${f.spec.rx},${f.spec.rz}`));
      expect(f.d).toBeLessThanOrEqual(6000);
    }
    for (let i = 1; i < far.length; i++) expect(far[i].d).toBeGreaterThanOrEqual(far[i - 1].d);
  });

  it('survives a floating-origin rebase (same flocks, shifted homes)', () => {
    const m = make();
    m.update(DT, { x: 0, y: 0, z: 0 });
    const before = m.flocksWithin({ x: 0, y: 0, z: 0 }, 6000);
    const dx = REGION_SIZE * 3, dz = -REGION_SIZE * 2;
    m.applyOffset(dx, dz);
    const after = m.flocksWithin({ x: -dx, y: 0, z: -dz }, 6000);
    expect(after.map((f) => f.spec.seed)).toEqual(before.map((f) => f.spec.seed));
    expect(after[0].home.x).toBeCloseTo(before[0].home.x - dx, 6);
    expect(after[0].home.z).toBeCloseTo(before[0].home.z - dz, 6);
  });
});
