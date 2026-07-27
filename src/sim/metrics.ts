import type { Flock } from './flock';

/** Order parameter: magnitude of mean heading. 0 = disorder, 1 = aligned. */
export function polarization(flock: Flock): number {
  const n = flock.count;
  if (n === 0) return 0;
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < n; i++) {
    const vx = flock.velX[i], vy = flock.velY[i], vz = flock.velZ[i];
    const m = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (m === 0) continue;
    sx += vx / m; sy += vy / m; sz += vz / m;
  }
  return Math.sqrt(sx * sx + sy * sy + sz * sz) / n;
}

/** Mean distance from each bird to its nearest neighbor (O(n^2); tests/analysis only). */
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
      const dz = flock.posZ[j] - flock.posZ[i];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) best = d2;
    }
    total += Math.sqrt(best);
  }
  return total / n;
}
