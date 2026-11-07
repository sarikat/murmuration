import * as THREE from 'three';
import type { BirdPose } from '../render/birdPose';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

export class FlightCamera {
  private readonly desired = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly qYaw = new THREE.Quaternion();
  private readonly qPitch = new THREE.Quaternion();
  private snap = false;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private back = 42,
    private above = 15,
    private rollFactor = 0.22, // camera rolls this fraction of the bird's bank (subtle)
  ) {}

  /** Jump straight to the chase position on the next update instead of easing
   *  in (used when starting in fly mode, e.g. headless capture via ?fly=1). */
  snapNext(): void { this.snap = true; }

  /** lookYaw/lookPitch (radians) are the free-look orbit offset; 0 = straight chase. */
  update(bird: BirdPose, dt: number, lookYaw = 0, lookPitch = 0): void {
    this.fwd.set(bird.vel.x, bird.vel.y, bird.vel.z);
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, 1); else this.fwd.normalize();

    // Base offset: behind + above the bird.
    this.offset.copy(this.fwd).multiplyScalar(-this.back);
    this.offset.y += this.above;

    // Free-look: orbit the offset around the bird (yaw about world up, pitch about right).
    if (lookYaw !== 0 || lookPitch !== 0) {
      this.right.crossVectors(this.fwd, WORLD_UP).normalize();
      this.qYaw.setFromAxisAngle(WORLD_UP, lookYaw);
      this.qPitch.setFromAxisAngle(this.right, lookPitch);
      this.offset.applyQuaternion(this.qYaw).applyQuaternion(this.qPitch);
    }

    this.desired.set(bird.pos.x + this.offset.x, bird.pos.y + this.offset.y, bird.pos.z + this.offset.z);
    const k = this.snap ? 1 : 1 - Math.pow(0.0008, dt); // frame-rate-independent smoothing
    this.snap = false;
    this.camera.position.lerp(this.desired, k);

    // Subtle roll: tilt the camera up-vector with the bird's bank.
    this.up.set(0, 1, 0).applyAxisAngle(this.fwd, bird.roll * this.rollFactor);
    this.camera.up.copy(this.up);

    // Look at the bird — slightly ahead when chasing, at the bird itself when free-looking.
    const ahead = lookYaw === 0 && lookPitch === 0 ? 20 : 0;
    this.look.set(bird.pos.x + this.fwd.x * ahead, bird.pos.y + this.fwd.y * ahead, bird.pos.z + this.fwd.z * ahead);
    this.camera.lookAt(this.look);
  }
}
