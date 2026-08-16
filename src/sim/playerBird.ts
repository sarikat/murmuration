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
  yawRate: number;   // rad/s at full yaw input
  pitchRate: number; // rad/s at full pitch input
  accel: number;     // speed units/s^2 at full throttle (gentle sustained push)
  dragK: number;     // per-second linear drag pulling speed back toward minSpeed
  minSpeed: number;  // slow glide floor — the bird never stalls to a stop
  maxSpeed: number;
  cruiseSpeed: number; // starting speed
  flapImpulse: number; // one-shot speed burst per wingbeat
  maxBank: number;   // radians of visual roll at full yaw
  bankLerp: number;  // per-second bank smoothing factor
}

export const defaultPlayerConfig: PlayerConfig = {
  yawRate: 2.4, pitchRate: 1.8, accel: 55, dragK: 0.8,
  minSpeed: 28, maxSpeed: 150, cruiseSpeed: 40,
  flapImpulse: 50, maxBank: 0.6, bankLerp: 6,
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
 * forward at `speed`; yaw/pitch rotate the heading, throttle changes speed, and
 * `roll` is a visual auto-bank (does not affect the path). Pure: a scripted
 * ControlInput stream (+ a pure HeightSampler) yields a reproducible trajectory.
 * (ADR 0008)
 */
export class PlayerBird {
  readonly cfg: PlayerConfig;
  pos: Vec3;
  vel: Vec3;
  yaw = 0;
  pitch = 0;
  roll = 0;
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
    this.yaw += c.yaw * cfg.yawRate * dt;
    this.pitch += c.pitch * cfg.pitchRate * dt;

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

    const targetRoll = -c.yaw * cfg.maxBank;
    this.roll += (targetRoll - this.roll) * Math.min(1, cfg.bankLerp * dt);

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
