import * as THREE from 'three';
import type { PlayerBird } from '../sim/playerBird';

export class FlightCamera {
  private readonly desired = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  constructor(private readonly camera: THREE.PerspectiveCamera, private back = 42, private up = 14) {}

  update(bird: PlayerBird, dt: number): void {
    this.fwd.set(bird.vel.x, bird.vel.y, bird.vel.z);
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, 1); else this.fwd.normalize();
    this.desired.set(
      bird.pos.x - this.fwd.x * this.back,
      bird.pos.y - this.fwd.y * this.back + this.up,
      bird.pos.z - this.fwd.z * this.back,
    );
    const k = 1 - Math.pow(0.0008, dt); // frame-rate-independent smoothing
    this.camera.position.lerp(this.desired, k);
    this.look.set(bird.pos.x + this.fwd.x * 20, bird.pos.y + this.fwd.y * 20, bird.pos.z + this.fwd.z * 20);
    this.camera.lookAt(this.look);
  }
}
