/**
 * Procedural textures computed as raw RGBA bytes (ADR 0024).
 *
 * These used to be drawn with a 2D <canvas> and uploaded as CanvasTextures.
 * Safari's fingerprinting protection adds random noise to canvas pixels read
 * back by the page — including WebGL uploads — and in a soft, mostly
 * transparent texture magnified across the sky (the clouds) that noise shows
 * as coloured confetti blocks. Computing the pixels ourselves sidesteps the
 * canvas entirely. The pixel generators are pure (tested); `toTexture` wraps
 * them for Three.
 */
import * as THREE from 'three';
import { mulberry32 } from '../sim/rng'; // the moon's maria have always used this seed

export type Pixels = Uint8Array<ArrayBuffer>; // RGBA, row-major, size × size

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (e0: number, e1: number, x: number) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

/** Piecewise-linear lookup through [t, value] stops (like a canvas gradient). */
export function stopsAt(stops: ReadonlyArray<readonly [number, number]>, t: number): number {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [t1, v1] = stops[i];
    if (t <= t1) { const [t0, v0] = stops[i - 1]; return v0 + ((t - t0) / (t1 - t0)) * (v1 - v0); }
  }
  return stops[stops.length - 1][1];
}

/** White, with alpha falling off radially through `stops` (t = r / half-size). */
export function radialGlow(size: number, stops: ReadonlyArray<readonly [number, number]>): Pixels {
  const px = new Uint8Array(size * size * 4);
  const h = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const t = Math.hypot(x + 0.5 - h, y + 0.5 - h) / h;
    const o = (y * size + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = 255;
    px[o + 3] = Math.round(255 * clamp01(stopsAt(stops, t)));
  }
  return px;
}

/** A soft fluffy cloud puff: overlapping radial blobs composited "over". */
export function cloudPuff(size: number): Pixels {
  const blobs: [number, number, number, number][] = [ // cx, cy, r (fractions of size), peak alpha
    [0.5, 0.55, 0.42, 0.9], [0.35, 0.5, 0.3, 0.7], [0.65, 0.52, 0.32, 0.7], [0.5, 0.42, 0.26, 0.6],
  ];
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0;
    for (const [bx, by, br, ba] of blobs) {
      const t = Math.hypot((x + 0.5) / size - bx, (y + 0.5) / size - by) / br;
      const b = ba * clamp01(1 - t);
      a = b + a * (1 - b);
    }
    const o = (y * size + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = 255;
    px[o + 3] = Math.round(255 * a);
  }
  return px;
}

/**
 * The crescent moon: a pale disc with soft darker maria, the lit limb on the
 * right, the rest dimmed to ~7% earthshine behind a soft terminator.
 */
export function crescentMoon(size: number): Pixels {
  const px = new Uint8Array(size * size * 4);
  const R = size * 0.42, c = size / 2;
  const rand = mulberry32(0x0b00);
  const maria = Array.from({ length: 14 }, () => ({
    x: c + (rand() - 0.5) * R * 1.4, y: c + (rand() - 0.5) * R * 1.4, r: R * (0.1 + rand() * 0.28),
  }));
  const lit = [0xf4, 0xf2, 0xea], dim = [0xcf, 0xcb, 0xbf], mare = [120, 118, 112];
  const ox = c - R * 0.55; // centre of the shadowing disc (toward the unlit side)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x + 0.5, fy = y + 0.5;
    const d = Math.hypot(fx - c, fy - c);
    const disc = clamp01(R + 0.5 - d); // ~1px antialiased rim
    const o = (y * size + x) * 4;
    if (disc <= 0) continue;
    // Base shading, brighter toward the upper-left.
    const t = clamp01((Math.hypot(fx - (c - R * 0.2), fy - (c - R * 0.2)) - R * 0.1) / (R * 1.1));
    let r = lit[0] + (dim[0] - lit[0]) * t, g = lit[1] + (dim[1] - lit[1]) * t, b = lit[2] + (dim[2] - lit[2]) * t;
    for (const m of maria) {
      const k = 0.35 * clamp01(1 - Math.hypot(fx - m.x, fy - m.y) / m.r);
      r += (mare[0] - r) * k; g += (mare[1] - g) * k; b += (mare[2] - b) * k;
    }
    // Terminator: inside the offset disc only earthshine (7%) remains.
    const shadow = 0.93 * (1 - smooth(R * 0.92, R * 1.08, Math.hypot(fx - ox, fy - c)));
    px[o] = Math.round(r); px[o + 1] = Math.round(g); px[o + 2] = Math.round(b);
    px[o + 3] = Math.round(255 * disc * (1 - shadow));
  }
  return px;
}

/** Upload as a smooth, mipmapped texture (DataTexture defaults to nearest). */
export function toTexture(px: Pixels, size: number, srgb = true): THREE.DataTexture {
  const tex = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
