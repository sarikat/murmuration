// src/render/environment/moods.ts
// PURE mood system — NO three.js import (runs in Vitest's node env). Drives the
// entire visual atmosphere; the Three.js layer only reads these values.

export interface Mood {
  name: string;
  sky: {
    turbidity: number;
    rayleigh: number;
    mieCoefficient: number;
    mieDirectionalG: number;
    elevation: number; // sun elevation in degrees above the horizon
    azimuth: number;   // sun azimuth in degrees
  };
  fog: { color: number; near: number; far: number };
  ambient: { color: number; intensity: number };
  key: { color: number; intensity: number }; // directional "sun" light
  flockTint: number; // multiplied into the flock material so birds read on bright skies
  wraithRim: number; // player-bird rim + dissolve-edge colour; the mood's light on the wraith
  terrain: { color: number }; // ground chunks — dark desaturated variant of the fog color
  trees: { color: number };   // conifer silhouettes — near-black in the mood palette
}

// Three moods, warm calming arc. Tuning is expected to change during playtest;
// keep the SHAPE stable (tests assert names/order/ranges, not exact values).
export const MOODS: Mood[] = [
  {
    name: 'dawn',
    sky: { turbidity: 6, rayleigh: 2.6, mieCoefficient: 0.003, mieDirectionalG: 0.7, elevation: 4, azimuth: 180 },
    // Fog is LINEAR (visibility hits exactly zero at `far`): a dense haze that
    // fully hides chunk/flock streaming, which happens beyond 1800u.
    fog: { color: 0xb9a7c9, near: 100, far: 1500 },
    ambient: { color: 0x8a9ccc, intensity: 0.7 },
    key: { color: 0xffd9c0, intensity: 1.1 },
    flockTint: 0x2a2740,
    // dawn — rose, reading against the 0xb9a7c9 haze
    wraithRim: 0xffb7c8,
    terrain: { color: 0x2e2a3e },
    trees: { color: 0x1c1828 },
  },
  {
    name: 'golden',
    sky: { turbidity: 8, rayleigh: 1.4, mieCoefficient: 0.004, mieDirectionalG: 0.72, elevation: 9, azimuth: 165 },
    fog: { color: 0xe0a866, near: 120, far: 1600 },
    ambient: { color: 0xcaa070, intensity: 0.85 },
    key: { color: 0xffe0a0, intensity: 1.35 },
    flockTint: 0x3a2a18,
    // golden — warm gold, continuous with the key light
    wraithRim: 0xffc070,
    terrain: { color: 0x3a2e22 },
    trees: { color: 0x241d14 },
  },
  {
    name: 'dusk',
    sky: { turbidity: 10, rayleigh: 3.2, mieCoefficient: 0.004, mieDirectionalG: 0.71, elevation: 2, azimuth: 150 },
    fog: { color: 0x6a4a72, near: 80, far: 1300 },
    ambient: { color: 0x4a3f6a, intensity: 0.6 },
    key: { color: 0xffb98a, intensity: 0.95 },
    flockTint: 0x1a1230,
    // dusk — hot ember against 0x6a4a72; the strongest contrast of the three
    wraithRim: 0xff8a5a,
    terrain: { color: 0x241c30 },
    trees: { color: 0x161020 },
  },
];

/**
 * Sun unit vector from elevation/azimuth (degrees), matching three's
 * Spherical.setFromSphericalCoords(1, phi, theta) so sky.ts and lights agree.
 */
export function sunPosition(elevationDeg: number, azimuthDeg: number): { x: number; y: number; z: number } {
  const phi = ((90 - elevationDeg) * Math.PI) / 180;
  const theta = (azimuthDeg * Math.PI) / 180;
  const sinPhi = Math.sin(phi);
  return { x: sinPhi * Math.sin(theta), y: Math.cos(phi), z: sinPhi * Math.cos(theta) };
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Per-channel linear blend of two 0xRRGGBB colours; returns a 0xRRGGBB int. */
export function lerpColor(a: number, b: number, t: number): number {
  const k = clamp01(t);
  // `>>>` masks the inputs as unsigned 0xRRGGBB (callers pass MOODS presets).
  const ar = (a >>> 16) & 0xff, ag = (a >>> 8) & 0xff, ab = a & 0xff;
  const br = (b >>> 16) & 0xff, bg = (b >>> 8) & 0xff, bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp01(t);

/** Interpolate two moods into a new Mood value (for the crossfade). */
export function lerpMood(a: Mood, b: Mood, t: number): Mood {
  const k = clamp01(t);
  return {
    name: k < 0.5 ? a.name : b.name,
    sky: {
      turbidity: lerp(a.sky.turbidity, b.sky.turbidity, k),
      rayleigh: lerp(a.sky.rayleigh, b.sky.rayleigh, k),
      mieCoefficient: lerp(a.sky.mieCoefficient, b.sky.mieCoefficient, k),
      mieDirectionalG: lerp(a.sky.mieDirectionalG, b.sky.mieDirectionalG, k),
      elevation: lerp(a.sky.elevation, b.sky.elevation, k),
      azimuth: lerp(a.sky.azimuth, b.sky.azimuth, k),
    },
    fog: {
      color: lerpColor(a.fog.color, b.fog.color, k),
      near: lerp(a.fog.near, b.fog.near, k),
      far: lerp(a.fog.far, b.fog.far, k),
    },
    ambient: { color: lerpColor(a.ambient.color, b.ambient.color, k), intensity: lerp(a.ambient.intensity, b.ambient.intensity, k) },
    key: { color: lerpColor(a.key.color, b.key.color, k), intensity: lerp(a.key.intensity, b.key.intensity, k) },
    flockTint: lerpColor(a.flockTint, b.flockTint, k),
    wraithRim: lerpColor(a.wraithRim, b.wraithRim, k),
    terrain: { color: lerpColor(a.terrain.color, b.terrain.color, k) },
    trees: { color: lerpColor(a.trees.color, b.trees.color, k) },
  };
}

/** Normalized crossfade progress; duration<=0 means an instant switch. */
export function crossfadeT(elapsed: number, duration: number): number {
  if (duration <= 0) return 1;
  return clamp01(elapsed / duration);
}

/** Next mood index, wrapping. */
export function nextMoodIndex(current: number, count: number): number {
  return (current + 1) % count;
}
