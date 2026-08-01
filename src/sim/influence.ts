import type { Vec3 } from './vec3';

/**
 * A localized effect the flock reacts to. Generalizes the M1 predator:
 * - 'predator' → birds within `radius` flee.
 * - 'peer'     → birds within `radius` align toward `vel` and cohere toward `pos`.
 * Both the God-mode dragged sphere and the Fly-mode player bird produce one of these.
 */
export interface Influence {
  pos: Vec3;
  vel: Vec3;
  role: 'predator' | 'peer';
  radius: number;
  weight: number;
  active: boolean;
}

export const makeInfluence = (over: Partial<Influence> = {}): Influence => ({
  pos: { x: 0, y: 0, z: 0 },
  vel: { x: 0, y: 0, z: 0 },
  role: 'predator',
  radius: 60,
  weight: 3.0,
  active: false,
  ...over,
});
