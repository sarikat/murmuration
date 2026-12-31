import type { ControlInput } from '../sim/playerBird';
import { clampSymmetric, decay } from '../render/flightFeel';

export class FlightController {
  private yawInput = 0;
  private pitchInput = 0;
  private throttleInput = 0;
  private flapQueued = false;
  private _role: 'predator' | 'peer' = 'predator';
  private keys = new Set<string>();
  private looking = false;
  private lookYaw = 0;
  private lookPitch = 0;
  private static readonly LOOK_LIMIT = Math.PI * 0.6; // how far you can pan
  private static readonly LOOK_SENS = 0.008;          // radians per mouse unit
  // Touch (ADR 0023): a held thumbstick steers at a held rate (no decay);
  // `null` when no thumb is down. Boost is the on-screen "faster" button.
  private stick: { yaw: number; pitch: number } | null = null;
  private boost = false;

  /** `canLock`: only take the pointer when this returns true (i.e. in fly
   *  mode) — otherwise a God-mode click-to-orbit would lock the visitor's mouse. */
  constructor(
    private readonly dom: HTMLElement,
    private readonly sensitivity = 0.22,
    canLock: () => boolean = () => true,
  ) {
    dom.addEventListener('click', () => {
      if (canLock() && document.pointerLockElement !== dom) dom.requestPointerLock();
    });
    document.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  get isLocked(): boolean { return document.pointerLockElement === this.dom; }
  get role(): 'predator' | 'peer' { return this._role; }
  get look(): { yaw: number; pitch: number } { return { yaw: this.lookYaw, pitch: this.lookPitch }; }

  private onMouseMove = (e: MouseEvent) => {
    if (!this.isLocked) return;
    if (this.looking) {
      // Free-look: accumulate a clamped orbit offset; do NOT steer.
      this.lookYaw = clampSymmetric(this.lookYaw - e.movementX * FlightController.LOOK_SENS, FlightController.LOOK_LIMIT);
      this.lookPitch = clampSymmetric(this.lookPitch - e.movementY * FlightController.LOOK_SENS, FlightController.LOOK_LIMIT);
      return;
    }
    // Mouse movement is a steering *rate*; clamp so fast flicks don't spin.
    this.yawInput = Math.max(-1, Math.min(1, e.movementX * this.sensitivity));
    this.pitchInput = Math.max(-1, Math.min(1, -e.movementY * this.sensitivity));
  };

  /** Touch steering: held rates in [-1,1], or null when the thumb lifts. */
  setStick(v: { yaw: number; pitch: number } | null): void { this.stick = v; }
  setBoost(on: boolean): void { this.boost = on; }
  queueFlap(): void { this.flapQueued = true; }
  toggleRole(): void { this._role = this._role === 'predator' ? 'peer' : 'predator'; }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return; // ignore OS key-repeat so held keys don't re-fire toggles/flaps
    this.keys.add(e.code);
    if (e.code === 'Space') this.flapQueued = true;
    if (e.code === 'KeyP') this.toggleRole();
    if (e.code === 'KeyC') this.looking = true;
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyC') this.looking = false;
  };

  /** Called once per fixed step. Returns the current control and decays transient inputs. */
  sample(): ControlInput {
    const up = this.keys.has('KeyW') || this.keys.has('ShiftLeft') || this.boost;
    const down = this.keys.has('KeyS');
    this.throttleInput = (up ? 1 : 0) + (down ? -1 : 0);
    // While free-looking, don't steer.
    if (this.looking) { this.yawInput = 0; this.pitchInput = 0; }
    else if (this.stick) { this.yawInput = this.stick.yaw; this.pitchInput = this.stick.pitch; }
    const c: ControlInput = {
      yaw: this.yawInput, pitch: this.pitchInput, throttle: this.throttleInput, flap: this.flapQueued,
    };
    // Mouse deltas are per-event; decay toward 0 so steering stops when the mouse stops.
    this.yawInput *= 0.5; this.pitchInput *= 0.5;
    this.flapQueued = false;
    // Ease the free-look offset back to centre when the key is released.
    if (!this.looking) {
      this.lookYaw = decay(this.lookYaw, 0.9);
      this.lookPitch = decay(this.lookPitch, 0.9);
    }
    return c;
  }
}
