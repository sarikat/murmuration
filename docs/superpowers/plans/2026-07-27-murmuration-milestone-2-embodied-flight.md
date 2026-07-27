# Milestone 2 (Embodied Flight) Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fly a bird with the murmuration — mouse-flight controls, third-person chase camera, and a toggle between predator (flock flees) and peer (flock accepts/follows you), with a God↔Fly mode switch. God mode stays exactly as Milestone 1.

**Architecture:** Flight physics and flock reaction live in the pure, deterministic `src/sim/`. A new `PlayerBird` (pure) advances from a normalized `ControlInput`; the M1 `Predator` is generalized into an `Influence { role: 'predator' | 'peer' }` that `flock.step` consumes. The app layer adds a chase camera, a pointer-lock flight controller, a player-bird renderer, and mode wiring.

**Tech Stack:** TypeScript, Three.js, Vite, Vitest.

---

## Context for the implementer

- Repo: `/Users/sarika/Code/personal/murmuration`. Run all commands from there.
- Branch off `main` into `milestone-2-flight` before starting.
- Tests: `npm test` / `npx vitest run <path>`. Typecheck: `npm run typecheck`. Dev: `npm run dev` (http://localhost:5173).
- Doctrine (ADR 0001): no Three.js/DOM in `src/sim/`.
- Spec: `docs/superpowers/specs/2026-07-27-murmuration-milestone-2-embodied-flight-design.md`. ADRs 0007, 0008.
- Every commit message ends with: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Do not push (controller handles merge).
- **Regression rule:** the 12 existing M1 tests must stay green, and God mode must behave exactly as before.

## File structure

Create:
- `src/sim/playerBird.ts` — pure flight dynamics + `ControlInput`/`PlayerConfig`.
- `src/sim/playerBird.test.ts` — trajectory + determinism tests.
- `src/sim/influence.ts` — generalized `Influence` (replaces `predator.ts`).
- `src/sim/influence.test.ts` — peer + predator influence behavior.
- `src/camera/flightCamera.ts` — third-person chase camera.
- `src/input/flightController.ts` — pointer-lock flight input → `ControlInput`.
- `src/render/playerBirdRenderer.ts` — the player bird mesh.

Modify:
- `src/sim/flock.ts` — `step(dt, influence?)` handles predator + peer.
- `src/sim/flock.test.ts`, `src/sim/metrics.test.ts` — `makePredator`→`makeInfluence`.
- `src/camera/modeManager.ts` — real `God | Fly` switch.
- `src/input/predatorController.ts` — emits an `Influence` (role predator).
- `src/render/predatorRenderer.ts` — takes an `Influence`.
- `src/ui/cockpit.ts` — HUD shows mode/role/speed; `fearRadius` slider → `influence.radius`.
- `src/main.ts` — wire God/Fly, both cameras, flight loop.
- `docs/ARCHITECTURE.md`, `docs/HANDOFF.md` — mark M2 implemented at the end.

Delete: `src/sim/predator.ts` (folded into `influence.ts`).

---

## Chunk 1: Pure sim — player flight + influence generalization

### Task 1: PlayerBird (pure flight dynamics)

**Files:** Create `src/sim/playerBird.ts`, `src/sim/playerBird.test.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect } from 'vitest';
import { PlayerBird, defaultPlayerConfig, zeroControl, type ControlInput } from './playerBird';

const run = (b: PlayerBird, steps: number, c: ControlInput) => {
  for (let s = 0; s < steps; s++) b.step(1 / 60, c);
};

describe('PlayerBird trajectory', () => {
  it('flies straight forward (+Z) with zero input', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 120, zeroControl());
    expect(b.pos.z).toBeGreaterThan(50);
    expect(Math.abs(b.pos.x)).toBeLessThan(1e-3);
    expect(Math.abs(b.pos.y)).toBeLessThan(1e-3);
  });

  it('curves when yaw is held (heading rotates away from straight)', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 120, { ...zeroControl(), yaw: 1 });
    expect(Math.abs(b.yaw)).toBeGreaterThan(0.5);
    expect(Math.abs(b.pos.x)).toBeGreaterThan(1); // deviated from the straight +Z line
  });

  it('gains altitude with positive pitch (nose up)', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 120, { ...zeroControl(), pitch: 1 });
    expect(b.pos.y).toBeGreaterThan(1);
  });

  it('clamps speed to [minSpeed, maxSpeed]', () => {
    const fast = new PlayerBird(defaultPlayerConfig);
    run(fast, 600, { ...zeroControl(), throttle: 1 });
    expect(fast.speed).toBeCloseTo(defaultPlayerConfig.maxSpeed, 5);
    const slow = new PlayerBird(defaultPlayerConfig);
    run(slow, 600, { ...zeroControl(), throttle: -1 });
    expect(slow.speed).toBeCloseTo(defaultPlayerConfig.minSpeed, 5);
  });

  it('flap adds a speed impulse', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    const before = b.speed;
    b.step(1 / 60, { ...zeroControl(), flap: true });
    expect(b.speed).toBeGreaterThan(before);
  });

  it('is deterministic for the same control stream', () => {
    const a = new PlayerBird(defaultPlayerConfig);
    const b = new PlayerBird(defaultPlayerConfig);
    for (let s = 0; s < 200; s++) {
      const c = { yaw: Math.sin(s / 7), pitch: Math.cos(s / 11) * 0.5, throttle: 0.3, flap: s % 20 === 0 };
      a.step(1 / 60, c); b.step(1 / 60, c);
    }
    expect([a.pos.x, a.pos.y, a.pos.z]).toEqual([b.pos.x, b.pos.y, b.pos.z]);
  });

  it('stays within the volume bounds', () => {
    const b = new PlayerBird(defaultPlayerConfig);
    run(b, 2000, { ...zeroControl(), throttle: 1 }); // fly hard forever
    const c = defaultPlayerConfig;
    expect(Math.abs(b.pos.x)).toBeLessThanOrEqual(c.halfX + 1e-6);
    expect(Math.abs(b.pos.y)).toBeLessThanOrEqual(c.halfY + 1e-6);
    expect(Math.abs(b.pos.z)).toBeLessThanOrEqual(c.halfZ + 1e-6);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/sim/playerBird.test.ts` — Expected: FAIL (module missing).

- [ ] **Step 3: Implement**

```ts
import type { Vec3 } from './vec3';

/** Normalized flight input produced by the input layer each frame. */
export interface ControlInput {
  yaw: number;      // [-1,1] steer right(+)/left(-)  (rate)
  pitch: number;    // [-1,1] nose up(+)/down(-)       (rate)
  throttle: number; // [-1,1] speed up(+)/slow down(-)
  flap: boolean;    // one-shot speed impulse
}

export const zeroControl = (): ControlInput => ({ yaw: 0, pitch: 0, throttle: 0, flap: false });

export interface PlayerConfig {
  yawRate: number;   // rad/s at full yaw input
  pitchRate: number; // rad/s at full pitch input
  accel: number;     // speed units/s^2 at full throttle
  minSpeed: number;
  maxSpeed: number;
  cruiseSpeed: number;
  flapImpulse: number;
  maxBank: number;   // radians of visual roll at full yaw
  bankLerp: number;  // per-second bank smoothing factor
  // containment volume (matches the flock's box)
  halfX: number; halfY: number; halfZ: number;
}

export const defaultPlayerConfig: PlayerConfig = {
  yawRate: 1.6, pitchRate: 1.2, accel: 120,
  minSpeed: 60, maxSpeed: 260, cruiseSpeed: 150,
  flapImpulse: 90, maxBank: 0.6, bankLerp: 6,
  halfX: 220, halfY: 130, halfZ: 220,
};

const MAX_PITCH = (80 * Math.PI) / 180;

/**
 * A controllable bird with deterministic flight dynamics. The bird always moves
 * forward at `speed`; yaw/pitch rotate the heading, throttle changes speed, and
 * `roll` is a visual auto-bank (does not affect the path). Pure: a scripted
 * ControlInput stream yields a reproducible trajectory. (ADR 0008)
 */
export class PlayerBird {
  readonly cfg: PlayerConfig;
  pos: Vec3;
  vel: Vec3;
  yaw = 0;
  pitch = 0;
  roll = 0;
  speed: number;

  constructor(cfg: PlayerConfig, start: Partial<Vec3> = {}) {
    this.cfg = cfg;
    this.pos = { x: start.x ?? 0, y: start.y ?? 0, z: start.z ?? 0 };
    this.speed = cfg.cruiseSpeed;
    this.vel = { x: 0, y: 0, z: 0 };
    this.updateVel();
  }

  private updateVel(): void {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.vel.x = Math.sin(this.yaw) * cp * this.speed;
    this.vel.y = sp * this.speed;
    this.vel.z = Math.cos(this.yaw) * cp * this.speed;
  }

  step(dt: number, c: ControlInput): void {
    const cfg = this.cfg;
    this.yaw += c.yaw * cfg.yawRate * dt;
    this.pitch += c.pitch * cfg.pitchRate * dt;
    if (this.pitch > MAX_PITCH) this.pitch = MAX_PITCH;
    else if (this.pitch < -MAX_PITCH) this.pitch = -MAX_PITCH;

    this.speed += c.throttle * cfg.accel * dt;
    if (c.flap) this.speed += cfg.flapImpulse;
    if (this.speed > cfg.maxSpeed) this.speed = cfg.maxSpeed;
    else if (this.speed < cfg.minSpeed) this.speed = cfg.minSpeed;

    const targetRoll = -c.yaw * cfg.maxBank;
    this.roll += (targetRoll - this.roll) * Math.min(1, cfg.bankLerp * dt);

    this.updateVel();
    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.z += this.vel.z * dt;

    // Simple hard containment for M1 flight (a smoother turn-back is a later
    // feel improvement). Keeps the bird inside the shared volume.
    if (this.pos.x > cfg.halfX) this.pos.x = cfg.halfX; else if (this.pos.x < -cfg.halfX) this.pos.x = -cfg.halfX;
    if (this.pos.y > cfg.halfY) this.pos.y = cfg.halfY; else if (this.pos.y < -cfg.halfY) this.pos.y = -cfg.halfY;
    if (this.pos.z > cfg.halfZ) this.pos.z = cfg.halfZ; else if (this.pos.z < -cfg.halfZ) this.pos.z = -cfg.halfZ;
  }
}
```

- [ ] **Step 4: Run to verify it passes** — `npx vitest run src/sim/playerBird.test.ts` — Expected: PASS (7 tests). If the "gains altitude" or "curves" thresholds are borderline, increase step count; do not weaken the assertions' intent.
- [ ] **Step 5: Commit**

```bash
git add src/sim/playerBird.ts src/sim/playerBird.test.ts
git commit -m "feat(sim): pure PlayerBird flight dynamics

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 2: Generalize Predator → Influence (predator + peer), keep build green

**Files:** Create `src/sim/influence.ts`, `src/sim/influence.test.ts`; modify `src/sim/flock.ts`, `src/sim/flock.test.ts`, `src/sim/metrics.test.ts`; **mechanical rename** in `src/input/predatorController.ts`, `src/render/predatorRenderer.ts`, `src/ui/cockpit.ts`, `src/main.ts`; delete `src/sim/predator.ts`.

- [ ] **Step 1: Write influence.ts**

```ts
import type { Vec3 } from './vec3';

/**
 * A localized effect the flock reacts to. Generalizes the M1 predator:
 * - 'predator' → birds within `radius` flee.
 * - 'peer'     → birds within `radius` align toward `vel` and cohere toward `pos`.
 * Both the God-mode dragged sphere and the Fly-mode player bird produce one of these.
 */
export interface Influence {
  pos: Vec3;
  vel: Vec3;
  role: 'predator' | 'peer';
  radius: number;
  weight: number;
  active: boolean;
}

export const makeInfluence = (over: Partial<Influence> = {}): Influence => ({
  pos: { x: 0, y: 0, z: 0 },
  vel: { x: 0, y: 0, z: 0 },
  role: 'predator',
  radius: 60,
  weight: 3.0,
  active: false,
  ...over,
});
```

- [ ] **Step 2: Write the failing influence tests**

```ts
import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig } from './flock';
import { makeInfluence } from './influence';
import { polarization, meanNearestNeighborDistance } from './metrics';

const settle = (seed: number, steps = 600) => {
  const f = new Flock({ ...defaultConfig, count: 500, seed });
  for (let s = 0; s < steps; s++) f.step(1 / 60);
  return f;
};

describe('predator influence', () => {
  it('raises nearest-neighbor distance when active inside the flock', () => {
    const calm = meanNearestNeighborDistance(settle(5));
    const f = settle(5);
    const pred = makeInfluence({ active: true, role: 'predator', radius: 120, weight: 4, pos: { x: 0, y: 0, z: 0 } });
    for (let s = 0; s < 150; s++) f.step(1 / 60, pred);
    expect(meanNearestNeighborDistance(f)).toBeGreaterThan(calm);
  });
});

describe('peer influence', () => {
  it('pulls nearby birds toward the peer heading (you can lead)', () => {
    // A peer flying strongly along +X at the flock center should raise the flock's
    // mean velocity X-component over time.
    const f = settle(5);
    const meanVX = (fl: Flock) => { let s = 0; for (let i = 0; i < fl.count; i++) s += fl.velX[i]; return s / fl.count; };
    const before = meanVX(f);
    const peer = makeInfluence({
      active: true, role: 'peer', radius: 200, weight: 2.5,
      pos: { x: 0, y: 0, z: 0 }, vel: { x: 150, y: 0, z: 0 },
    });
    for (let s = 0; s < 300; s++) f.step(1 / 60, peer);
    expect(meanVX(f)).toBeGreaterThan(before + 5);
  });
});
```

- [ ] **Step 3: Run to verify it fails** — `npx vitest run src/sim/influence.test.ts` — Expected: FAIL (flock doesn't accept Influence / peer path missing).

- [ ] **Step 4: Modify `flock.ts`** — change the `step` signature and the predator block to consume an `Influence`. Replace the M1 predator flee block with this role-aware block (keep everything else identical):

```ts
// at top:
import type { Influence } from './influence';

// signature:
step(dt: number, influence?: Influence): void {
  // ... unchanged neighbor accumulation and base rules ...

  // influence (predator flees; peer leads) — replaces the M1 predator block
  if (influence && influence.active) {
    const dx = xi - influence.pos.x, dy = yi - influence.pos.y, dz = zi - influence.pos.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const r2 = influence.radius * influence.radius;
    if (d2 < r2 && d2 > 0) {
      if (influence.role === 'predator') {
        const s = steer(dx, dy, dz, vx, vy, vz, maxSpeed, maxForce); // away from influence
        ax += s.x * influence.weight; ay += s.y * influence.weight; az += s.z * influence.weight;
      } else { // 'peer' — align toward its velocity + cohere toward its position
        const sa = steer(influence.vel.x, influence.vel.y, influence.vel.z, vx, vy, vz, maxSpeed, maxForce);
        const sc = steer(-dx, -dy, -dz, vx, vy, vz, maxSpeed, maxForce); // toward influence.pos
        ax += (sa.x + sc.x) * influence.weight;
        ay += (sa.y + sc.y) * influence.weight;
        az += (sa.z + sc.z) * influence.weight;
      }
    }
  }
  // ... unchanged integration ...
}
```

- [ ] **Step 5: Update the sim tests** — in `src/sim/flock.test.ts` and `src/sim/metrics.test.ts`, replace `import { makePredator } from './predator'` with `import { makeInfluence } from './influence'`, and rewrite each `makePredator({ active, pos, fearRadius: R, fleeWeight: W })` as `makeInfluence({ active, role: 'predator', pos, radius: R, weight: W })`. (The old default `makePredator()` → `makeInfluence()`; defaults match: radius 60, weight 3.0.)

- [ ] **Step 6: Mechanical rename in the app layer** (keeps typecheck green; God-mode behavior unchanged):
  - `src/input/predatorController.ts`: import `Influence` from `../sim/influence`; change the constructor param `predator: Predator` → `influence: Influence`; replace `this.predator.*` with `this.influence.*` (set `influence.pos.*`; set `influence.active` on pointer down/up).
  - `src/render/predatorRenderer.ts`: `update(pred: Predator)` → `update(inf: Influence)`; use `inf.active`, `inf.pos`.
  - `src/ui/cockpit.ts`: change the param type `Predator` → `Influence`; the `fearRadius` slider now sets `influence.radius` (keep the slider id/label `fearRadius`).
  - `src/main.ts`: `makePredator` → `makeInfluence({ role: 'predator' })`; rename the `predator` variable to `influence`; pass it to `flock.step`, the controller, and the renderer.

- [ ] **Step 7: Delete the old file and verify everything**

```bash
git rm src/sim/predator.ts
npx vitest run src/sim/influence.test.ts   # 2 pass
npm test                                    # ALL pass (playerBird 7 + spatialHash 2 + flock 7 + metrics 3 + influence 2 = 21)
npm run typecheck                           # clean
```

- [ ] **Step 8: Playtest regression (God mode still works)** — start the dev server and capture:
```bash
npm run dev &   # ensure :5173
.claude/skills/playtest-capture/scripts/capture.sh 2500 /tmp/m2-god.png
```
Read `/tmp/m2-god.png`: the God-mode murmuration should look exactly like M1 (dragging still scatters — verified live). If broken, fix before committing.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat(sim): generalize Predator into Influence (predator + peer)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

> **Self-review checkpoint (Chunk 1):** pure sim for flight + influence is complete and tested (21 tests), and God mode is unregressed.

---

## Chunk 2: Fly-mode app layer (camera, input, render, wiring)

> Integration/visual tasks — verify with `npm run typecheck` + `playtest-capture`. Flight *feel* is a manual playtest gate. Keep Three.js/DOM out of `src/sim/`.

### Task 3: Flight chase camera

**Files:** Create `src/camera/flightCamera.ts`.

- [ ] **Step 1: Implement** (spring-follow behind+above; forward derived from the bird's velocity)

```ts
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
```

- [ ] **Step 2: Typecheck + commit**

```bash
npm run typecheck
git add src/camera/flightCamera.ts
git commit -m "feat(camera): third-person flight chase camera

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 4: Flight controller (pointer-lock input)

**Files:** Create `src/input/flightController.ts`.

- [ ] **Step 1: Implement** — pointer-lock mouse → yaw/pitch rate; W/S or Shift → throttle; Space → flap; `p` toggles role; exposes `sample()` returning a `ControlInput` and a `role` getter. Click canvas to lock; `Esc` releases (browser default) — expose `isLocked`.

```ts
import type { ControlInput } from '../sim/playerBird';

export class FlightController {
  private yawInput = 0;
  private pitchInput = 0;
  private throttleInput = 0;
  private flapQueued = false;
  private _role: 'predator' | 'peer' = 'predator';
  private keys = new Set<string>();

  constructor(private readonly dom: HTMLElement, private readonly sensitivity = 0.06) {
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
```

- [ ] **Step 2: Typecheck + commit**

```bash
npm run typecheck
git add src/input/flightController.ts
git commit -m "feat(input): pointer-lock flight controller

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 5: Player-bird renderer

**Files:** Create `src/render/playerBirdRenderer.ts`.

- [ ] **Step 1: Implement** — a single distinct mesh (larger, warm color to stand out from the blue flock), oriented to velocity, rolled by `bird.roll`.

```ts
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
```

- [ ] **Step 2: Typecheck + commit**

```bash
npm run typecheck
git add src/render/playerBirdRenderer.ts
git commit -m "feat(render): player bird renderer

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

### Task 6: Mode manager (God↔Fly) + main wiring + HUD

**Files:** Modify `src/camera/modeManager.ts`, `src/main.ts`, `src/ui/cockpit.ts`, `index.html`.

- [ ] **Step 1: Rewrite `modeManager.ts`** to a real two-mode switch:

```ts
export type Mode = 'god' | 'fly';

export class ModeManager {
  private _mode: Mode = 'god';
  constructor(private readonly onChange: (m: Mode) => void) {}
  get mode(): Mode { return this._mode; }
  set(m: Mode): void { if (m !== this._mode) { this._mode = m; this.onChange(m); } }
  toggle(): void { this.set(this._mode === 'god' ? 'fly' : 'god'); }
}
```

- [ ] **Step 2: Wire `main.ts`** — follow the existing M1 structure; add:
  - Instantiate `PlayerBird`, `FlightCamera`, `FlightController(canvas)`, `PlayerBirdRenderer`, `ModeManager`.
  - A key to switch modes (e.g. `f` → fly, and `Escape`/pointer-lock loss → god). On entering fly: `playerBirdRenderer.setVisible(true)`, disable `god.controls.enabled = false`; on god: hide player bird, `god.controls.enabled = true`.
  - In the fixed-timestep loop, branch on `modeManager.mode`:
    - **god:** exactly as M1 — `flock.step(DT, influence)` where `influence` is the dragged predator; `god.update()`; render with `env.camera`.
    - **fly:** `const c = flightController.sample();` `playerBird.step(DT, c);` build the influence from the bird: `influence.active = true; influence.role = flightController.role; influence.pos = playerBird.pos; influence.vel = playerBird.vel; influence.radius = flightController.role === 'peer' ? 200 : 90; influence.weight = flightController.role === 'peer' ? 2.5 : 4;` then `flock.step(DT, influence);` `flightCamera.update(playerBird, DT);` render with `env.camera`. (Both modes share the one `env.camera`; God uses OrbitControls, Fly uses FlightCamera — only one drives it per mode.)
  - Keep `?warmup=N` (warm the flock only).
- [ ] **Step 3: Update `cockpit.ts` + `index.html`** — add HUD readouts for `mode` (god/fly), `role` (predator/peer, shown in fly), and player `speed`; update the hint line to include fly controls (`F fly · mouse steer · W/Shift throttle · Space flap · P role · Esc god`). Add a `showFlight(mode, role, speed)` method the loop calls.

- [ ] **Step 4: Typecheck + full test run**

```bash
npm run typecheck   # clean
npm test            # 21 pass
```

- [ ] **Step 5: Visual verification (both modes)**

```bash
npm run dev &   # ensure :5173
.claude/skills/playtest-capture/scripts/capture.sh 2500 /tmp/m2-god.png
```
Read `/tmp/m2-god.png` — God mode unchanged. Then **manually** (live browser): press `F`, click to lock the mouse, fly with the mouse + W/Shift/Space, press `P` to toggle predator/peer and confirm the flock flees vs. follows, press `Esc` to return to God. (Flight feel is a human gate; capture can only confirm rendering, not feel.)

- [ ] **Step 6: Update docs + commit**

Update `docs/ARCHITECTURE.md` (move M2 to "implemented", final module list) and `docs/HANDOFF.md` (state = M2 done; next = beauty pass; log entry). Then:

```bash
git add -A
git commit -m "feat(app): God<->Fly mode switch + embodied flight wiring (Milestone 2)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Done criteria (verify before calling M2 complete)

- [ ] Fly a bird with mouse-flight + third-person chase cam; `Esc` returns to God.
- [ ] `P` toggles predator/peer — flock visibly flees you or lets you lead it.
- [ ] `F`/mode switch works; God mode is unchanged from M1 (regression clean).
- [ ] `npm test` green (playerBird 7, influence 2, + existing 12 = 21) + typecheck clean.
- [ ] Playtest confirms flight feels good.
- [ ] Docs updated.

## Deferred (not in M2)

Scoring/objectives; first-person camera; wing-flap/juice; varied species + backdrops (beauty pass); sound; GPU; topological neighbors.
```
