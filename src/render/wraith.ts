// src/render/wraith.ts
// PURE wraith math — NO three.js import (runs in Vitest's node env).
// Maps flight state to the dissolve/rim parameters the wraith material reads.

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

// --- Tuning constants (playtest is expected to move these) ---

/** Solidity gained per unit of positive speed change. The sim's flapImpulse is
 *  50, so one flap charges ~0.35 — deliberately partial. */
export const EFFORT_GAIN = 0.007;

/** Seconds for the effort charge to halve. MUST stay above playerBirdRenderer's
 *  FLAP_BURST (0.9s), or solidity flickers inside a single wingbeat. At 1.75s
 *  ordinary cruising never got back to ghost between wingbeats, so the pass was
 *  never actually seen; 1.1s leaves the flap intact but bleeds off in ~3s. */
export const CHARGE_HALF_LIFE = 1.1;

/** Attack time constant: solidity reaches ~95% of charge in ~3 * ATTACK_TAU,
 *  i.e. ~0.15s. Small enough to feel immediate, large enough not to pop. */
export const ATTACK_TAU = 0.05;

/** Ceiling on dissolve. The shader's erosion front is `aFray - (1 - dissolve)`,
 *  so this is where the front stops.
 *
 *  0.65 parked the front at exactly aFray 0.35 — the wrist — which made the
 *  inequality tight: the inner wings, body and tail root could not erode AT
 *  ALL, and those are most of the silhouette. At the chase camera the bird just
 *  read as a bird. 0.92 carries the front inboard of the wrist so a whole wing
 *  comes apart, while the legibility floor holds structurally instead: the body,
 *  head, beak and eyes have frayWeight 0 and can never erode at any dissolve. */
export const MAX_DISSOLVE = 0.92;

/** Rim intensity when fully material / fully ghosted. RIM_MIN is a floor, not
 *  zero, so a dark bird stays legible against dusk's dark fog. */
export const RIM_MIN = 0.35;
export const RIM_MAX = 1.0;

// --- Where the bird frays ---

export type FrayPart = 'body' | 'innerWing' | 'outerWing' | 'tail';

/** Local-space extents the wing/tail shapes are authored in
 *  (see playerBirdRenderer's make*Geometry functions). */
const INNER_WING_SPAN = 1.5;  // shoulder x=0 -> wrist x=1.5
const OUTER_WING_SPAN = 1.8;  // wrist x=0 -> swept tip x=1.8
const TAIL_LENGTH = 1.38;     // root z=0 -> feather notches z=-1.38
const WRIST_FRAY = 0.35;      // fray weight at the wrist, shared by both panels

/**
 * Fray weight (0..1) for a vertex, from the local coordinates each part is
 * authored in. 0 never dissolves; 1 frays hardest. Continuous across the wrist
 * joint so the wing does not show a seam as it comes apart.
 */
export function frayWeight(part: FrayPart, x: number, z: number): number {
  switch (part) {
    case 'body':
      return 0;
    case 'innerWing':
      return clamp01(x / INNER_WING_SPAN) * WRIST_FRAY;
    case 'outerWing':
      return WRIST_FRAY + clamp01(x / OUTER_WING_SPAN) * (1 - WRIST_FRAY);
    case 'tail':
      return clamp01(-z / TAIL_LENGTH);
  }
}

// --- Solidity dynamics ---

export interface WraithState {
  /** Effort accumulator: jumps on exertion, bleeds away at CHARGE_HALF_LIFE. */
  charge: number;
  /** What the material actually reads; chases `charge` at ATTACK_TAU. */
  solidity: number;
}

export const initialWraithState = (): WraithState => ({ charge: 0, solidity: 0 });

/**
 * Advance the wraith one frame.
 *
 * `speedDelta` is the change in the player's speed since the last frame. Drag
 * continuously pulls speed toward minSpeed, so any POSITIVE delta is exertion:
 * a large jump is a flap, a small sustained one is held throttle. Negative
 * deltas are drag and contribute nothing.
 */
export function stepWraith(state: WraithState, speedDelta: number, dt: number): WraithState {
  if (dt <= 0) return state;

  const effort = speedDelta > 0 ? speedDelta * EFFORT_GAIN : 0;
  const decayed = state.charge * Math.pow(0.5, dt / CHARGE_HALF_LIFE);
  const charge = clamp01(decayed + effort);

  // Exponential approach — frame-rate independent, unlike a raw lerp factor.
  const k = 1 - Math.exp(-dt / ATTACK_TAU);
  const solidity = clamp01(state.solidity + (charge - state.solidity) * k);

  return { charge, solidity };
}

/** Map solidity to what the material needs. Dissolve and rim run opposite: the
 *  ghost is heavily dissolved and strongly rimmed; the material bird is neither. */
export function wraithVisuals(solidity: number): { dissolve: number; rimIntensity: number } {
  const s = clamp01(solidity);
  return {
    dissolve: MAX_DISSOLVE * (1 - s),
    rimIntensity: RIM_MIN + (RIM_MAX - RIM_MIN) * (1 - s),
  };
}
