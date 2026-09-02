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

  it('yaw: 1 ("steer right") curves toward +X and banks right-wing-down — the two must agree', () => {
    // Regression test: the coordinated-turn math and the wing-bank visual are
    // computed from opposite-signed expressions (see the sign note in
    // playerBird.ts step()); it is possible for either to flip independently
    // and still pass a magnitude-only test, producing a bird that visually
    // banks one way while actually curving the other. Pin both signs and their
    // agreement directly.
    const right = new PlayerBird(defaultPlayerConfig);
    run(right, 90, { ...zeroControl(), yaw: 1 });
    expect(right.pos.x).toBeGreaterThan(1);   // curved toward +X (screen-right, chase cam)
    expect(right.roll).toBeLessThan(-0.1);    // right wing down (negative roll, per the renderer)

    const left = new PlayerBird(defaultPlayerConfig);
    run(left, 90, { ...zeroControl(), yaw: -1 });
    expect(left.pos.x).toBeLessThan(-1);      // curved toward -X
    expect(left.roll).toBeGreaterThan(0.1);   // left wing down (positive roll)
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

  it('roll has momentum: does not snap to the target bank in a single step', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    b.step(1 / 60, { ...zeroControl(), yaw: 1 });
    // A spring easing from rest moves gently at first, nowhere near -maxBank yet.
    expect(b.roll).toBeLessThan(0);
    expect(b.roll).toBeGreaterThan(-defaultPlayerConfig.maxBank * 0.3);
  });

  it('coordinated turn: heading keeps changing after yaw is released while still banked', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 30, { ...zeroControl(), yaw: 1 }); // bank into a turn (half a second)
    const yawAtRelease = b.yaw;
    run(b, 10, zeroControl());                // release the stick — still banked
    expect(b.roll).toBeLessThan(-0.1);        // the bank hasn't leveled out yet
    expect(Math.abs(b.yaw)).toBeGreaterThan(Math.abs(yawAtRelease)); // but the turn continued
  });

  it('a tighter bank turns faster (coordinated turn scales with roll)', () => {
    const shallow = new PlayerBird(defaultPlayerConfig);
    run(shallow, 20, { ...zeroControl(), yaw: 0.3 });
    const shallowRoll = shallow.roll;
    const shallowYawBefore = shallow.yaw;
    shallow.step(1 / 60, { ...zeroControl(), yaw: 0.3 });
    const shallowRate = Math.abs(shallow.yaw - shallowYawBefore);

    const steep = new PlayerBird(defaultPlayerConfig);
    run(steep, 20, { ...zeroControl(), yaw: 1 });
    const steepRoll = steep.roll;
    const steepYawBefore = steep.yaw;
    steep.step(1 / 60, { ...zeroControl(), yaw: 1 });
    const steepRate = Math.abs(steep.yaw - steepYawBefore);

    expect(Math.abs(steepRoll)).toBeGreaterThan(Math.abs(shallowRoll));
    expect(steepRate).toBeGreaterThan(shallowRate);
  });

  it('pulling up while banked tightens the turn ("loading" it)', () => {
    const withoutPull = new PlayerBird(defaultPlayerConfig);
    run(withoutPull, 30, { ...zeroControl(), yaw: 1 }); // bank in first
    const y0 = withoutPull.yaw;
    withoutPull.step(1 / 60, { ...zeroControl(), yaw: 1 });
    const rateWithoutPull = Math.abs(withoutPull.yaw - y0);

    const withPull = new PlayerBird(defaultPlayerConfig);
    run(withPull, 30, { ...zeroControl(), yaw: 1 });
    const y1 = withPull.yaw;
    withPull.step(1 / 60, { ...zeroControl(), yaw: 1, pitch: 1 });
    const rateWithPull = Math.abs(withPull.yaw - y1);

    expect(rateWithPull).toBeGreaterThan(rateWithoutPull);
  });

  it('pitch authority is attenuated by bank — a hard bank climbs less than level flight', () => {
    const level = new PlayerBird(defaultPlayerConfig);
    run(level, 30, { ...zeroControl(), pitch: 1 });
    const levelClimb = level.pos.y;

    const banked = new PlayerBird(defaultPlayerConfig);
    run(banked, 20, { ...zeroControl(), yaw: 1 }); // bank in first, no pitch yet
    run(banked, 30, { ...zeroControl(), yaw: 1, pitch: 1 }); // now pull, while still banked
    const bankedClimb = banked.pos.y;

    expect(bankedClimb).toBeLessThan(levelClimb);
  });

  it('pitch rate has inertia: does not reach its target rate in a single step', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    b.step(1 / 60, { ...zeroControl(), pitch: 1 });
    expect(b.pitchVel).toBeGreaterThan(0);
    expect(b.pitchVel).toBeLessThan(defaultPlayerConfig.pitchRate);
  });
});
