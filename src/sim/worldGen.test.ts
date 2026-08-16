import { describe, it, expect } from 'vitest';
import { CHUNK_SIZE, REGION_SIZE, treesForChunk, flockSpecForRegion } from './worldGen';
import { Terrain, defaultTerrainConfig } from './terrain';

const terrain = new Terrain({ seed: 1, ...defaultTerrainConfig });

describe('world constants', () => {
  it('region size is an exact multiple of chunk size (rebase alignment)', () => {
    expect(REGION_SIZE % CHUNK_SIZE).toBe(0);
  });
});

describe('treesForChunk', () => {
  it('is deterministic', () => {
    expect(treesForChunk(3, -7, 42, terrain)).toEqual(treesForChunk(3, -7, 42, terrain));
  });
  it('differs per chunk and per seed', () => {
    const a = treesForChunk(0, 0, 42, terrain);
    expect(a).not.toEqual(treesForChunk(1, 0, 42, terrain));
    expect(a).not.toEqual(treesForChunk(0, 0, 43, terrain));
  });
  it('keeps counts in [20, 50] and trees inside the chunk footprint', () => {
    for (const [cx, cz] of [[0, 0], [-5, 9], [100, -100]] as const) {
      const trees = treesForChunk(cx, cz, 7, terrain);
      expect(trees.length).toBeGreaterThanOrEqual(20);
      expect(trees.length).toBeLessThanOrEqual(50);
      for (const t of trees) {
        expect(t.x).toBeGreaterThanOrEqual(cx * CHUNK_SIZE);
        expect(t.x).toBeLessThan((cx + 1) * CHUNK_SIZE);
        expect(t.z).toBeGreaterThanOrEqual(cz * CHUNK_SIZE);
        expect(t.z).toBeLessThan((cz + 1) * CHUNK_SIZE);
        expect(t.y).toBe(terrain.heightAt(t.x, t.z));
        expect(t.height).toBeGreaterThanOrEqual(18);
        expect(t.height).toBeLessThanOrEqual(35);
        expect(t.radius).toBeGreaterThanOrEqual(5);
        expect(t.radius).toBeLessThanOrEqual(9);
      }
    }
  });
});

describe('flockSpecForRegion', () => {
  it('is deterministic (including the null case)', () => {
    for (let rx = -4; rx <= 4; rx++) {
      for (let rz = -4; rz <= 4; rz++) {
        expect(flockSpecForRegion(rx, rz, 9, terrain)).toEqual(flockSpecForRegion(rx, rz, 9, terrain));
      }
    }
  });
  it('spawns flocks in roughly 45% of regions', () => {
    let n = 0, total = 0;
    for (let rx = -10; rx < 10; rx++) {
      for (let rz = -10; rz < 10; rz++) {
        total++;
        if (flockSpecForRegion(rx, rz, 3, terrain)) n++;
      }
    }
    expect(n / total).toBeGreaterThan(0.3);
    expect(n / total).toBeLessThan(0.6);
  });
  it('produces sane specs: count range, home inside region, floor above terrain', () => {
    let checked = 0;
    for (let rx = -6; rx <= 6 && checked < 10; rx++) {
      for (let rz = -6; rz <= 6 && checked < 10; rz++) {
        const s = flockSpecForRegion(rx, rz, 11, terrain);
        if (!s) continue;
        checked++;
        expect(s.count).toBeGreaterThanOrEqual(300);
        expect(s.count).toBeLessThanOrEqual(600);
        expect(s.home.x).toBeGreaterThanOrEqual(rx * REGION_SIZE);
        expect(s.home.x).toBeLessThan((rx + 1) * REGION_SIZE);
        expect(s.home.z).toBeGreaterThanOrEqual(rz * REGION_SIZE);
        expect(s.home.z).toBeLessThan((rz + 1) * REGION_SIZE);
        const tMax = terrain.maxHeightIn(s.home.x, s.home.z, Math.max(s.halfX, s.halfZ));
        expect(s.floorY).toBeCloseTo(tMax + 30, 6);
        expect(s.home.y).toBeGreaterThanOrEqual(tMax + 120);
        expect(s.home.y).toBeLessThanOrEqual(tMax + 180);
        // Roam floor sits below the home so birds have vertical room.
        expect(s.floorY).toBeLessThan(s.home.y);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
