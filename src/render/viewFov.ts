/**
 * Vertical field of view for a viewport (ADR 0023). The camera keeps 60°
 * vertical on landscape screens. Held upright, a phone at 60° vertical sees
 * only ~30° side to side — the flock slides out of frame on any turn — so tall
 * viewports widen the vertical FOV to keep at least ~45° horizontally, capped
 * before it turns fisheye. Continuous at the switch-over (aspect ≈ 0.72).
 */
export const BASE_FOV = 60;
export const MAX_FOV = 80;
const MIN_HFOV = 45;

export function fovForAspect(aspect: number): number {
  if (!(aspect > 0)) return BASE_FOV;
  const rad = Math.PI / 180;
  const v = (2 * Math.atan(Math.tan((MIN_HFOV * rad) / 2) / aspect)) / rad;
  return Math.min(MAX_FOV, Math.max(BASE_FOV, v));
}
