import { Flock } from './boids';

/**
 * Polarization / order parameter: the magnitude of the mean heading (unit
 * velocity) across the flock. 0 = total disorder, 1 = everyone flying the same
 * way. This is the primary quantitative measure of "does it look like a
 * murmuration", and doubles as a test oracle and an orchestration reward signal.
 */
export function polarization(flock: Flock): number {
  const n = flock.count;
  if (n === 0) return 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    const vx = flock.velX[i];
    const vy = flock.velY[i];
    const m = Math.sqrt(vx * vx + vy * vy);
    if (m === 0) continue;
    sx += vx / m;
    sy += vy / m;
  }
  return Math.sqrt(sx * sx + sy * sy) / n;
}

/**
 * Mean distance from each bird to its single nearest neighbor. A useful health
 * signal: it should settle into a stable band, not collapse to zero (clumping)
 * or blow up (dispersal). O(n^2) — intended for tests/analysis, not the hot loop.
 */
export function meanNearestNeighborDistance(flock: Flock): number {
  const n = flock.count;
  if (n < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    let best = Infinity;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = flock.posX[j] - flock.posX[i];
      const dy = flock.posY[j] - flock.posY[i];
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    total += Math.sqrt(best);
  }
  return total / n;
}
