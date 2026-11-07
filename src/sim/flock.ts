import { mulberry32 } from './rng';
import { SpatialHash } from './spatialHash';
import type { Influence } from './influence';

// Interim peer-mode fraction: how much a peer's positional cohesion counts vs.
// its heading alignment. Kept low so leading the flock doesn't collapse it into
// a ball. Milestone 3 (ADR 0009) replaces this with spacing-preserving dynamics.
const PEER_COHESION = 0.15;

/**
 * Shared, live-tunable behavior parameters. One object is shared by every
 * active flock, so the Cockpit sliders affect them all. Per-flock identity
 * (count, seed, roam volume) lives in FlockSpawn instead.
 */
export interface BoidsConfig {
  boundaryMargin: number;      // distance from the roam edge where turn-back begins
  boundaryTurnForce: number;   // strength of the soft boundary (and terrain floor)
  maxSpeed: number;
  maxForce: number;
  perceptionRadius: number;
  separationRadius: number;
  separationWeight: number;
  alignmentWeight: number;
  cohesionWeight: number;
}

export const defaultConfig: BoidsConfig = {
  boundaryMargin: 60,
  boundaryTurnForce: 260,
  maxSpeed: 150,
  maxForce: 220,
  perceptionRadius: 45,
  separationRadius: 18,
  separationWeight: 1.7,
  alignmentWeight: 1.0,
  cohesionWeight: 0.9,
};

/** Per-flock identity: where it lives, how many birds, its RNG seed. */
export interface FlockSpawn {
  count: number;
  seed: number;
  home: { x: number; y: number; z: number }; // roam-volume center
  halfX: number; halfY: number; halfZ: number; // roam half-extents around home
  floorY: number; // conservative flat terrain floor (soft, like the boundary)
}

export class Flock {
  cfg: BoidsConfig;
  // Fixed bird count for this instance. Frozen at construction so live cfg
  // mutation can't desync the Float32Arrays.
  private readonly n: number;
  // Roam volume (mutable home so a floating-origin rebase can shift it).
  readonly home: { x: number; y: number; z: number };
  readonly halfX: number; readonly halfY: number; readonly halfZ: number;
  floorY: number;
  readonly posX: Float32Array; readonly posY: Float32Array; readonly posZ: Float32Array;
  readonly velX: Float32Array; readonly velY: Float32Array; readonly velZ: Float32Array;
  /** Positions at the start of the most recent step. The render layer blends
   *  prev→current by the fixed-step remainder so motion is smooth at any
   *  display refresh rate. Never read by the sim itself. */
  readonly prevPosX: Float32Array; readonly prevPosY: Float32Array; readonly prevPosZ: Float32Array;
  private readonly accX: Float32Array; private readonly accY: Float32Array; private readonly accZ: Float32Array;
  private readonly hash: SpatialHash;
  private readonly neighbors: Int32Array; // reusable neighbor-index buffer for gather()

  constructor(cfg: BoidsConfig, spawn: FlockSpawn) {
    this.cfg = cfg;
    const n = spawn.count;
    this.n = n;
    this.home = { ...spawn.home };
    this.halfX = spawn.halfX; this.halfY = spawn.halfY; this.halfZ = spawn.halfZ;
    this.floorY = spawn.floorY;
    this.posX = new Float32Array(n); this.posY = new Float32Array(n); this.posZ = new Float32Array(n);
    this.velX = new Float32Array(n); this.velY = new Float32Array(n); this.velZ = new Float32Array(n);
    this.prevPosX = new Float32Array(n); this.prevPosY = new Float32Array(n); this.prevPosZ = new Float32Array(n);
    this.accX = new Float32Array(n); this.accY = new Float32Array(n); this.accZ = new Float32Array(n);
    this.hash = new SpatialHash(cfg.perceptionRadius);
    this.neighbors = new Int32Array(n);

    const rand = mulberry32(spawn.seed);
    const yMin = spawn.floorY + cfg.boundaryMargin; // never seed birds inside the floor ramp
    for (let i = 0; i < n; i++) {
      this.posX[i] = this.home.x + (rand() * 2 - 1) * this.halfX;
      const y = this.home.y + (rand() * 2 - 1) * this.halfY;
      this.posY[i] = y < yMin ? yMin : y;
      this.posZ[i] = this.home.z + (rand() * 2 - 1) * this.halfZ;
      // random unit direction * speed
      const u = rand() * 2 - 1;
      const t = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const speed = cfg.maxSpeed * (0.5 + 0.5 * rand());
      this.velX[i] = Math.cos(t) * r * speed;
      this.velY[i] = u * speed;
      this.velZ[i] = Math.sin(t) * r * speed;
    }
    this.prevPosX.set(this.posX); this.prevPosY.set(this.posY); this.prevPosZ.set(this.posZ);
  }

  get count(): number { return this.n; }

  /** Floating-origin rebase: shift every position (and the home) by (-dx, -dz). */
  applyOffset(dx: number, dz: number): void {
    this.home.x -= dx;
    this.home.z -= dz;
    for (let i = 0; i < this.n; i++) {
      this.posX[i] -= dx;
      this.posZ[i] -= dz;
      this.prevPosX[i] -= dx;
      this.prevPosZ[i] -= dz;
    }
  }

  step(dt: number, influence?: Influence): void {
    const c = this.cfg;
    const sepSq = c.separationRadius * c.separationRadius;
    const px = this.posX, py = this.posY, pz = this.posZ;
    const pvx = this.velX, pvy = this.velY, pvz = this.velZ;
    const nb = this.neighbors;
    const S = STEER; // shared scratch for steer() results — no per-call allocation
    this.prevPosX.set(px); this.prevPosY.set(py); this.prevPosZ.set(pz);
    this.hash.rebuild(px, py, pz, this.n);

    for (let i = 0; i < this.n; i++) {
      let sepX = 0, sepY = 0, sepZ = 0, sepN = 0;
      let aliX = 0, aliY = 0, aliZ = 0, aliN = 0;
      let cohX = 0, cohY = 0, cohZ = 0, cohN = 0;
      const xi = px[i], yi = py[i], zi = pz[i];

      // The spatial hash already filters to within perceptionRadius (in a
      // deterministic visit order — float sums depend on it).
      const m = this.hash.gather(i, c.perceptionRadius, nb);
      for (let k = 0; k < m; k++) {
        const j = nb[k];
        const dx = px[j] - xi, dy = py[j] - yi, dz = pz[j] - zi;
        const d2 = dx * dx + dy * dy + dz * dz;
        // Guard against a coincident bird (d2 === 0) to avoid divide-by-zero.
        if (d2 === 0) continue;
        // Alignment accumulates raw velocities (mean velocity), not mean unit
        // heading — deliberate: faster neighbors pull harder. Don't "fix" this.
        aliX += pvx[j]; aliY += pvy[j]; aliZ += pvz[j]; aliN++;
        cohX += px[j]; cohY += py[j]; cohZ += pz[j]; cohN++;
        if (d2 < sepSq) {
          const inv = 1 / Math.sqrt(d2);
          sepX -= dx * inv * inv; sepY -= dy * inv * inv; sepZ -= dz * inv * inv; sepN++;
        }
      }

      let ax = 0, ay = 0, az = 0;
      const vx = this.velX[i], vy = this.velY[i], vz = this.velZ[i];

      if (aliN > 0) {
        steer(aliX / aliN, aliY / aliN, aliZ / aliN, vx, vy, vz, c.maxSpeed, c.maxForce);
        ax += S.x * c.alignmentWeight; ay += S.y * c.alignmentWeight; az += S.z * c.alignmentWeight;
      }
      if (cohN > 0) {
        steer(cohX / cohN - xi, cohY / cohN - yi, cohZ / cohN - zi, vx, vy, vz, c.maxSpeed, c.maxForce);
        ax += S.x * c.cohesionWeight; ay += S.y * c.cohesionWeight; az += S.z * c.cohesionWeight;
      }
      if (sepN > 0) {
        steer(sepX, sepY, sepZ, vx, vy, vz, c.maxSpeed, c.maxForce);
        ax += S.x * c.separationWeight; ay += S.y * c.separationWeight; az += S.z * c.separationWeight;
      }

      // influence (predator flees; peer leads) — replaces the M1 predator block
      if (influence && influence.active) {
        const dx = xi - influence.pos.x, dy = yi - influence.pos.y, dz = zi - influence.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const r2 = influence.radius * influence.radius;
        if (d2 < r2 && d2 > 0) {
          if (influence.role === 'predator') {
            steer(dx, dy, dz, vx, vy, vz, c.maxSpeed, c.maxForce); // away from influence
            ax += S.x * influence.weight; ay += S.y * influence.weight; az += S.z * influence.weight;
          } else { // 'peer' — you lead: the flock mainly ALIGNS to your heading
            // (that is the influence), with only a light pull toward your position
            // so it follows without collapsing into a ball on you. Richer,
            // spacing-preserving peer dynamics are Milestone 3 (ADR 0009).
            steer(influence.vel.x, influence.vel.y, influence.vel.z, vx, vy, vz, c.maxSpeed, c.maxForce);
            const sax = S.x, say = S.y, saz = S.z;
            steer(-dx, -dy, -dz, vx, vy, vz, c.maxSpeed, c.maxForce); // toward influence.pos
            ax += (sax + S.x * PEER_COHESION) * influence.weight;
            ay += (say + S.y * PEER_COHESION) * influence.weight;
            az += (saz + S.z * PEER_COHESION) * influence.weight;
          }
        }
      }

      // soft boundary: steer back toward the flock's home near the roam edges
      ax += boundaryAxis(xi - this.home.x, this.halfX, c.boundaryMargin, c.boundaryTurnForce);
      ay += boundaryAxis(yi - this.home.y, this.halfY, c.boundaryMargin, c.boundaryTurnForce);
      az += boundaryAxis(zi - this.home.z, this.halfZ, c.boundaryMargin, c.boundaryTurnForce);
      // soft terrain floor: same ramp shape, pushing up when below floorY + margin
      const fm = this.floorY + c.boundaryMargin;
      if (yi < fm) ay += c.boundaryTurnForce * ((fm - yi) / c.boundaryMargin);

      this.accX[i] = ax; this.accY[i] = ay; this.accZ[i] = az;
    }

    // integrate (semi-implicit Euler) + clamp speed
    for (let i = 0; i < this.n; i++) {
      let vx = this.velX[i] + this.accX[i] * dt;
      let vy = this.velY[i] + this.accY[i] * dt;
      let vz = this.velZ[i] + this.accZ[i] * dt;
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (sp > c.maxSpeed) { const k = c.maxSpeed / sp; vx *= k; vy *= k; vz *= k; }
      this.velX[i] = vx; this.velY[i] = vy; this.velZ[i] = vz;
      this.posX[i] += vx * dt; this.posY[i] += vy * dt; this.posZ[i] += vz * dt;
    }
  }
}

interface V3 { x: number; y: number; z: number }

// steer() writes its result here instead of returning a fresh object: it runs
// several times per bird per step, and the garbage was a GC-pause source.
const STEER: V3 = { x: 0, y: 0, z: 0 };

function steer(
  tx: number, ty: number, tz: number,
  vx: number, vy: number, vz: number,
  maxSpeed: number, maxForce: number,
): void {
  const mag = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (mag === 0) { STEER.x = 0; STEER.y = 0; STEER.z = 0; return; }
  let sx = (tx / mag) * maxSpeed - vx;
  let sy = (ty / mag) * maxSpeed - vy;
  let sz = (tz / mag) * maxSpeed - vz;
  const sm = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (sm > maxForce) { const k = maxForce / sm; sx *= k; sy *= k; sz *= k; }
  STEER.x = sx; STEER.y = sy; STEER.z = sz;
}

// Returns an inward force component when `p` (already center-relative) is
// within `margin` of ±half.
function boundaryAxis(p: number, half: number, margin: number, force: number): number {
  const hi = half - margin;
  if (p > hi) return -force * ((p - hi) / margin);
  if (p < -hi) return force * ((-hi - p) / margin);
  return 0;
}
