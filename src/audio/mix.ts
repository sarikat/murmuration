// PURE (no Web Audio) — maps flight + flock state to the ambient mix, so the
// curves are testable and tunable without a browser.

export interface MixInput {
  /** 'fly' uses the player's speed; 'god' gets a constant gentle breeze. */
  mode: 'fly' | 'god';
  speed: number;     // player speed (u/s)
  minSpeed: number;  // player glide floor
  maxSpeed: number;  // player cap
  /** Birds within NEAR_RADIUS of the listener (fly: the player; god: the camera). */
  nearBirds: number;
}

export interface Mix {
  windGain: number;    // 0..1
  windCutoff: number;  // Hz — low-pass on the wind noise; faster = brighter
  flockGain: number;   // 0..1 — wingbeat whoosh
  flutterHz: number;   // amplitude-flutter rate of the whoosh
}

export const NEAR_RADIUS = 260;
/** Bird count at which the whoosh saturates. */
const FLOCK_FULL = 140;
const GOD_BREEZE = 0.18;

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

export function ambientMix(i: MixInput): Mix {
  const t = i.mode === 'fly' ? clamp01((i.speed - i.minSpeed) / (i.maxSpeed - i.minSpeed)) : 0;
  const windGain = i.mode === 'fly' ? 0.12 + 0.55 * t * t + 0.08 * t : GOD_BREEZE;
  const windCutoff = 350 + 2600 * t;
  // Perceived loudness ~ log of the number of sources; sqrt is a gentle stand-in.
  const n = clamp01(i.nearBirds / FLOCK_FULL);
  const flockGain = 0.6 * Math.sqrt(n);
  const flutterHz = 9 + 5 * n;
  return { windGain, windCutoff, flockGain, flutterHz };
}
