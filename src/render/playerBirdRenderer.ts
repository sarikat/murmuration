import * as THREE from 'three';
import type { PlayerBird } from '../sim/playerBird';

const FORWARD = new THREE.Vector3(0, 0, 1);

export class PlayerBirdRenderer {
  private readonly mesh: THREE.Mesh;
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly roll = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    const geom = new THREE.ConeGeometry(3, 11, 6);
    geom.rotateX(Math.PI / 2); // nose → +Z (matches flockRenderer convention)
    const mat = new THREE.MeshStandardMaterial({ color: 0xffcf5a, flatShading: true });
    this.mesh = new THREE.Mesh(geom, mat);
    scene.add(this.mesh);
  }

  setVisible(v: boolean): void { this.mesh.visible = v; }

  update(bird: PlayerBird): void {
    this.mesh.position.set(bird.pos.x, bird.pos.y, bird.pos.z);
    this.dir.set(bird.vel.x, bird.vel.y, bird.vel.z);
    if (this.dir.lengthSq() > 1e-6) {
      this.dir.normalize();
      this.quat.setFromUnitVectors(FORWARD, this.dir);
      this.roll.setFromAxisAngle(FORWARD, bird.roll); // bank around travel axis
      this.mesh.quaternion.copy(this.quat).multiply(this.roll);
    }
  }
}
