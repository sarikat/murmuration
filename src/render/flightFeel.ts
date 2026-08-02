// src/render/flightFeel.ts
// PURE flight-feel helpers — NO three.js import (runs in Vitest's node env).
// Shared by the flight input (look offset) and render (blur strength) layers.

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/**
 * Normalize the player's speed into a 0..1 peripheral-blur strength: 0 at/below
 * cruise, 1 at/above max, linear between. Degenerate range (max<=cruise) yields a
 * clean step at the threshold (no divide-by-zero).
 */
export function speedToBlurStrength(speed: number, cruise: number, max: number): number {
  if (max <= cruise) return speed >= max ? 1 : 0;
  return clamp01((speed - cruise) / (max - cruise));
}

/** Clamp `v` into [-limit, limit] (for the free-look yaw/pitch offset). */
export function clampSymmetric(v: number, limit: number): number {
  return v > limit ? limit : v < -limit ? -limit : v;
}

/**
 * Multiply a value toward zero by `factor` (0..1), per fixed step — the free-look
 * snap-back. Values below a small epsilon snap to exactly 0 so the camera settles.
 */
export function decay(value: number, factor: number): number {
  const v = value * factor;
  return Math.abs(v) < 1e-6 ? 0 : v;
}
