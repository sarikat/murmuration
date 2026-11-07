// PURE headless scenario: a scripted peer flies across a settled flock, and we
// measure the ADR 0009 success criteria — "influence without convergence".
// Used by tests (as invariants) and by scripts/metrics-loop.ts (as a reward
// signal for parameter sweeps). Same inputs → same numbers, always.

import { Flock, defaultConfig, type BoidsConfig } from './flock';
import { makeInfluence } from './influence';
import { polarization, meanNearestNeighborDistance } from './metrics';

export interface PeerScenarioOptions {
  seed?: number;
  count?: number;
  warmupSteps?: number;  // unforced settling before the player arrives
  leadSteps?: number;    // steps the player spends leading
  playerSpeed?: number;
  radius?: number;       // influence radius (main.ts FLY_RADIUS.peer)
  weight?: number;       // influence weight (main.ts FLY_WEIGHT.peer — keep in sync)
  /** Player turn rate (rad/s) — 0 flies straight; >0 sweeps an arc, testing
   *  whether the flock can be *bent* rather than only nudged. */
  turnRate?: number;
}

export interface PeerScenarioResult {
  /** Mean NND of the settled flock before the player arrives (the baseline). */
  baselineNnd: number;
  /** Polarization of the settled flock before the player arrives. */
  basePolarization: number;
  /** NND at the end / baseline. ~1 = spacing preserved; ≪1 = collapse. */
  nndRatio: number;
  /** Polarization at the end (0 disorder … 1 perfectly aligned). */
  polarization: number;
  /** Mean over the lead phase of (flock mean heading · player heading).
   *  The flock starts heading ~perpendicular (≈0); 1 = fully led. */
  heading: number;
  /** Mean over the lead phase of the fraction of birds within CROWD_RADIUS
   *  of the player — the "ball on the avatar" signature. */
  crowding: number;
  /** crowding ÷ the flock's own natural density around a bird (mean fraction
   *  of the flock within CROWD_RADIUS of each bird, before the player). ~1 =
   *  the player sits in ordinary flock density; ≫1 = birds pile onto them. */
  crowdRatio: number;
  /** Fraction of the flock that is within the influence radius at the end —
   *  did the player keep the flock with them, or lose it? */
  retained: number;
}

export const CROWD_RADIUS = 20;
/** How far outside the centroid the player starts (≈ flock half-width). */
const ENTRY_OFFSET = 200;

/** Run the scenario with the given behaviour config (peer knobs included). */
export function runPeerScenario(
  cfg: BoidsConfig = defaultConfig,
  opts: PeerScenarioOptions = {},
): PeerScenarioResult {
  const o = {
    seed: 11, count: 400, warmupSteps: 600, leadSteps: 600,
    playerSpeed: 90, radius: 200, weight: 3, turnRate: 0, ...opts,
  };
  const dt = 1 / 60;
  // A roam volume far bigger than the run so the soft boundary never fights
  // the leader — we are measuring the peer force, not the walls.
  const flock = new Flock({ ...cfg }, {
    count: o.count, seed: o.seed, home: { x: 0, y: 0, z: 0 },
    halfX: 180, halfY: 90, halfZ: 180, floorY: -1e6,
  });
  for (let s = 0; s < o.warmupSteps; s++) flock.step(dt);
  // Unbound the walls for the lead phase (they were only there to settle it).
  const free = new Flock({ ...cfg }, {
    count: o.count, seed: o.seed, home: { x: 0, y: 0, z: 0 },
    halfX: 1e6, halfY: 1e6, halfZ: 1e6, floorY: -1e6,
  });
  free.posX.set(flock.posX); free.posY.set(flock.posY); free.posZ.set(flock.posZ);
  free.velX.set(flock.velX); free.velY.set(flock.velY); free.velZ.set(flock.velZ);

  const baselineNnd = meanNearestNeighborDistance(free);
  const basePolarization = polarization(free);
  const naturalCrowd = meanLocalFraction(free, CROWD_RADIUS);
  const [mx, , mz] = meanHeading(free);
  const [cx, cy, cz] = centroid(free);

  // The player flies in from outside the flock, crossing it perpendicular (in
  // the horizontal plane) to the flock's current mean heading, so "heading"
  // starts near 0 and any rise is the player's doing.
  let yaw = Math.atan2(mx, mz) + Math.PI / 2;
  const inf = makeInfluence({
    active: true, role: 'peer', radius: o.radius, weight: o.weight,
    pos: { x: cx - Math.sin(yaw) * ENTRY_OFFSET, y: cy, z: cz - Math.cos(yaw) * ENTRY_OFFSET },
    vel: { x: 0, y: 0, z: 0 },
  });

  let headingSum = 0, crowdSum = 0;
  for (let s = 0; s < o.leadSteps; s++) {
    yaw += o.turnRate * dt;
    const hx = Math.sin(yaw), hz = Math.cos(yaw);
    inf.vel.x = hx * o.playerSpeed; inf.vel.y = 0; inf.vel.z = hz * o.playerSpeed;
    inf.pos.x += inf.vel.x * dt; inf.pos.z += inf.vel.z * dt;
    free.step(dt, inf);
    const [fx, , fz] = meanHeading(free);
    headingSum += fx * hx + fz * hz;
    crowdSum += fractionWithin(free, inf.pos.x, inf.pos.y, inf.pos.z, CROWD_RADIUS);
  }

  return {
    baselineNnd,
    basePolarization,
    crowdRatio: crowdSum / o.leadSteps / naturalCrowd,
    nndRatio: meanNearestNeighborDistance(free) / baselineNnd,
    polarization: polarization(free),
    heading: headingSum / o.leadSteps,
    crowding: crowdSum / o.leadSteps,
    retained: fractionWithin(free, inf.pos.x, inf.pos.y, inf.pos.z, o.radius),
  };
}

/** Unit mean heading (sum of unit velocities, normalized). */
function meanHeading(f: Flock): [number, number, number] {
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < f.count; i++) {
    const vx = f.velX[i], vy = f.velY[i], vz = f.velZ[i];
    const m = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (m === 0) continue;
    sx += vx / m; sy += vy / m; sz += vz / m;
  }
  const m = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
  return [sx / m, sy / m, sz / m];
}

function centroid(f: Flock): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < f.count; i++) { x += f.posX[i]; y += f.posY[i]; z += f.posZ[i]; }
  return [x / f.count, y / f.count, z / f.count];
}

function fractionWithin(f: Flock, px: number, py: number, pz: number, r: number): number {
  const r2 = r * r;
  let n = 0;
  for (let i = 0; i < f.count; i++) {
    const dx = f.posX[i] - px, dy = f.posY[i] - py, dz = f.posZ[i] - pz;
    if (dx * dx + dy * dy + dz * dz < r2) n++;
  }
  return n / f.count;
}

/** Mean over birds of the fraction of the flock within r of that bird. */
function meanLocalFraction(f: Flock, r: number): number {
  let t = 0;
  for (let i = 0; i < f.count; i++) t += fractionWithin(f, f.posX[i], f.posY[i], f.posZ[i], r);
  return t / f.count;
}
