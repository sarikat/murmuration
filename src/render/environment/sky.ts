// src/render/environment/sky.ts
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { sunPosition, type Mood } from './moods';

/** Procedural atmospheric-scattering sky (three's Sky) + a sun direction. */
export class SkyDome {
  readonly mesh: Sky;
  /** Current sun unit vector — the light layer reuses this so shadows/keylight match. */
  readonly sun = new THREE.Vector3();

  constructor() {
    this.mesh = new Sky();
    this.mesh.scale.setScalar(450000); // large enough to sit behind everything
  }

  apply(mood: Mood): void {
    const u = this.mesh.material.uniforms;
    u.turbidity.value = mood.sky.turbidity;
    u.rayleigh.value = mood.sky.rayleigh;
    u.mieCoefficient.value = mood.sky.mieCoefficient;
    u.mieDirectionalG.value = mood.sky.mieDirectionalG;
    const p = sunPosition(mood.sky.elevation, mood.sky.azimuth);
    this.sun.set(p.x, p.y, p.z);
    u.sunPosition.value.copy(this.sun);
  }
}
