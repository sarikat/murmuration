import type { Vec3 } from './vec3';
import { defaultConfig } from './flock';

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
  // containment volume — shares the flock's box (single source of truth below)
  halfX: number; halfY: number; halfZ: number;
}

export const defaultPlayerConfig: PlayerConfig = {
  yawRate: 1.6, pitchRate: 1.2, accel: 55, dragK: 0.8,
  minSpeed: 28, maxSpeed: 150, cruiseSpeed: 40,
  flapImpulse: 50, maxBank: 0.6, bankLerp: 6,
  // Derive the volume from the flock config so the two can't silently drift.
  halfX: defaultConfig.halfX, halfY: defaultConfig.halfY, halfZ: defaultConfig.halfZ,
};

const MAX_PITCH = (80 * Math.PI) / 180;

/**
 * A controllable bird with deterministic flight dynamics. The bird always moves
 * forward at `speed`; yaw/pitch rotate the heading, throttle changes speed, and
 * `roll` is a visual auto-bank (does not affect the path). Pure: a scripted
 * ControlInput stream yields a reproducible trajectory. (ADR 0008)
 */
export class PlayerBird {
  readonly cfg: PlayerConfig;
  pos: Vec3;
  vel: Vec3;
  yaw = 0;
  pitch = 0;
  roll = 0;
  speed: number;

  constructor(cfg: PlayerConfig, start: Partial<Vec3> = {}) {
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

    // Simple hard containment for M1 flight (a smoother turn-back is a later
    // feel improvement). Keeps the bird inside the shared volume.
    if (this.pos.x > cfg.halfX) this.pos.x = cfg.halfX; else if (this.pos.x < -cfg.halfX) this.pos.x = -cfg.halfX;
    if (this.pos.y > cfg.halfY) this.pos.y = cfg.halfY; else if (this.pos.y < -cfg.halfY) this.pos.y = -cfg.halfY;
    if (this.pos.z > cfg.halfZ) this.pos.z = cfg.halfZ; else if (this.pos.z < -cfg.halfZ) this.pos.z = -cfg.halfZ;
  }
}
