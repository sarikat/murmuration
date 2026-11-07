// PURE (no three.js) — how visible a far-off murmuration's shimmer is.
// Fog makes everything beyond ~1300–1600u invisible (ADR 0010/0012), and
// flocks only simulate within 2000u (ADR 0013). The shimmer is a cheap,
// unsimulated, fog-ignoring smudge that fills that gap so distant flocks can
// be *seen* and flown toward. It fades out as you approach (the real birds
// fade in through the haze) and fades out again at the edge of the world view.

/** Shimmer is fully gone inside this distance (real birds take over). */
export const SHIMMER_NEAR_0 = 900;
/** …and fully faded in by this distance. */
export const SHIMMER_NEAR_1 = 2000;
/** Starts fading out with distance here… */
export const SHIMMER_FAR_1 = 3500;
/** …and is gone (and not drawn) beyond this. */
export const SHIMMER_FAR_0 = 5500;
/** Peak opacity — a hint on the horizon, never a solid shape. */
export const SHIMMER_PEAK = 0.45;

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function shimmerAlpha(d: number): number {
  return SHIMMER_PEAK * smooth(SHIMMER_NEAR_0, SHIMMER_NEAR_1, d) * (1 - smooth(SHIMMER_FAR_1, SHIMMER_FAR_0, d));
}
