import * as THREE from 'three';
import type { Influence } from '../sim/influence';

// How far above/below the follow point the drag plane may be scrolled.
const HEIGHT_RANGE = 130;

// Maps the cursor onto a horizontal plane (y = height) near the follow point.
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
    // The world is infinite now, so the drag plane's height is clamped
    // relative to the current follow point's altitude, not an absolute box.
    private getCenterY: () => number,
    // In fly mode the player bird governs the influence; this guard makes the
    // God-mode drag controls inert so they can't fight/corrupt the shared object.
    private enabled: () => boolean = () => true,
  ) {
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerdown', () => { if (this.enabled()) this.influence.active = true; });
    window.addEventListener('pointerup', () => { if (this.enabled()) this.influence.active = false; });
    dom.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onMove = (e: PointerEvent) => {
    if (!this.enabled()) return;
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
    if (!this.enabled()) return;
    if (!e.shiftKey) return; // plain wheel = zoom (OrbitControls); Shift+wheel = predator height
    e.preventDefault();
    const cy = this.getCenterY();
    this.height = THREE.MathUtils.clamp(this.height - Math.sign(e.deltaY) * 8, cy - HEIGHT_RANGE, cy + HEIGHT_RANGE);
  };
}
