import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig } from './flock';
import { makeInfluence } from './influence';
import { meanNearestNeighborDistance } from './metrics';

const settle = (seed: number, steps = 600) => {
  const f = new Flock({ ...defaultConfig }, {
    count: 500, seed, home: { x: 0, y: 0, z: 0 },
    halfX: 220, halfY: 130, halfZ: 220, floorY: -10000,
  });
  for (let s = 0; s < steps; s++) f.step(1 / 60);
  return f;
};

describe('predator influence', () => {
  it('raises nearest-neighbor distance when active inside the flock', () => {
    const calm = meanNearestNeighborDistance(settle(5));
    const f = settle(5);
    const pred = makeInfluence({ active: true, role: 'predator', radius: 120, weight: 4, pos: { x: 0, y: 0, z: 0 } });
    for (let s = 0; s < 150; s++) f.step(1 / 60, pred);
    expect(meanNearestNeighborDistance(f)).toBeGreaterThan(calm);
  });
});

describe('peer influence', () => {
  it('pulls nearby birds toward the peer heading (you can lead)', () => {
    // A peer flying strongly along +X at the flock center should raise the flock's
    // mean velocity X-component over time.
    const f = settle(5);
    const meanVX = (fl: Flock) => { let s = 0; for (let i = 0; i < fl.count; i++) s += fl.velX[i]; return s / fl.count; };
    const before = meanVX(f);
    const peer = makeInfluence({
      active: true, role: 'peer', radius: 200, weight: 2.5,
      pos: { x: 0, y: 0, z: 0 }, vel: { x: 150, y: 0, z: 0 },
    });
    for (let s = 0; s < 300; s++) f.step(1 / 60, peer);
    expect(meanVX(f)).toBeGreaterThan(before + 5);
  });
});
