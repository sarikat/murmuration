import type { Vec3 } from './vec3';

export interface Predator {
  pos: Vec3;
  fearRadius: number;   // birds within this distance flee
  fleeWeight: number;   // strength relative to the base rules
  active: boolean;      // false = ignored by the flock
}

export const makePredator = (over: Partial<Predator> = {}): Predator => ({
  pos: { x: 0, y: 0, z: 0 },
  fearRadius: 60,
  fleeWeight: 3.0,
  active: false,
  ...over,
});
