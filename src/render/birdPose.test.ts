import { describe, it, expect } from 'vitest';
import { lerpPose, makePose, copyPose } from './birdPose';
import { PlayerBird, defaultPlayerConfig } from '../sim/playerBird';

describe('lerpPose', () => {
  const bird = new PlayerBird(defaultPlayerConfig, { y: 100 });
  const prev = makePose(bird);
  bird.step(1 / 60, { yaw: 1, pitch: 0.5, throttle: 1, flap: true });
  const out = makePose(bird);

  it('alpha 0 = previous step, alpha 1 = current step', () => {
    expect(lerpPose(out, prev, bird, 0).pos).toEqual(prev.pos);
    expect(lerpPose(out, prev, bird, 1).pos).toEqual(bird.pos);
    expect(lerpPose(out, prev, bird, 1).roll).toBe(bird.roll);
  });

  it('alpha 0.5 is the midpoint', () => {
    lerpPose(out, prev, bird, 0.5);
    expect(out.pos.z).toBeCloseTo((prev.pos.z + bird.pos.z) / 2, 10);
    expect(out.roll).toBeCloseTo((prev.roll + bird.roll) / 2, 10);
  });

  it('speed is never blended (flap detection needs the raw jump)', () => {
    expect(lerpPose(out, prev, bird, 0).speed).toBe(bird.speed);
  });

  it('clamps alpha outside [0,1]', () => {
    expect(lerpPose(out, prev, bird, 2).pos).toEqual(bird.pos);
    expect(lerpPose(out, prev, bird, -1).pos).toEqual(prev.pos);
  });

  it('copyPose does not alias', () => {
    const c = makePose(prev);
    copyPose(c, bird);
    bird.pos.x += 5;
    expect(c.pos.x).not.toBe(bird.pos.x);
  });
});
