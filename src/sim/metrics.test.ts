import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig, type FlockSpawn } from './flock';
import { makeInfluence } from './influence';
import { polarization, meanNearestNeighborDistance } from './metrics';

const spawn = (over: Partial<FlockSpawn> = {}): FlockSpawn => ({
  count: 500, seed: 1, home: { x: 0, y: 0, z: 0 },
  halfX: 220, halfY: 130, halfZ: 220, floorY: -10000, ...over,
});

describe('polarization (3D)', () => {
  it('is ~1 when all birds share a heading', () => {
    const f = new Flock({ ...defaultConfig }, spawn({ count: 100, seed: 7 }));
    for (let i = 0; i < f.count; i++) { f.velX[i] = 5; f.velY[i] = 0; f.velZ[i] = 0; }
    expect(polarization(f)).toBeCloseTo(1, 5);
  });

  it('rises as the flock self-organizes', () => {
    const f = new Flock({ ...defaultConfig, alignmentWeight: 2 }, spawn({ seed: 3 }));
    const before = polarization(f);
    for (let s = 0; s < 1500; s++) f.step(1 / 60);
    expect(polarization(f)).toBeGreaterThan(before + 0.1);
  });
});

describe('predator disturbs the flock', () => {
  it('raises mean nearest-neighbor distance when active inside the flock', () => {
    const settle = new Flock({ ...defaultConfig }, spawn({ seed: 5 }));
    for (let s = 0; s < 600; s++) settle.step(1 / 60);
    const calm = meanNearestNeighborDistance(settle);

    const scared = new Flock({ ...defaultConfig }, spawn({ seed: 5 }));
    for (let s = 0; s < 600; s++) scared.step(1 / 60);
    const pred = makeInfluence({ active: true, role: 'predator', radius: 120, weight: 4, pos: { x: 0, y: 0, z: 0 } });
    for (let s = 0; s < 150; s++) scared.step(1 / 60, pred);

    expect(meanNearestNeighborDistance(scared)).toBeGreaterThan(calm);
  });
});
