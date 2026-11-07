import * as THREE from 'three';
import type { FlockManager } from '../sim/flockManager';
import { birdTraits, flapEffort, type BirdTraits } from './birdTraits';

const FORWARD = new THREE.Vector3(0, 0, 1);
// 3 active flocks × max 600 birds — the manager caps make this exact.
const CAPACITY = 1800;
/** Wing-tip lift at full flap, in body units (wingspan is ±WING_SPAN). */
const FLAP_AMPLITUDE = 1.5;
const WING_SPAN = 2.8;

/**
 * A low-poly starling: a slim fuselage with two swept wings, nose toward +Z.
 * Flat in the wing plane (double-sided) with a small dorsal ridge so it never
 * vanishes edge-on.
 */
function birdGeometry(): THREE.BufferGeometry {
  const S = WING_SPAN;
  // prettier-ignore
  const v = [
    // left wing (root leading edge, tip, root trailing edge)
     0, 0,  0.9,   -S, 0, -0.7,   0, 0, -0.6,
    // right wing
     0, 0,  0.9,    0, 0, -0.6,    S, 0, -0.7,
    // body: nose → ridge → tail, both sides of the ridge
     0, 0,  1.9,    0, 0.35, 0,    0, 0, -1.7,
     0, 0,  1.9,    0, 0, -1.7,    0, 0.35, 0,
    // tail fan
     0, 0, -1.2,   -0.6, 0, -2.2,  0.6, 0, -2.2,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * One pooled InstancedMesh for ALL active flocks. Each frame the matrices of
 * every active flock's birds are written sequentially and `mesh.count` is set
 * to what was written, so activation/deactivation needs no reallocation.
 *
 * Wingbeats run in the vertex shader: each instance carries its phase, rate and
 * a per-frame effort (climb flaps hard, dive glides). Traits are keyed by
 * (flock seed, bird index), so they survive render-slot reshuffles.
 */
export class FlocksRenderer {
  private readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly traits: BirdTraits = { phase: 0, hz: 0, scale: 1 };
  /** Per instance: phase, hz, effort. */
  private readonly flap = new Float32Array(CAPACITY * 3);
  private readonly flapAttr: THREE.InstancedBufferAttribute;
  private readonly uTime = { value: 0 };

  constructor(scene: THREE.Scene) {
    const geom = birdGeometry();
    this.flapAttr = new THREE.InstancedBufferAttribute(this.flap, 3);
    this.flapAttr.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('aFlap', this.flapAttr);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x9fd3ff, flatShading: true, side: THREE.DoubleSide, roughness: 0.9,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 aFlap; // phase, hz, effort
          uniform float uTime;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          // Wing lift grows with distance from the body axis; the body itself
          // (|x| ≈ 0) stays put. A slight downstroke bias reads more bird-like.
          float wing = clamp(abs(position.x) / ${WING_SPAN.toFixed(2)}, 0.0, 1.0);
          float beat = sin(aFlap.x + uTime * aFlap.y * 6.2831853);
          transformed.y += (beat + 0.25) * wing * wing * ${FLAP_AMPLITUDE.toFixed(2)} * aFlap.z;`);
    };

    this.mesh = new THREE.InstancedMesh(geom, mat, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; // instances span multiple regions
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** `alpha` ∈ [0,1]: how far the display frame sits between the previous and
   *  current fixed sim step (the accumulator remainder / DT). `time` drives the
   *  wingbeats (seconds). */
  update(manager: FlockManager, alpha = 1, time = 0): void {
    const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
    this.uTime.value = time;
    const t = this.traits;
    let w = 0;
    for (const flock of manager.active.values()) {
      const maxSpeed = flock.cfg.maxSpeed;
      for (let i = 0; i < flock.count && w < CAPACITY; i++) {
        this.dummy.position.set(
          flock.prevPosX[i] + (flock.posX[i] - flock.prevPosX[i]) * a,
          flock.prevPosY[i] + (flock.posY[i] - flock.prevPosY[i]) * a,
          flock.prevPosZ[i] + (flock.posZ[i] - flock.prevPosZ[i]) * a,
        );
        this.dir.set(flock.velX[i], flock.velY[i], flock.velZ[i]);
        if (this.dir.lengthSq() > 1e-6) {
          this.dir.normalize();
          this.quat.setFromUnitVectors(FORWARD, this.dir);
          this.dummy.quaternion.copy(this.quat);
        }
        birdTraits(flock.seed, i, t);
        this.dummy.scale.setScalar(t.scale);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(w, this.dummy.matrix);
        this.flap[w * 3] = t.phase;
        this.flap[w * 3 + 1] = t.hz;
        this.flap[w * 3 + 2] = flapEffort(flock.velY[i], maxSpeed);
        w++;
      }
    }
    this.mesh.count = w;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.flapAttr.needsUpdate = true;
  }

  /** Shift the birds' base colour toward `hex` so they read against bright skies. */
  setTint(hex: number): void {
    (this.mesh.material as THREE.MeshStandardMaterial).color.setHex(hex);
  }
}
