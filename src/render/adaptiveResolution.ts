/**
 * Adaptive render resolution (ADR 0023). Phones have 3× screens and a fraction
 * of a desktop GPU; rendering bloom + blur at full device resolution drops them
 * well under 60 fps. This trims the pixel ratio in steps while the frame rate
 * stays low, and never raises it again (raising would oscillate). Pure.
 */

export const RES = {
  /** Start cap: desktops get up to 2×, touch devices start at 1.5×. */
  maxDesktop: 2,
  maxTouch: 1.5,
  /** Never go below this (CSS-pixel resolution looks soft but stays playable). */
  min: 0.75,
  /** Sustained fps below this triggers a step down. */
  lowFps: 45,
  /** Seconds of low fps before stepping down (ignore brief hitches). */
  patience: 2.5,
  step: 0.25,
} as const;

export function initialPixelRatio(devicePixelRatio: number, touch: boolean): number {
  return Math.min(devicePixelRatio, touch ? RES.maxTouch : RES.maxDesktop);
}

export class ResolutionGovernor {
  private lowFor = 0;
  constructor(public ratio: number) {}

  /** Feed one fps sample covering `dt` seconds. Returns the new ratio if it changed, else null. */
  sample(fps: number, dt: number): number | null {
    if (fps >= RES.lowFps) { this.lowFor = 0; return null; }
    this.lowFor += dt;
    if (this.lowFor < RES.patience || this.ratio <= RES.min) return null;
    this.lowFor = 0;
    this.ratio = Math.max(RES.min, this.ratio - RES.step);
    return this.ratio;
  }
}
