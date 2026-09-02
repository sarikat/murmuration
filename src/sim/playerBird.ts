import type { Vec3 } from './vec3';
import type { HeightSampler } from './terrain';

/** Normalized flight input produced by the input layer each frame. */
export interface ControlInput {
  yaw: number;      // [-1,1] steer right(+)/left(-)  (rate)
  pitch: number;    // [-1,1] nose up(+)/down(-)       (rate)
  throttle: number; // [-1,1] speed up(+)/slow down(-)
  flap: boolean;    // one-shot speed impulse
}

export const zeroControl = (): ControlInput => ({ yaw: 0, pitch: 0, throttle: 0, flap: false });

export interface PlayerConfig {
  yawRate: number;      // rad/s of direct ("rudder") yaw authority at full yaw input,
                         // independent of bank — small corrections without banking
  pitchRate: number;    // rad/s pitch-rate *target* at full pitch input (before roll attenuation)
  pitchAccel: number;   // 1/s — how fast actual pitch rate eases toward that target (inertia)
  accel: number;        // speed units/s^2 at full throttle (gentle sustained push)
  dragK: number;        // per-second linear drag pulling speed back toward minSpeed
  minSpeed: number;     // slow glide floor — the bird never stalls to a stop
  maxSpeed: number;
  cruiseSpeed: number;  // starting speed
  flapImpulse: number;  // one-shot speed burst per wingbeat
  maxBank: number;      // radians of bank at full yaw input
  rollStiffness: number; // spring constant pulling roll toward its target bank angle
  rollDamping: number;   // damping on roll's angular velocity (critically damps the spring)
  turnRateAtFullBank: number; // rad/s of heading change at maxBank — the coordinated turn
  pullTurnCoupling: number;   // extra yaw rate from pulling pitch-up while banked ("loading" the turn)
}

export const defaultPlayerConfig: PlayerConfig = {
  yawRate: 0.6, pitchRate: 1.8, pitchAccel: 6, accel: 55, dragK: 0.8,
  minSpeed: 28, maxSpeed: 150, cruiseSpeed: 40,
  flapImpulse: 50, maxBank: 0.6,
  rollStiffness: 16, rollDamping: 8, turnRateAtFullBank: 4.25, pullTurnCoupling: 1.6,
};

const MAX_PITCH = (80 * Math.PI) / 180;

// Soft no-crash ground: within GROUND_MARGIN of the terrain the nose blends
// upward and a gentle updraft pushes the bird out (linear ramp over the
// margin — same shape as the flock's boundaryAxis). GROUND_PITCH_RATE exceeds
// pitchRate so a full-stick dive still recovers; GROUND_FLOOR_OFFSET is the
// last-resort hard floor.
const GROUND_MARGIN = 35;
const GROUND_PITCH_RATE = 2.6;   // rad/s at full ramp (> pitchRate 1.8)
const GROUND_LIFT = 45;          // updraft u/s at full ramp
const GROUND_FLOOR_OFFSET = 6;
// Soft ceiling: the same shape inverted, keeping flight under the cloud deck.
const CEILING_SOFT = 350;
const CEILING_HARD = 450;
const CEILING_PITCH_RATE = 2.6;
const CEILING_SINK = 45;

/**
 * A controllable bird with deterministic flight dynamics. The bird always moves
 * forward at `speed`; throttle changes speed. `roll` (bank) is a spring-damped
 * response to yaw input and is what drives the turn (a coordinated turn, like a
 * real bird or aircraft) — yaw input itself only has a small direct "rudder"
 * authority. Pitch has its own inertia and is attenuated by bank. Pure: a
 * scripted ControlInput stream (+ a pure HeightSampler) yields a reproducible
 * trajectory. (ADR 0008, ADR 0016)
 */
export class PlayerBird {
  readonly cfg: PlayerConfig;
  pos: Vec3;
  vel: Vec3;
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Angular velocity of roll (rad/s) — the bank's own momentum (ADR 0016). */
  rollVel = 0;
  /** Angular velocity of pitch (rad/s) — eases toward its input-driven target
   *  instead of snapping, so the nose carries momentum like a real body. */
  pitchVel = 0;
  speed: number;

  constructor(cfg: PlayerConfig, start: Partial<Vec3> = {}, private readonly ground?: HeightSampler) {
    this.cfg = cfg;
    this.pos = { x: start.x ?? 0, y: start.y ?? 0, z: start.z ?? 0 };
    this.speed = cfg.cruiseSpeed;
    this.vel = { x: 0, y: 0, z: 0 };
    this.updateVel();
  }

  private updateVel(): void {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.vel.x = Math.sin(this.yaw) * cp * this.speed;
    this.vel.y = sp * this.speed;
    this.vel.z = Math.cos(this.yaw) * cp * this.speed;
  }

  step(dt: number, c: ControlInput): void {
    const cfg = this.cfg;

    // Roll is a critically-damped spring toward the yaw-input's target bank
    // angle, not a value that snaps or lerps straight to it — the bank carries
    // real angular momentum (winds up, can briefly overshoot on a fast stick
    // reversal), so the body reads as having mass. (ADR 0016)
    const targetRoll = -c.yaw * cfg.maxBank;
    const rollAccel = (targetRoll - this.roll) * cfg.rollStiffness - this.rollVel * cfg.rollDamping;
    this.rollVel += rollAccel * dt;
    this.roll += this.rollVel * dt;

    // Coordinated turn: heading rate comes mainly from the CURRENT bank angle
    // (like a real bird or aircraft — banking is what turns you), plus a small
    // direct "rudder" authority for fine corrections without banking, plus a
    // "pulling into the turn" term — pitching up while banked loads the turn
    // tighter, same as a raptor pulling into a stoop's exit arc.
    // Sign note: `roll` is negative for a RIGHT bank (targetRoll = -c.yaw *
    // maxBank, and the renderer's wing visual correctly reads a negative roll
    // as right-wing-down). So these need the opposite sign from `sin(roll)`
    // to turn the same direction the bank/wings show — without the leading
    // minus, a right bank would visually show right-wing-down while the
    // aircraft actually curved left.
    const bankTurnRate = -Math.sin(this.roll) * cfg.turnRateAtFullBank;
    const pullTurnRate = -Math.sin(this.roll) * Math.max(0, c.pitch) * cfg.pullTurnCoupling;
    const directYawRate = c.yaw * cfg.yawRate;
    this.yaw += (bankTurnRate + pullTurnRate + directYawRate) * dt;

    // Pitch rate itself has inertia — it eases toward its input-driven target
    // instead of snapping there — and a hard bank diverts lift into the turn,
    // so less of a pull goes into climbing the harder you're banked.
    const targetPitchVel = c.pitch * cfg.pitchRate * Math.cos(this.roll);
    this.pitchVel += (targetPitchVel - this.pitchVel) * Math.min(1, cfg.pitchAccel * dt);
    this.pitch += this.pitchVel * dt;

    // Soft ground/ceiling: linear ramps blend the nose away from the obstacle
    // BEFORE velocity is derived, so the path itself curves — no crash, no snap.
    let groundK = 0;
    if (this.ground) {
      const gap = this.pos.y - this.ground.heightAt(this.pos.x, this.pos.z);
      if (gap < GROUND_MARGIN) {
        groundK = Math.min(1, (GROUND_MARGIN - gap) / GROUND_MARGIN);
        this.pitch += groundK * GROUND_PITCH_RATE * dt;
      }
    }
    let ceilK = 0;
    if (this.pos.y > CEILING_SOFT) {
      ceilK = Math.min(1, (this.pos.y - CEILING_SOFT) / (CEILING_HARD - CEILING_SOFT));
      this.pitch -= ceilK * CEILING_PITCH_RATE * dt;
    }

    if (this.pitch > MAX_PITCH) this.pitch = MAX_PITCH;
    else if (this.pitch < -MAX_PITCH) this.pitch = -MAX_PITCH;

    this.speed += c.throttle * cfg.accel * dt;
    if (c.flap) this.speed += cfg.flapImpulse;
    // Glide drag: between wingbeats the bird bleeds speed back toward the slow
    // glide floor (linear drag toward minSpeed). So you flap to surge forward and
    // coast to slow down — like a real bird — instead of holding a fixed speed.
    this.speed -= (this.speed - cfg.minSpeed) * cfg.dragK * dt;
    if (this.speed > cfg.maxSpeed) this.speed = cfg.maxSpeed;
    else if (this.speed < cfg.minSpeed) this.speed = cfg.minSpeed;

    this.updateVel();
    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.z += this.vel.z * dt;

    // Gentle vertical nudges on top of the path bend, plus last-resort limits.
    if (this.ground) {
      if (groundK > 0) this.pos.y += groundK * GROUND_LIFT * dt;
      // Re-sample under the new x/z for the hard floor (terrain may have risen).
      const gy = this.ground.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y < gy + GROUND_FLOOR_OFFSET) this.pos.y = gy + GROUND_FLOOR_OFFSET;
    }
    if (ceilK > 0) this.pos.y -= ceilK * CEILING_SINK * dt;
    if (this.pos.y > CEILING_HARD) this.pos.y = CEILING_HARD;
  }
}
