// src/render/environment/stars.ts
import * as THREE from 'three';
import { mulberry32 } from '../../sim/rng';

const COUNT = 2600;
// Inside the Sky box (450000 scale → ±225000 half-extent) so stars draw in
// front of it; far enough that the floating-origin cap (~17k) is no parallax.
const RADIUS = 200000;

/**
 * A fixed, seeded starfield on a dome. Opacity comes from the mood (`stars`),
 * so it crossfades in with night. Unfogged, depth-tested (hills occlude it),
 * and twinkles a little in the shader.
 */
export class Starfield {
  readonly points: THREE.Points;
  private readonly mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const rand = mulberry32(0x5741);
    const pos = new Float32Array(COUNT * 3);
    const mag = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      // Upper hemisphere plus a little below the horizon (hidden by hills/haze).
      const y = rand() * 1.08 - 0.08;
      const th = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(th) * r * RADIUS;
      pos[i * 3 + 1] = y * RADIUS;
      pos[i * 3 + 2] = Math.sin(th) * r * RADIUS;
      mag[i] = Math.pow(rand(), 3); // mostly faint, a few bright
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aMag;
        uniform float uTime; uniform float uPx;
        varying float vB;
        void main() {
          float tw = 0.75 + 0.25 * sin(uTime * (1.3 + aMag * 2.0) + position.x * 0.001);
          vB = (0.45 + 0.9 * aMag) * tw;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = uPx * (1.4 + 2.2 * aMag);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; varying float vB;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vB, a * uOpacity * vB);
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = -1; // before the flock/shimmer transparents
    scene.add(this.points);
  }

  update(opacity: number, time: number, pixelRatio: number, centerX: number, centerZ: number): void {
    this.mat.uniforms.uOpacity.value = opacity;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uPx.value = pixelRatio;
    this.points.visible = opacity > 0.001;
    // Ride with the follow point so the dome never drifts relative to the view.
    this.points.position.set(centerX, 0, centerZ);
  }
}

/**
 * Below the horizon three's Sky renders black, which would swallow the hills
 * and the (black) birds. This dome paints a night gradient over it — a glow at
 * the horizon that matches the fog colour (so distant terrain melts into it and
 * silhouettes read), falling to a deep blue at the zenith. Its opacity is the
 * mood's `stars`, so it crossfades in with night and is absent by day.
 * Not tone-mapped: exposure (0.42) would crush these values to black.
 */
export class NightDome {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { uOpacity: { value: 0 }, uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color(0x03050c) } },
      vertexShader: /* glsl */ `
        varying float vY;
        void main() {
          vY = normalize(position).y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; uniform vec3 uHorizon; uniform vec3 uZenith;
        varying float vY;
        void main() {
          float t = pow(clamp(vY, 0.0, 1.0), 0.45);
          gl_FragColor = vec4(mix(uHorizon, uZenith, t), uOpacity);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.05, 32, 16), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2; // over the sky, under the stars
    scene.add(this.mesh);
  }

  update(opacity: number, horizonHex: number, centerX: number, centerZ: number): void {
    this.mat.uniforms.uOpacity.value = opacity;
    this.mat.uniforms.uHorizon.value.setHex(horizonHex);
    this.mesh.visible = opacity > 0.001;
    this.mesh.position.set(centerX, 0, centerZ);
  }
}
