import * as THREE from 'three';
import type { Influence } from '../sim/influence';

export class PredatorRenderer {
  private readonly mesh: THREE.Mesh;
  constructor(scene: THREE.Scene, radius: number) {
    const geom = new THREE.SphereGeometry(radius, 24, 16);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff5a4d, transparent: true, opacity: 0.35 });
    this.mesh = new THREE.Mesh(geom, mat);
    scene.add(this.mesh);
  }
  setVisible(v: boolean): void { this.mesh.visible = v; }

  update(inf: Influence): void {
    this.mesh.visible = inf.active;
    this.mesh.position.set(inf.pos.x, inf.pos.y, inf.pos.z);
  }
}
