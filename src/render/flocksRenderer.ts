import * as THREE from 'three';
import type { FlockManager } from '../sim/flockManager';

const FORWARD = new THREE.Vector3(0, 0, 1);
// 3 active flocks × max 600 birds — the manager caps make this exact.
const CAPACITY = 1800;

/**
 * One pooled InstancedMesh for ALL active flocks. Each frame the matrices of
 * every active flock's birds are written sequentially and `mesh.count` is set
 * to what was written, so activation/deactivation needs no reallocation.
 */
export class FlocksRenderer {
  private readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    const geom = new THREE.ConeGeometry(1.1, 4, 5);
    geom.rotateX(Math.PI / 2); // cone points +Y by default; orient nose to +Z
    const mat = new THREE.MeshStandardMaterial({ color: 0x9fd3ff, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geom, mat, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; // instances span multiple regions
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** `alpha` ∈ [0,1]: how far the display frame sits between the previous and
   *  current fixed sim step (the accumulator remainder / DT). */
  update(manager: FlockManager, alpha = 1): void {
    const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
    let w = 0;
    for (const flock of manager.active.values()) {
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
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(w++, this.dummy.matrix);
      }
    }
    this.mesh.count = w;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Shift the birds' base colour toward `hex` so they read against bright skies. */
  setTint(hex: number): void {
    (this.mesh.material as THREE.MeshStandardMaterial).color.setHex(hex);
  }
}
