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
  stars: number; // 0..1 starfield opacity (night only; crossfades like everything else)
}

// Four moods: a warm calming arc into a cool moonlit night. Tuning is expected to change during playtest;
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
    stars: 0,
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
    stars: 0,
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
    stars: 0.08, // the first stars, so dusk→night arrives rather than switches
  },
  {
    name: 'night',
    // Sun well below the horizon: three's Sky falls to a deep blue-black with a
    // faint glow at the horizon. The key light hands over to the moon
    // (keyLightDirection), so the world isn't lit from underneath.
    sky: { turbidity: 2, rayleigh: 1.2, mieCoefficient: 0.002, mieDirectionalG: 0.8, elevation: -6, azimuth: 150 },
    // Brighter than it looks here: exposure (0.42) darkens lit surfaces a lot.
    fog: { color: 0x2e3a66, near: 60, far: 1200 },
    ambient: { color: 0x3a4a7a, intensity: 0.6 },
    key: { color: 0xa8c0ff, intensity: 0.6 },
    // Starlings as black cut-outs against the slightly brighter haze.
    flockTint: 0x05060c,
    // night — cold moonlit blue, reading against the 0x2e3a66 haze
    wraithRim: 0x9fd8ff,
    terrain: { color: 0x0e1322 },
    trees: { color: 0x070912 },
    stars: 1,
  },
];

/** Sun elevation (deg) at/above which the key light is pure sun… */
export const MOON_HANDOVER_HI = 2;
/** …and at/below which it is pure moon. */
export const MOON_HANDOVER_LO = -6; // = night's sun elevation: the handover spans the whole dusk→night fade
// A low moon over the hills: the chase camera looks ~14° down, so the top of
// the frame is only ~16° above the horizon — anything higher is never seen.
export const MOON_ELEVATION = 11;
/** Moon azimuth relative to the sun. NOT 180: blending two near-opposite
 *  directions whips the normalized light around mid-fade. 40° keeps the
 *  sun→moon handover a gentle ~45° arc. */
export const MOON_AZIMUTH_OFFSET = 40;

/**
 * Direction the key light shines FROM. Above the horizon it is the sun; as the
 * sun sets it blends (smoothly, so crossfades never jump) to a moon risen
 * MOON_AZIMUTH_OFFSET around the sky from it. Unit vector, same convention as sunPosition.
 */
export function keyLightDirection(elevationDeg: number, azimuthDeg: number): { x: number; y: number; z: number } {
  const sun = sunPosition(elevationDeg, azimuthDeg);
  const moon = sunPosition(MOON_ELEVATION, azimuthDeg + MOON_AZIMUTH_OFFSET);
  const t = clamp01((MOON_HANDOVER_HI - elevationDeg) / (MOON_HANDOVER_HI - MOON_HANDOVER_LO));
  const k = t * t * (3 - 2 * t);
  const x = sun.x + (moon.x - sun.x) * k, y = sun.y + (moon.y - sun.y) * k, z = sun.z + (moon.z - sun.z) * k;
  const m = Math.hypot(x, y, z) || 1;
  return { x: x / m, y: y / m, z: z / m };
}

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
    stars: lerp(a.stars, b.stars, k),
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
