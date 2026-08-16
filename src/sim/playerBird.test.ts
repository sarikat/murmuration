import { describe, it, expect } from 'vitest';
import { PlayerBird, defaultPlayerConfig, zeroControl, type ControlInput } from './playerBird';
import type { HeightSampler } from './terrain';

const run = (b: PlayerBird, steps: number, c: ControlInput) => {
  for (let s = 0; s < steps; s++) b.step(1 / 60, c);
};

const flatGround = (y: number): HeightSampler => ({ heightAt: () => y });

describe('PlayerBird trajectory', () => {
  it('flies straight forward (+Z) with zero input', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 120, zeroControl());
    expect(b.pos.z).toBeGreaterThan(50);
    expect(Math.abs(b.pos.x)).toBeLessThan(1e-3);
    expect(Math.abs(b.pos.y)).toBeLessThan(1e-3);
  });

  it('curves when yaw is held (heading rotates away from straight)', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 120, { ...zeroControl(), yaw: 1 });
    expect(Math.abs(b.yaw)).toBeGreaterThan(0.5);
    expect(Math.abs(b.pos.x)).toBeGreaterThan(1); // deviated from the straight +Z line
  });

  it('gains altitude with positive pitch (nose up)', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 120, { ...zeroControl(), pitch: 1 });
    expect(b.pos.y).toBeGreaterThan(1);
  });

  it('clamps speed to [minSpeed, maxSpeed]', () => {
    // Flapping every step saturates at maxSpeed (drag can't keep up).
    const fast = new PlayerBird(defaultPlayerConfig);
    run(fast, 600, { ...zeroControl(), flap: true });
    expect(fast.speed).toBeCloseTo(defaultPlayerConfig.maxSpeed, 5);
    // Full reverse throttle bottoms out at the glide floor.
    const slow = new PlayerBird(defaultPlayerConfig);
    run(slow, 600, { ...zeroControl(), throttle: -1 });
    expect(slow.speed).toBeCloseTo(defaultPlayerConfig.minSpeed, 5);
  });

  it('flap adds a speed impulse', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    const before = b.speed;
    b.step(1 / 60, { ...zeroControl(), flap: true });
    expect(b.speed).toBeGreaterThan(before);
  });

  it('flap surges, then glides back down toward the floor (real-bird feel)', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 120, zeroControl());          // settle into a glide
    const glide = b.speed;
    b.step(1 / 60, { ...zeroControl(), flap: true });
    expect(b.speed).toBeGreaterThan(glide); // the wingbeat surges forward
    const boosted = b.speed;
    run(b, 600, zeroControl());          // coast, no more flapping
    expect(b.speed).toBeLessThan(boosted);  // speed bleeds off
    expect(b.speed).toBeCloseTo(defaultPlayerConfig.minSpeed, 0); // settles to the glide floor
  });

  it('is deterministic for the same control stream', () => {
    const a = new PlayerBird(defaultPlayerConfig);
    const b = new PlayerBird(defaultPlayerConfig);
    for (let s = 0; s < 200; s++) {
      const c = { yaw: Math.sin(s / 7), pitch: Math.cos(s / 11) * 0.5, throttle: 0.3, flap: s % 20 === 0 };
      a.step(1 / 60, c); b.step(1 / 60, c);
    }
    expect([a.pos.x, a.pos.y, a.pos.z]).toEqual([b.pos.x, b.pos.y, b.pos.z]);
  });

  it('flies unbounded horizontally (no X/Z clamps)', () => {
    const b = new PlayerBird(defaultPlayerConfig, {}, flatGround(-1000));
    run(b, 2000, { ...zeroControl(), throttle: 1 }); // fly hard forever (+Z)
    expect(b.pos.z).toBeGreaterThan(1000); // far past the old ±220 box
  });

  it('never goes below terrain + 6, even in a full-stick dive', () => {
    const b = new PlayerBird(defaultPlayerConfig, { y: 100 }, flatGround(-100));
    for (let s = 0; s < 1200; s++) {
      b.step(1 / 60, { ...zeroControl(), pitch: -1, throttle: 1 });
      expect(b.pos.y).toBeGreaterThanOrEqual(-100 + 6 - 1e-6);
    }
  });

  it('pitch recovers near the ground (gentle pull-up, no crash)', () => {
    // Start just above the ground margin, gliding level.
    const b = new PlayerBird(defaultPlayerConfig, { y: -80 }, flatGround(-100));
    run(b, 180, zeroControl());
    expect(b.pitch).toBeGreaterThan(0);      // nose blended upward
    expect(b.pos.y).toBeGreaterThan(-80);    // and the bird climbed away
  });

  it('soft ceiling keeps altitude at or below the hard cap', () => {
    const b = new PlayerBird(defaultPlayerConfig, { y: 300 }, flatGround(-1000));
    for (let s = 0; s < 1200; s++) {
      b.step(1 / 60, { ...zeroControl(), pitch: 1, flap: s % 10 === 0 });
      expect(b.pos.y).toBeLessThanOrEqual(450 + 1e-6);
    }
  });

  it('auto-banks into a held turn and levels out when released', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 60, { ...zeroControl(), yaw: 1 }); // hold a right turn -> roll toward -maxBank
    expect(b.roll).toBeLessThan(-0.3);
    run(b, 120, zeroControl());               // release -> roll decays back to level
    expect(Math.abs(b.roll)).toBeLessThan(0.05);
  });
});
