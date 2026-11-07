// PURE (no three.js) — render-time interpolation of the player bird.
// The sim steps at a fixed 1/60 s; the display may run at any rate. Drawing the
// latest step directly judders whenever frames and steps don't line up (always,
// on a 120 Hz display). Instead we keep the pose from the previous step and blend
// toward the current one by the accumulator remainder.
import type { PlayerConfig } from '../sim/playerBird';
import type { Vec3 } from '../sim/vec3';

/** What the camera and bird renderer read. A PlayerBird satisfies it directly. */
export interface BirdPose {
  pos: Vec3;
  vel: Vec3;
  roll: number;
  speed: number;
  cfg: PlayerConfig;
}

export const makePose = (from: BirdPose): BirdPose => ({
  pos: { ...from.pos }, vel: { ...from.vel }, roll: from.roll, speed: from.speed, cfg: from.cfg,
});

/** Copy `src`'s pose into `dst` (no allocation). */
export function copyPose(dst: BirdPose, src: BirdPose): void {
  dst.pos.x = src.pos.x; dst.pos.y = src.pos.y; dst.pos.z = src.pos.z;
  dst.vel.x = src.vel.x; dst.vel.y = src.vel.y; dst.vel.z = src.vel.z;
  dst.roll = src.roll; dst.speed = src.speed; dst.cfg = src.cfg;
}

/**
 * out = prev→cur at `alpha` ∈ [0,1]. Position, velocity and roll blend; `speed`
 * is taken from `cur` UNBLENDED on purpose — the renderer detects wingbeats and
 * wraith effort from per-frame speed jumps, and blending would smear a flap's
 * jump across two frames and under the detection threshold.
 */
export function lerpPose(out: BirdPose, prev: BirdPose, cur: BirdPose, alpha: number): BirdPose {
  const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  out.pos.x = prev.pos.x + (cur.pos.x - prev.pos.x) * a;
  out.pos.y = prev.pos.y + (cur.pos.y - prev.pos.y) * a;
  out.pos.z = prev.pos.z + (cur.pos.z - prev.pos.z) * a;
  out.vel.x = prev.vel.x + (cur.vel.x - prev.vel.x) * a;
  out.vel.y = prev.vel.y + (cur.vel.y - prev.vel.y) * a;
  out.vel.z = prev.vel.z + (cur.vel.z - prev.vel.z) * a;
  out.roll = prev.roll + (cur.roll - prev.roll) * a;
  out.speed = cur.speed;
  out.cfg = cur.cfg;
  return out;
}
