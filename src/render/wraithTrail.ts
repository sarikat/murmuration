// src/render/wraithTrail.ts
// PURE (no three.js) — the smoke the Shroud's blade tips break into.
// Follows the approved wraith-trail spec (docs/superpowers/specs/
// 2026-08-22-murmuration-wraith-trail-design.md): a world-space wake of
// glowing motes in a CPU ring buffer. Particles are born at the blades and
// stay behind; the bird outruns its own smoke.
import { mulberry32 } from '../sim/rng';

export const MAX_PARTICLES = 1024;
export const MAX_SPAWN_PER_STEP = 64; // a tab-stall can't spiral
export const DRAG_TAU = 0.5;          // s — velocity halves-ish quickly
export const BUOYANCY = 0.6;          // u/s² — motes drift up as they slow
export const FADE_IN = 0.06;          // fraction of life spent brightening
export const SIZE_BIRTH = 0.1;
export const SIZE_DEATH = 0.38;       // smoke expands as it disperses (fine sparks, not blobs)
export const LIFE_MIN = 0.9;
export const LIFE_MAX = 1.6;

/** Alpha over a mote's life u ∈ [0,1]: 0 at both ends (no pops), quadratic tail. */
export function moteAlpha(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  return Math.min(1, u / FADE_IN) * (1 - u) * (1 - u);
}

export function moteSize(u: number): number {
  const c = u < 0 ? 0 : u > 1 ? 1 : u;
  return SIZE_BIRTH + (SIZE_DEATH - SIZE_BIRTH) * c;
}

export class WraithTrail {
  readonly x = new Float32Array(MAX_PARTICLES);
  readonly y = new Float32Array(MAX_PARTICLES);
  readonly z = new Float32Array(MAX_PARTICLES);
  readonly vx = new Float32Array(MAX_PARTICLES);
  readonly vy = new Float32Array(MAX_PARTICLES);
  readonly vz = new Float32Array(MAX_PARTICLES);
  readonly age = new Float32Array(MAX_PARTICLES);
  readonly life = new Float32Array(MAX_PARTICLES); // 0 = empty slot
  private head = 0;
  private pending = 0;

  constructor(private readonly rand: () => number = mulberry32(0x5eed)) {}

  alive(i: number): boolean { return this.life[i] > 0 && this.age[i] < this.life[i]; }

  /** Spawn one mote at (x,y,z) with velocity (vx,vy,vz) + a little scatter. */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, scatter = 3): void {
    const i = this.head;
    this.head = (this.head + 1) % MAX_PARTICLES; // full pool overwrites the oldest
    const r = this.rand;
    this.x[i] = x; this.y[i] = y; this.z[i] = z;
    this.vx[i] = vx + (r() * 2 - 1) * scatter;
    this.vy[i] = vy + (r() * 2 - 1) * scatter;
    this.vz[i] = vz + (r() * 2 - 1) * scatter;
    this.age[i] = 0;
    this.life[i] = LIFE_MIN + r() * (LIFE_MAX - LIFE_MIN);
  }

  /**
   * How many motes to emit this step at `rate` motes/s, carrying the fraction
   * (a rate of 0.4/frame must still emit), capped per step.
   */
  emitCount(rate: number, dt: number): number {
    this.pending += Math.max(0, rate) * dt;
    const n = Math.min(MAX_SPAWN_PER_STEP, Math.floor(this.pending));
    this.pending -= n;
    if (this.pending > MAX_SPAWN_PER_STEP) this.pending = 0; // drop a stall's backlog
    return n;
  }

  step(dt: number): void {
    if (dt <= 0) return;
    const k = Math.exp(-dt / DRAG_TAU);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.alive(i)) continue;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      this.vx[i] *= k; this.vy[i] *= k; this.vz[i] *= k;
      this.vy[i] += BUOYANCY * dt;
      this.age[i] += dt;
    }
  }

  /** Floating-origin rebase (ADR 0014): motes are world-space render positions. */
  applyOffset(dx: number, dz: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) { this.x[i] -= dx; this.z[i] -= dz; }
  }
}
