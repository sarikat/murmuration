// PURE (no three.js) — per-bird visual identity for the flock renderer.
// Keyed by (flock seed, bird index), NOT by the render slot: slots reshuffle as
// flocks activate/deactivate, and a bird must not pop to a new size or wingbeat
// when that happens.

/** Wingbeat frequency range (Hz). Starlings beat ~10–14 Hz; slower reads
 *  better at these sizes and frame rates, so this is a stylised range. */
export const FLAP_HZ_MIN = 3.2;
export const FLAP_HZ_MAX = 5.2;
/** Body size spread around 1. */
export const SCALE_MIN = 0.85;
export const SCALE_MAX = 1.18;

export interface BirdTraits {
  phase: number; // radians, 0..2π — where in its wingbeat this bird starts
  hz: number;    // wingbeat frequency
  scale: number; // body size multiplier
}

/** Integer hash → [0,1). Cheap, well-mixed, deterministic. */
function h01(a: number, b: number, salt: number): number {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + salt, 0xc2b2ae35);
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export function birdTraits(flockSeed: number, index: number, out: BirdTraits): BirdTraits {
  out.phase = h01(flockSeed, index, 1) * Math.PI * 2;
  out.hz = FLAP_HZ_MIN + h01(flockSeed, index, 2) * (FLAP_HZ_MAX - FLAP_HZ_MIN);
  out.scale = SCALE_MIN + h01(flockSeed, index, 3) * (SCALE_MAX - SCALE_MIN);
  return out;
}

/**
 * Flap amplitude multiplier from vertical velocity: climbing birds work their
 * wings harder, diving birds tuck and glide. Maps vy/maxSpeed ∈ [-1,1] to
 * [GLIDE, 1.6]. This changes AMPLITUDE only — changing frequency per frame
 * would make the phase (time·hz) jump.
 */
export const GLIDE = 0.25;
export function flapEffort(vy: number, maxSpeed: number): number {
  const t = maxSpeed > 0 ? vy / maxSpeed : 0;
  const c = t < -1 ? -1 : t > 1 ? 1 : t;
  return c >= 0 ? 1 + 0.6 * c : 1 + (1 - GLIDE) * c;
}
