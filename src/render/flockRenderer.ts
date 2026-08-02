import * as THREE from 'three';
import type { Flock } from '../sim/flock';

const FORWARD = new THREE.Vector3(0, 0, 1);

export class FlockRenderer {
  private readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();

  constructor(scene: THREE.Scene, count: number) {
    const geom = new THREE.ConeGeometry(1.1, 4, 5);
    geom.rotateX(Math.PI / 2); // cone points +Y by default; orient nose to +Z (verify visually, flip sign if reversed)
    const mat = new THREE.MeshStandardMaterial({ color: 0x9fd3ff, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geom, mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  update(flock: Flock): void {
    for (let i = 0; i < flock.count; i++) {
      this.dummy.position.set(flock.posX[i], flock.posY[i], flock.posZ[i]);
      this.dir.set(flock.velX[i], flock.velY[i], flock.velZ[i]);
      if (this.dir.lengthSq() > 1e-6) {
        this.dir.normalize();
        this.quat.setFromUnitVectors(FORWARD, this.dir);
        this.dummy.quaternion.copy(this.quat);
      }
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Shift the flock's base colour toward `hex` so birds read against bright skies. */
  setTint(hex: number): void {
    (this.mesh.material as THREE.MeshStandardMaterial).color.setHex(hex);
  }
}
