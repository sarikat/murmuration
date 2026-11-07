// Activates/deactivates region flocks around a moving center and steps the
// active ones. Pure sim: specs come from worldGen (deterministic per region +
// world seed), so deactivating and re-entering a region rebuilds the exact
// same initial flock. Render code only iterates `active`.

import { Flock, type BoidsConfig } from './flock';
import { flockSpecForRegion, REGION_SIZE, type FlockSpec } from './worldGen';
import type { Terrain } from './terrain';
import type { Influence } from './influence';
import type { Vec3 } from './vec3';

// Activation sits beyond the fog far plane (≤1600) so flocks fade in through
// haze; the deactivation radius adds hysteresis so a hovering player can't
// thrash a flock on/off at the edge.
const ACTIVATE_RADIUS = 2000;
const DEACTIVATE_RADIUS = 2600;
const MAX_ACTIVE = 3;      // nearest wins — caps sim + render cost
const SCAN_INTERVAL = 30;  // steps between region scans (~0.5 s at 60 Hz)
const NEIGHBORHOOD = 2;    // scan a 5×5 region block around the center

export class FlockManager {
  /** Active flocks keyed by "rx,rz". Iteration order = activation order. */
  readonly active = new Map<string, Flock>();
  // Absolute world coords of the render origin (floating-origin rebase).
  private originX = 0;
  private originZ = 0;
  private steps = 0;
  // Memoized specs (pure function of region + seed, so never invalidated).
  private readonly specs = new Map<string, FlockSpec | null>();

  constructor(
    private readonly cfg: BoidsConfig,
    private readonly terrain: Terrain,
    private readonly worldSeed: number,
  ) {}

  /**
   * Step every active flock, occasionally rescanning the neighborhood around
   * `center` (render-space coords — the player or god-mode target). The single
   * influence is passed to every flock; the per-bird radius gate inside
   * Flock.step limits it spatially.
   */
  update(dt: number, center: Vec3, influence?: Influence): void {
    if (this.steps % SCAN_INTERVAL === 0) this.refresh(center);
    this.steps++;
    for (const f of this.active.values()) f.step(dt, influence);
  }

  /** Active flock whose home is nearest to `pos` (render space), or null. */
  nearestTo(pos: Vec3): Flock | null {
    let best: Flock | null = null;
    let bestD = Infinity;
    for (const f of this.active.values()) {
      const d = Math.hypot(f.home.x - pos.x, f.home.z - pos.z);
      if (d < bestD) { bestD = d; best = f; }
    }
    return best;
  }

  totalBirds(): number {
    let n = 0;
    for (const f of this.active.values()) n += f.count;
    return n;
  }

  /**
   * Every flock (active or not) whose home is within `maxR` of `center`
   * (render space), nearest first, homes in render space. Derived purely from
   * the memoized specs — this is how the renderer teases far-off murmurations
   * without paying to simulate them.
   */
  flocksWithin(center: Vec3, maxR: number): { spec: FlockSpec; home: Vec3; d: number; active: boolean }[] {
    const ax = center.x + this.originX;
    const az = center.z + this.originZ;
    const reach = Math.ceil(maxR / REGION_SIZE);
    const rx0 = Math.floor(ax / REGION_SIZE);
    const rz0 = Math.floor(az / REGION_SIZE);
    const out: { spec: FlockSpec; home: Vec3; d: number; active: boolean }[] = [];
    for (let rx = rx0 - reach; rx <= rx0 + reach; rx++) {
      for (let rz = rz0 - reach; rz <= rz0 + reach; rz++) {
        const spec = this.specFor(rx, rz);
        if (!spec) continue;
        const d = Math.hypot(spec.home.x - ax, spec.home.z - az);
        if (d > maxR) continue;
        out.push({ spec, d, active: this.active.has(`${rx},${rz}`), home: { x: spec.home.x - this.originX, y: spec.home.y, z: spec.home.z - this.originZ } });
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** Floating-origin rebase: shift all active flocks into the new render frame. */
  applyOffset(dx: number, dz: number): void {
    this.originX += dx;
    this.originZ += dz;
    for (const f of this.active.values()) f.applyOffset(dx, dz);
  }

  private specFor(rx: number, rz: number): FlockSpec | null {
    const key = `${rx},${rz}`;
    let s = this.specs.get(key);
    if (s === undefined) {
      s = flockSpecForRegion(rx, rz, this.worldSeed, this.terrain);
      this.specs.set(key, s);
    }
    return s;
  }

  private refresh(center: Vec3): void {
    const ax = center.x + this.originX; // absolute center
    const az = center.z + this.originZ;

    // Deactivate flocks that drifted out of range (hysteresis: 2600 > 2000).
    for (const [key, f] of this.active) {
      const d = Math.hypot(f.home.x - center.x, f.home.z - center.z);
      if (d > DEACTIVATE_RADIUS) this.active.delete(key);
    }

    if (this.active.size >= MAX_ACTIVE) return;

    // Gather inactive specs in the 5×5 neighborhood within activation range.
    const rx0 = Math.floor(ax / REGION_SIZE);
    const rz0 = Math.floor(az / REGION_SIZE);
    const candidates: { spec: FlockSpec; d: number }[] = [];
    for (let rx = rx0 - NEIGHBORHOOD; rx <= rx0 + NEIGHBORHOOD; rx++) {
      for (let rz = rz0 - NEIGHBORHOOD; rz <= rz0 + NEIGHBORHOOD; rz++) {
        if (this.active.has(`${rx},${rz}`)) continue;
        const spec = this.specFor(rx, rz);
        if (!spec) continue;
        const d = Math.hypot(spec.home.x - ax, spec.home.z - az);
        if (d <= ACTIVATE_RADIUS) candidates.push({ spec, d });
      }
    }
    candidates.sort((a, b) => a.d - b.d); // nearest wins

    for (const { spec } of candidates) {
      if (this.active.size >= MAX_ACTIVE) break;
      this.active.set(`${spec.rx},${spec.rz}`, new Flock(this.cfg, {
        count: spec.count,
        seed: spec.seed,
        // Specs are absolute; flocks live in render space.
        home: { x: spec.home.x - this.originX, y: spec.home.y, z: spec.home.z - this.originZ },
        halfX: spec.halfX, halfY: spec.halfY, halfZ: spec.halfZ,
        floorY: spec.floorY,
      }));
    }
  }
}
