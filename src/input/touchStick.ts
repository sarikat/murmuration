/**
 * Touch steering maths (ADR 0023): a floating thumbstick that appears where
 * the thumb lands. Pure — no DOM — so it is unit-tested.
 *
 * Unlike the mouse (a burst of deltas that decays), a held stick is a *held*
 * steering rate: hold right and the bird keeps banking right. A deadzone stops
 * a resting thumb from drifting the bird, and a curve gives fine control near
 * the centre with full authority at the rim.
 */

export interface StickTuning {
  /** CSS px of travel ignored around the touch-down point. */
  deadzone: number;
  /** CSS px of travel for full deflection (the drawn ring's radius). */
  reach: number;
  /** Response exponent: >1 softens small deflections. */
  curve: number;
  /** Output scale per axis — pitch is gentler because it never self-levels.
   *  yawGain is negative: inverted horizontal drag, by request (drag right →
   *  bank left, like pulling the sky). Flip the sign to restore. */
  yawGain: number;
  pitchGain: number;
}

export const STICK: StickTuning = { deadzone: 6, reach: 60, curve: 1.5, yawGain: -1, pitchGain: 0.7 };

/** One axis: px offset from the touch-down point → [-1, 1] before gain. */
export function stickAxis(d: number, t: StickTuning = STICK): number {
  const a = Math.abs(d);
  if (a <= t.deadzone) return 0;
  const n = Math.min(1, (a - t.deadzone) / (t.reach - t.deadzone));
  return Math.sign(d) * Math.pow(n, t.curve);
}

/** Screen-space drag (dx right, dy down, CSS px) → steering rates.
 *  Drag up = nose up (as with the mouse); horizontal follows yawGain's sign. */
export function stickToControl(dx: number, dy: number, t: StickTuning = STICK): { yaw: number; pitch: number } {
  return { yaw: stickAxis(dx, t) * t.yawGain, pitch: stickAxis(-dy, t) * t.pitchGain };
}

/** Where to draw the knob: the finger, held inside the ring. */
export function clampKnob(dx: number, dy: number, reach: number = STICK.reach): { x: number; y: number } {
  const d = Math.hypot(dx, dy);
  if (d <= reach || d === 0) return { x: dx, y: dy };
  const k = reach / d;
  return { x: dx * k, y: dy * k };
}

/** A quick touch that barely moved is a tap (→ flap), not a steer. */
export const TAP = { maxMs: 220, maxTravel: 10 } as const;
export function isTap(durationMs: number, travelPx: number): boolean {
  return durationMs <= TAP.maxMs && travelPx <= TAP.maxTravel;
}
