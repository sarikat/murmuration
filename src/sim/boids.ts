import { mulberry32 } from './rng';

/**
 * All tunable parameters of the flock. Everything the simulation needs lives
 * here, so a run is fully described by its config + seed (reproducibility).
 */
export interface BoidsConfig {
  count: number;
  width: number;
  height: number;
  maxSpeed: number;
  maxForce: number;
  perceptionRadius: number;
  separationRadius: number;
  separationWeight: number;
  alignmentWeight: number;
  cohesionWeight: number;
  seed: number;
}

export const defaultConfig: BoidsConfig = {
  count: 800,
  width: 1200,
  height: 800,
  maxSpeed: 140,
  maxForce: 220,
  perceptionRadius: 55,
  separationRadius: 22,
  separationWeight: 1.7,
  alignmentWeight: 1.0,
  cohesionWeight: 0.9,
  seed: 1,
};

/**
 * A flock of boids implementing Reynolds' three rules: separation, alignment,
 * cohesion. State is stored struct-of-arrays (SoA) for cache locality — the
 * data-oriented layout we'll want when scaling to tens of thousands of birds.
 *
 * Phase 0 uses a naive O(n^2) neighbor search. That is the intended first
 * bottleneck; Phase 2 replaces it with a spatial hash grid.
 */
export class Flock {
  cfg: BoidsConfig;
  readonly posX: Float32Array;
  readonly posY: Float32Array;
  readonly velX: Float32Array;
  readonly velY: Float32Array;
  private readonly accX: Float32Array;
  private readonly accY: Float32Array;

  constructor(cfg: BoidsConfig) {
    this.cfg = cfg;
    const n = cfg.count;
    this.posX = new Float32Array(n);
    this.posY = new Float32Array(n);
    this.velX = new Float32Array(n);
    this.velY = new Float32Array(n);
    this.accX = new Float32Array(n);
    this.accY = new Float32Array(n);

    // Deterministic initial scatter, driven entirely by the seed.
    const rand = mulberry32(cfg.seed);
    for (let i = 0; i < n; i++) {
      this.posX[i] = rand() * cfg.width;
      this.posY[i] = rand() * cfg.height;
      const angle = rand() * Math.PI * 2;
      const speed = cfg.maxSpeed * (0.5 + 0.5 * rand());
      this.velX[i] = Math.cos(angle) * speed;
      this.velY[i] = Math.sin(angle) * speed;
    }
  }

  get count(): number {
    return this.cfg.count;
  }

  /** Advance the simulation by one fixed timestep `dt` (seconds). */
  step(dt: number): void {
    const {
      count,
      perceptionRadius,
      separationRadius,
      maxSpeed,
      maxForce,
      separationWeight,
      alignmentWeight,
      cohesionWeight,
      width,
      height,
    } = this.cfg;
    const percSq = perceptionRadius * perceptionRadius;
    const sepSq = separationRadius * separationRadius;

    // Pass 1: accumulate steering forces for every boid.
    for (let i = 0; i < count; i++) {
      const pxi = this.posX[i];
      const pyi = this.posY[i];

      let sepX = 0, sepY = 0, sepN = 0;
      let aliX = 0, aliY = 0, aliN = 0;
      let cohX = 0, cohY = 0, cohN = 0;

      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        const dx = this.posX[j] - pxi;
        const dy = this.posY[j] - pyi;
        const d2 = dx * dx + dy * dy;
        if (d2 === 0 || d2 > percSq) continue;

        aliX += this.velX[j]; aliY += this.velY[j]; aliN++;
        cohX += this.posX[j]; cohY += this.posY[j]; cohN++;

        if (d2 < sepSq) {
          // Push away, weighted by 1/distance so close birds repel harder.
          const inv = 1 / Math.sqrt(d2);
          sepX -= dx * inv * inv;
          sepY -= dy * inv * inv;
          sepN++;
        }
      }

      let ax = 0, ay = 0;

      if (aliN > 0) {
        const s = steer(aliX / aliN, aliY / aliN, this.velX[i], this.velY[i], maxSpeed, maxForce);
        ax += s.x * alignmentWeight;
        ay += s.y * alignmentWeight;
      }
      if (cohN > 0) {
        const s = steer(cohX / cohN - pxi, cohY / cohN - pyi, this.velX[i], this.velY[i], maxSpeed, maxForce);
        ax += s.x * cohesionWeight;
        ay += s.y * cohesionWeight;
      }
      if (sepN > 0) {
        const s = steer(sepX, sepY, this.velX[i], this.velY[i], maxSpeed, maxForce);
        ax += s.x * separationWeight;
        ay += s.y * separationWeight;
      }

      this.accX[i] = ax;
      this.accY[i] = ay;
    }

    // Pass 2: integrate (semi-implicit Euler) and wrap toroidally.
    for (let i = 0; i < count; i++) {
      let vx = this.velX[i] + this.accX[i] * dt;
      let vy = this.velY[i] + this.accY[i] * dt;

      const sp = Math.sqrt(vx * vx + vy * vy);
      if (sp > maxSpeed) {
        const k = maxSpeed / sp;
        vx *= k;
        vy *= k;
      }
      this.velX[i] = vx;
      this.velY[i] = vy;

      let px = this.posX[i] + vx * dt;
      let py = this.posY[i] + vy * dt;
      if (px < 0) px += width; else if (px >= width) px -= width;
      if (py < 0) py += height; else if (py >= height) py -= height;
      this.posX[i] = px;
      this.posY[i] = py;
    }
  }
}

interface Vec2 {
  x: number;
  y: number;
}

/**
 * Reynolds steering: turn a desired direction into a force, by pointing the
 * bird's velocity toward `maxSpeed` along that direction and clamping the
 * required change to `maxForce`.
 */
function steer(
  targetX: number,
  targetY: number,
  velX: number,
  velY: number,
  maxSpeed: number,
  maxForce: number,
): Vec2 {
  const mag = Math.sqrt(targetX * targetX + targetY * targetY);
  if (mag === 0) return { x: 0, y: 0 };
  const desiredX = (targetX / mag) * maxSpeed;
  const desiredY = (targetY / mag) * maxSpeed;
  let sx = desiredX - velX;
  let sy = desiredY - velY;
  const sm = Math.sqrt(sx * sx + sy * sy);
  if (sm > maxForce) {
    const k = maxForce / sm;
    sx *= k;
    sy *= k;
  }
  return { x: sx, y: sy };
}
