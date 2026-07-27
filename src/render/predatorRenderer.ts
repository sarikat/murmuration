import * as THREE from 'three';
import type { Predator } from '../sim/predator';

export class PredatorRenderer {
  private readonly mesh: THREE.Mesh;
  constructor(scene: THREE.Scene, radius: number) {
    const geom = new THREE.SphereGeometry(radius, 24, 16);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff5a4d, transparent: true, opacity: 0.35 });
    this.mesh = new THREE.Mesh(geom, mat);
    scene.add(this.mesh);
  }
  update(pred: Predator): void {
    this.mesh.visible = pred.active;
    this.mesh.position.set(pred.pos.x, pred.pos.y, pred.pos.z);
  }
}
