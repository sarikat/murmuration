import type { ControlInput } from '../sim/playerBird';

export class FlightController {
  private yawInput = 0;
  private pitchInput = 0;
  private throttleInput = 0;
  private flapQueued = false;
  private _role: 'predator' | 'peer' = 'predator';
  private keys = new Set<string>();

  constructor(private readonly dom: HTMLElement, private readonly sensitivity = 0.22) {
    dom.addEventListener('click', () => { if (document.pointerLockElement !== dom) dom.requestPointerLock(); });
    document.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  get isLocked(): boolean { return document.pointerLockElement === this.dom; }
  get role(): 'predator' | 'peer' { return this._role; }

  private onMouseMove = (e: MouseEvent) => {
    if (!this.isLocked) return;
    // Mouse movement is a steering *rate*; clamp so fast flicks don't spin.
    this.yawInput = Math.max(-1, Math.min(1, e.movementX * this.sensitivity));
    this.pitchInput = Math.max(-1, Math.min(1, -e.movementY * this.sensitivity));
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return; // ignore OS key-repeat so held keys don't re-fire toggles/flaps
    this.keys.add(e.code);
    if (e.code === 'Space') this.flapQueued = true;
    if (e.code === 'KeyP') this._role = this._role === 'predator' ? 'peer' : 'predator';
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  /** Called once per fixed step. Returns the current control and decays transient inputs. */
  sample(): ControlInput {
    const up = this.keys.has('KeyW') || this.keys.has('ShiftLeft');
    const down = this.keys.has('KeyS');
    this.throttleInput = (up ? 1 : 0) + (down ? -1 : 0);
    const c: ControlInput = {
      yaw: this.yawInput, pitch: this.pitchInput, throttle: this.throttleInput, flap: this.flapQueued,
    };
    // Mouse deltas are per-event; decay toward 0 so steering stops when the mouse stops.
    this.yawInput *= 0.5; this.pitchInput *= 0.5;
    this.flapQueued = false;
    return c;
  }
}
