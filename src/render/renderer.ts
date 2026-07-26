import * as THREE from 'three';
import { Flock } from '../sim/boids';

/**
 * Thin rendering layer over the pure sim. It reads flock state and draws it —
 * it holds no simulation logic, so the core stays testable and engine-agnostic.
 * Boids are drawn as GPU points (cheap; good enough for Phase 0).
 */
export class FlockRenderer {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly points: THREE.Points;
  private positions: Float32Array;

  constructor(canvas: HTMLCanvasElement, flock: Flock) {
    const { width, height } = flock.cfg;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0e1a);

    // World coords map 1:1 to pixels, y-up.
    this.camera = new THREE.OrthographicCamera(0, width, height, 0, -1, 1);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.positions = new Float32Array(flock.count * 3);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x9fd3ff,
      size: 3.2,
      sizeAttenuation: false,
    });
    this.points = new THREE.Points(geom, mat);
    this.scene.add(this.points);
  }

  setBounds(width: number, height: number): void {
    this.camera.right = width;
    this.camera.top = height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  render(flock: Flock): void {
    const p = this.positions;
    for (let i = 0; i < flock.count; i++) {
      p[i * 3] = flock.posX[i];
      p[i * 3 + 1] = flock.posY[i];
      p[i * 3 + 2] = 0;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
}
