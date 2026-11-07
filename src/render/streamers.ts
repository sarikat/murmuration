// src/render/streamers.ts
// PURE (no three.js) — the Shroud's cloak streamers. Each streamer is the
// recent world-space path of an anchor point on the bird, plus the bird's
// "right" vector at each sample, so the ribbon is a flat strip of cloth that
// twists as the bird banks. The renderer turns this into a triangle strip.

export const STREAMER_POINTS = 16;
/** New sample once the anchor has moved this far (u). Ribbon length ≈ this × points. */
export const SAMPLE_SPACING = 0.8;

export interface V3 { x: number; y: number; z: number }

export class Streamer {
  /** Ring of samples, newest at `head`. Positions and right vectors. */
  readonly px = new Float32Array(STREAMER_POINTS);
  readonly py = new Float32Array(STREAMER_POINTS);
  readonly pz = new Float32Array(STREAMER_POINTS);
  readonly rx = new Float32Array(STREAMER_POINTS);
  readonly ry = new Float32Array(STREAMER_POINTS);
  readonly rz = new Float32Array(STREAMER_POINTS);
  private head = 0;
  private count = 0;

  get length(): number { return this.count; }

  /** Index of the k-th newest sample (k = 0 is the anchor end). */
  at(k: number): number { return (this.head - k + STREAMER_POINTS * 2) % STREAMER_POINTS; }

  /**
   * Feed the anchor's current position. The newest sample always tracks the
   * anchor exactly (no gap at the body); a new sample is committed once the
   * anchor has moved SAMPLE_SPACING from the previous committed one.
   */
  update(p: V3, right: V3): void {
    if (this.count === 0) { this.write(this.head, p, right); this.count = 1; return; }
    const prev = this.at(1);
    const moved = this.count > 1
      ? Math.hypot(p.x - this.px[prev], p.y - this.py[prev], p.z - this.pz[prev])
      : Infinity;
    if (moved >= SAMPLE_SPACING) {
      this.head = (this.head + 1) % STREAMER_POINTS;
      if (this.count < STREAMER_POINTS) this.count++;
    }
    this.write(this.head, p, right);
  }

  /** Drop the history (e.g. when the bird is hidden and reappears elsewhere). */
  reset(): void { this.count = 0; }

  /** Floating-origin rebase (ADR 0014). */
  applyOffset(dx: number, dz: number): void {
    for (let i = 0; i < STREAMER_POINTS; i++) { this.px[i] -= dx; this.pz[i] -= dz; }
  }

  private write(i: number, p: V3, r: V3): void {
    this.px[i] = p.x; this.py[i] = p.y; this.pz[i] = p.z;
    this.rx[i] = r.x; this.ry[i] = r.y; this.rz[i] = r.z;
  }
}

/** Ribbon half-width along its length t ∈ [0,1] (0 = at the bird): a cloth
 *  strip that swells slightly, then tapers to a point. */
export function streamerHalfWidth(t: number, base: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return base * (1 + 0.4 * Math.sin(Math.PI * c * 0.6)) * (1 - c);
}

/** Ribbon opacity along its length: solid at the bird, wisping away. */
export function streamerAlpha(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.pow(1 - c, 1.4);
}
