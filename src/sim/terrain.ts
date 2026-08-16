// Pure terrain height field over fbm2. Both the sim (flock floors, player
// ground avoidance) and the renderer (chunk displacement) sample THIS class at
// absolute world coordinates, so they can never disagree about where the
// ground is.

import { fbm2 } from './noise';

/** Anything that can answer "how high is the ground at (x, z)?" */
export interface HeightSampler {
  heightAt(x: number, z: number): number;
}

export interface TerrainConfig {
  seed: number;
  baseY: number;     // mean ground level (world y)
  amplitude: number; // fbm2 output [-1,1] scales to ±amplitude around baseY
  scale: number;     // world units per noise unit (dominant hill wavelength)
  octaves: number;
}

export const defaultTerrainConfig: Omit<TerrainConfig, 'seed'> = {
  baseY: -140,
  amplitude: 90,
  scale: 600,
  octaves: 4,
};

export class Terrain implements HeightSampler {
  constructor(readonly cfg: TerrainConfig) {}

  heightAt(x: number, z: number): number {
    const c = this.cfg;
    return c.baseY + fbm2(x / c.scale, z / c.scale, c.seed, c.octaves) * c.amplitude;
  }

  /**
   * Grid-sampled maximum height over the square [cx±half, cz±half]. Used to
   * place flock homes and conservative flat floors above the local terrain.
   * 9×9 samples at half-extent ~200 (step ~50) is dense enough given the
   * dominant wavelength is `scale` (600) — but it IS a sampled max, so callers
   * should add a safety margin.
   */
  maxHeightIn(cx: number, cz: number, half: number): number {
    const N = 8; // samples per axis = N+1
    let max = -Infinity;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const h = this.heightAt(cx - half + (2 * half * i) / N, cz - half + (2 * half * j) / N);
        if (h > max) max = h;
      }
    }
    return max;
  }
}
