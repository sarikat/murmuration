import * as THREE from 'three';
import type { Influence } from '../sim/influence';

// Maps the cursor onto a horizontal plane (y = height) inside the volume.
// Scroll wheel (with Shift) raises/lowers the plane. Left-drag activates flee.
export class PredatorController {
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private height = 0;

  constructor(
    private dom: HTMLElement,
    private camera: THREE.Camera,
    private influence: Influence,
    private halfY: number,
  ) {
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerdown', () => { this.influence.active = true; });
    window.addEventListener('pointerup', () => { this.influence.active = false; });
    dom.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onMove = (e: PointerEvent) => {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.ray.setFromCamera(this.ndc, this.camera as THREE.PerspectiveCamera);
    this.plane.constant = -this.height; // plane y = height
    if (this.ray.ray.intersectPlane(this.plane, this.hit)) {
      this.influence.pos.x = this.hit.x;
      this.influence.pos.y = this.height;
      this.influence.pos.z = this.hit.z;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (!e.shiftKey) return; // plain wheel = zoom (OrbitControls); Shift+wheel = predator height
    e.preventDefault();
    this.height = THREE.MathUtils.clamp(this.height - Math.sign(e.deltaY) * 8, -this.halfY, this.halfY);
  };
}
