import * as THREE from 'three';
import type { FlockManager } from '../sim/flockManager';
import type { Flock } from '../sim/flock';
import type { Vec3 } from '../sim/vec3';
import { mulberry32 } from '../sim/rng';
import { shimmerAlpha, SHIMMER_FAR_0 } from './shimmer';

/** Shimmers drawn at once (nearest first). */
const POOL = 10;
/** Points per shimmer — enough to read as a cloud, cheap enough to ignore. */
const POINTS = 220;
/** Re-query the manager this often (ms). Specs are memoized; this is cheap. */
const REFRESH_MS = 400;

/**
 * Far-off murmurations as morphing smudges on the horizon (see shimmer.ts).
 * Unsimulated: each is a fixed point cloud whose shape churns in the vertex
 * shader (a slow travelling wave + a breathing squash), drawn WITHOUT fog and
 * faded by distance instead. Homes are re-read from the manager in render
 * space on every refresh, so the floating-origin rebase needs no extra hook.
 */
export class DistantFlocks {
  private readonly items: { points: THREE.Points; mat: THREE.ShaderMaterial; seed: number }[] = [];
  private readonly uTime = { value: 0 };
  private readonly color = new THREE.Color();
  private lastRefresh = -Infinity;
  private targets: { seed: number; key: string; home: Vec3; hx: number; hy: number; hz: number }[] = [];
  private readonly at = { x: 0, y: 0, z: 0 };

  constructor(scene: THREE.Scene) {
    for (let k = 0; k < POOL; k++) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(POINTS * 3), 3));
      geom.setAttribute('aPhase', new THREE.Float32BufferAttribute(new Float32Array(POINTS), 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTime: this.uTime,
          uAlpha: { value: 0 },
          uColor: { value: new THREE.Color(0x222033) },
          uHalf: { value: new THREE.Vector3(200, 110, 200) },
          uSeed: { value: 0 },
          uPx: { value: 1 },
        },
        vertexShader: /* glsl */ `
          attribute float aPhase;
          uniform float uTime; uniform vec3 uHalf; uniform float uSeed; uniform float uPx;
          void main() {
            vec3 p = position; // unit-ball offset
            float t = uTime * 0.35 + uSeed;
            // Breathing squash: the cloud stretches along one axis, then another.
            vec3 squash = vec3(1.0 + 0.35 * sin(t * 0.7), 1.0 + 0.25 * sin(t * 0.9 + 2.0), 1.0 + 0.35 * cos(t * 0.6));
            // Travelling wave through the cloud — the murmuration's ripple.
            float wave = sin(dot(p, vec3(3.1, 1.7, 2.3)) - t * 2.2 + aPhase);
            p.y += 0.22 * wave;
            p.x += 0.12 * sin(p.z * 2.5 + t * 1.3);
            vec4 mv = modelViewMatrix * vec4(p * squash * uHalf * 0.6, 1.0);
            gl_Position = projectionMatrix * mv;
            // ~2px dots at any distance (a far flock is a texture, not birds).
            gl_PointSize = uPx * (1.6 + 0.8 * (0.5 + 0.5 * wave));
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uAlpha;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.15, length(c));
            gl_FragColor = vec4(uColor, a * uAlpha);
            #include <colorspace_fragment>
          }
        `,
      });
      const points = new THREE.Points(geom, mat);
      points.frustumCulled = false;
      points.visible = false;
      scene.add(points);
      this.items.push({ points, mat, seed: NaN });
    }
  }

  /** Fill a pool slot's cloud for a given flock seed (deterministic shape). */
  private fill(k: number, seed: number): void {
    const it = this.items[k];
    if (it.seed === seed) return;
    it.seed = seed;
    const rand = mulberry32(seed);
    const pos = it.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ph = it.points.geometry.getAttribute('aPhase') as THREE.BufferAttribute;
    for (let i = 0; i < POINTS; i++) {
      // Uniform in the unit ball, biased toward the core (denser middle).
      const u = rand() * 2 - 1, th = rand() * Math.PI * 2, r = Math.pow(rand(), 0.6);
      const s = Math.sqrt(1 - u * u);
      pos.setXYZ(i, Math.cos(th) * s * r, u * r, Math.sin(th) * s * r);
      ph.setX(i, rand() * Math.PI * 2);
    }
    pos.needsUpdate = true;
    ph.needsUpdate = true;
    it.mat.uniforms.uSeed.value = (seed % 1000) * 0.01;
  }

  /**
   * @param center follow point (render space) — which flocks to consider
   * @param eye    camera position — what fades is what the VIEWER sees, and in
   *               God mode the camera can be far from the orbit target
   * @param time   seconds, drives the churn
   * @param tint   the mood's flock tint, so shimmers match the real birds
   * @param pixelRatio renderer pixel ratio, so dots stay ~2 CSS px
   */
  update(manager: FlockManager, center: Vec3, eye: Vec3, time: number, nowMs: number, tint: number, pixelRatio: number): void {
    this.uTime.value = time;
    if (nowMs - this.lastRefresh >= REFRESH_MS) {
      this.lastRefresh = nowMs;
      this.targets = manager.flocksWithin(center, SHIMMER_FAR_0 + 1000).slice(0, POOL).map((f) => ({
        seed: f.spec.seed, key: `${f.spec.rx},${f.spec.rz}`, home: f.home,
        hx: f.spec.halfX, hy: f.spec.halfY, hz: f.spec.halfZ,
      }));
    }
    this.color.setHex(tint);
    for (let k = 0; k < POOL; k++) {
      const it = this.items[k];
      const t = this.targets[k];
      if (!t) { it.points.visible = false; continue; }
      // A simulated flock has wandered from its home: put the shimmer on the
      // birds themselves, or a visible flock would be seen twice. Unsimulated
      // flocks sit at home (homes only move on a rebase, which refreshes).
      const live = manager.active.get(t.key);
      const p = live ? centroid(live, this.at) : t.home;
      // Recomputed every frame from the eye, so fades are smooth as you fly.
      const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
      const a = shimmerAlpha(d);
      it.points.visible = a > 0.002;
      if (!it.points.visible) continue;
      this.fill(k, t.seed);
      it.points.position.set(p.x, p.y, p.z);
      it.mat.uniforms.uAlpha.value = a;
      it.mat.uniforms.uHalf.value.set(t.hx, t.hy, t.hz);
      it.mat.uniforms.uColor.value.copy(this.color);
      it.mat.uniforms.uPx.value = pixelRatio;
    }
  }

  /** Force a re-query (call after a floating-origin rebase). */
  invalidate(): void { this.lastRefresh = -Infinity; }
}

function centroid(f: Flock, out: Vec3): Vec3 {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < f.count; i++) { x += f.posX[i]; y += f.posY[i]; z += f.posZ[i]; }
  out.x = x / f.count; out.y = y / f.count; out.z = z / f.count;
  return out;
}
