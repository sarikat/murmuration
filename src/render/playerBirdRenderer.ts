import * as THREE from 'three';
import type { PlayerBird } from '../sim/playerBird';
import { initialWraithState, stepWraith, wraithVisuals } from './wraith';
import { createWraithMaterial, setFrayAttribute, type WraithUniforms } from './wraithMaterial';

const FORWARD = new THREE.Vector3(0, 0, 1);

// Flap choreography (render-only, wall-clock): a flap impulse in the sim
// (speed jumps by ~flapImpulse) triggers a decaying burst of wingbeats;
// between bursts the eagle glides with a slight dihedral and a slow sway.
const FLAP_FREQ = 3.0;        // wingbeats/s during a burst
const FLAP_BURST = 0.9;       // seconds a burst lasts
const FLAP_AMPLITUDE = 0.95;  // shoulder swing (rad)
const WRIST_LAG = 0.09;       // seconds the outer wing trails the shoulder
const GLIDE_DIHEDRAL = 0.16;  // wings held slightly raised while gliding
const FLAP_DETECT = 20;       // speed jump (u/s) that means "the bird flapped"
const BANK_SWEEP = 0.3;       // rad of differential wing sweep at full bank (turn body-language)
const TAIL_TWIST = 0.5;       // how far the tail twists into the bank, relative to bird.roll

/**
 * The player's shadowy eagle: a stylized dark silhouette built procedurally
 * (no asset files) — fusiform body, head with glowing amber eyes, fan tail,
 * and two-segment articulated wings with slotted primary feathers. Purely
 * render-side: reads sim state, animates on wall-clock time.
 */
export class PlayerBirdRenderer {
  private readonly root = new THREE.Group();
  private readonly rightShoulder: THREE.Group;
  private readonly rightWrist: THREE.Group;
  private readonly leftShoulder: THREE.Group;
  private readonly leftWrist: THREE.Group;
  private readonly tail: THREE.Mesh;
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly roll = new THREE.Quaternion();
  private lastTime = -1;
  private prevSpeed = -1;
  private flapT = FLAP_BURST; // start settled in a glide
  private readonly uniforms: WraithUniforms[] = [];
  private wraith = initialWraithState();

  /** What the material is currently reading — 0 smoke, 1 material. Exposed for
   *  the HUD readout only; nothing steers off it. */
  get solidity(): number {
    return Number.isFinite(this.forcedSolidity) ? this.forcedSolidity : this.wraith.solidity;
  }
  private elapsed = 0; // wall-clock seconds, drives the dissolve drift
  /** `?solidity=0.0..1.0` pins solidity for headless capture (see the
   *  playtest-capture skill). NaN when absent, meaning "simulate normally". */
  private readonly forcedSolidity =
    Number(new URLSearchParams(location.search).get('solidity') ?? NaN);

  constructor(scene: THREE.Scene) {
    // Shadowy palette: near-black with a whisper of violet so the silhouette
    // still reads against dark terrain; feathers slightly warmer than body.
    const bodyW = createWraithMaterial({ color: 0x16121f, emissive: 0x0d0a16, doubleSide: false });
    const wingW = createWraithMaterial({ color: 0x1a1526, emissive: 0x0d0a16, doubleSide: true });
    // The beak takes the wraith material so it catches the rim, but its aFray
    // is 0 everywhere ('body'), so it never frays.
    const beakW = createWraithMaterial({ color: 0x3a3050, emissive: 0x0d0a16, doubleSide: false });
    const bodyMat = bodyW.material;
    const wingMat = wingW.material;
    const beakMat = beakW.material;
    this.uniforms.push(bodyW.uniforms, wingW.uniforms, beakW.uniforms);
    // Amber eyes stay MeshBasic and untouched — the constant identity anchor
    // that survives at every level of dissolve.
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb347 }); // catches the bloom pass

    // Body: lathed fusiform profile, axis along +Z (nose forward).
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.02, -1.9), // tail root
      new THREE.Vector2(0.3, -1.0),
      new THREE.Vector2(0.55, 0.0),  // chest
      new THREE.Vector2(0.45, 0.8),
      new THREE.Vector2(0.22, 1.5),  // neck
      new THREE.Vector2(0.02, 1.7),
    ];
    const bodyGeom = new THREE.LatheGeometry(profile, 8);
    bodyGeom.rotateX(Math.PI / 2); // lathe axis Y → Z
    setFrayAttribute(bodyGeom, 'body');
    const body = new THREE.Mesh(bodyGeom, bodyMat);

    // Head + hooked beak + eyes.
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), bodyMat);
    head.position.set(0, 0.28, 1.72);
    head.scale.set(0.85, 0.9, 1.1);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 4), beakMat);
    beak.geometry.rotateX(Math.PI / 2); // point +Z
    beak.position.set(0, 0.24, 2.12);
    beak.rotation.x = 0.35; // hooked downward
    setFrayAttribute(head.geometry, 'body');
    setFrayAttribute(beak.geometry, 'body');
    const eyeGeom = new THREE.SphereGeometry(0.055, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeom, eyeMat);
    const eyeR = new THREE.Mesh(eyeGeom, eyeMat);
    eyeL.position.set(-0.15, 0.38, 1.86);
    eyeR.position.set(0.15, 0.38, 1.86);

    // Tail: notched fan, horizontal, sweeping back (−Z).
    const tailGeom = makeTailGeometry();
    setFrayAttribute(tailGeom, 'tail');
    const tail = new THREE.Mesh(tailGeom, wingMat);
    tail.position.set(0, 0, -1.7);
    tail.rotation.x = -0.06; // slight downward set
    this.tail = tail;

    this.root.add(body, head, beak, eyeL, eyeR, tail);

    // Wings: shoulder pivot (inner wing) → wrist pivot (outer wing with
    // slotted primaries). Shared geometry; the left side lives inside a
    // mirror group (scale.x = −1) so identical joint angles animate
    // symmetrically without hand-mirrored math.
    const innerGeom = makeInnerWingGeometry();
    const outerGeom = makeOuterWingGeometry();
    setFrayAttribute(innerGeom, 'innerWing');
    setFrayAttribute(outerGeom, 'outerWing');
    const buildWing = () => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0.35, 0.18, 0.45);
      shoulder.add(new THREE.Mesh(innerGeom, wingMat));
      const wrist = new THREE.Group();
      wrist.position.set(1.4, 0, 0.1);
      wrist.add(new THREE.Mesh(outerGeom, wingMat));
      shoulder.add(wrist);
      return { shoulder, wrist };
    };
    const right = buildWing();
    this.rightShoulder = right.shoulder;
    this.rightWrist = right.wrist;
    this.root.add(right.shoulder);
    const left = buildWing();
    this.leftShoulder = left.shoulder;
    this.leftWrist = left.wrist;
    const mirror = new THREE.Group();
    mirror.scale.x = -1;
    mirror.add(left.shoulder);
    this.root.add(mirror);

    this.root.scale.setScalar(1.5); // ~10u wingspan — reads at the 42u chase distance
    scene.add(this.root);
  }

  setVisible(v: boolean): void { this.root.visible = v; }

  update(bird: PlayerBird, rimHex: number): void {
    this.root.position.set(bird.pos.x, bird.pos.y, bird.pos.z);
    this.dir.set(bird.vel.x, bird.vel.y, bird.vel.z);
    if (this.dir.lengthSq() > 1e-6) {
      this.dir.normalize();
      this.quat.setFromUnitVectors(FORWARD, this.dir);
      this.roll.setFromAxisAngle(FORWARD, bird.roll); // bank around travel axis
      this.root.quaternion.copy(this.quat).multiply(this.roll);
    }

    // Wall-clock animation time (render-only; the sim knows nothing of this).
    const now = performance.now() / 1000;
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, now - this.lastTime);
    this.lastTime = now;

    // A sudden speed jump is the sim's flap impulse — start a wingbeat burst.
    const speedDelta = this.prevSpeed >= 0 ? bird.speed - this.prevSpeed : 0;
    if (speedDelta > FLAP_DETECT) this.flapT = 0;
    this.prevSpeed = bird.speed;
    this.flapT += dt;

    // Effort solidifies: drag always pulls speed down, so a positive delta is
    // exertion — a big jump is a flap, a small sustained one is held throttle.
    this.elapsed += dt;
    this.wraith = stepWraith(this.wraith, speedDelta, dt);
    const solidity = Number.isFinite(this.forcedSolidity)
      ? this.forcedSolidity
      : this.wraith.solidity;
    const { dissolve, rimIntensity } = wraithVisuals(solidity);
    for (const u of this.uniforms) {
      u.uDissolve.value = dissolve;
      u.uRimIntensity.value = rimIntensity;
      u.uRimColor.value.setHex(rimHex);
      u.uTime.value = this.elapsed;
    }

    const burst = Math.max(0, 1 - this.flapT / FLAP_BURST); // 1 → 0 over the burst
    const beat = Math.sin(this.flapT * Math.PI * 2 * FLAP_FREQ) * FLAP_AMPLITUDE * burst;
    const sway = Math.sin(now * 1.6) * 0.05; // slow glide breathing
    const dihedral = GLIDE_DIHEDRAL * (1 - burst); // flatten the V while beating

    const shoulderAngle = dihedral + sway + beat;
    // The outer wing trails the beat slightly and folds a touch on the
    // upstroke — the wrist lag that makes a flap read as a living wing.
    const lagged = Math.sin((this.flapT - WRIST_LAG) * Math.PI * 2 * FLAP_FREQ) * 0.55 * burst;
    const wristAngle = lagged + dihedral * 0.4 + sway * 0.5;

    this.rightShoulder.rotation.z = shoulderAngle;
    this.rightWrist.rotation.z = wristAngle;
    this.leftShoulder.rotation.z = shoulderAngle; // mirrored by the parent group
    this.leftWrist.rotation.z = wristAngle;

    // Turning body language: the sim's `roll` now physically drives the turn
    // (ADR 0016), so use it to lean the body into the turn visually too — the
    // inner (lower) wing sweeps back and tucks, the outer (upper) wing extends
    // forward for reach, and the tail twists into the bank. `rotation.y` here
    // is a *local* sweep (positive = back) for each shoulder's own mirrored
    // frame — same convention as the flap's `rotation.z` above, so left and
    // right take literal opposite-signed values, not mirrored ones.
    const bankNorm = THREE.MathUtils.clamp(bird.roll / bird.cfg.maxBank, -1, 1);
    // bird.roll < 0 means a right bank (sim's targetRoll = -yaw * maxBank), so
    // bankNorm < 0 -> right wing (inner) sweeps back, left wing (outer) extends.
    this.rightShoulder.rotation.y = -bankNorm * BANK_SWEEP;
    this.leftShoulder.rotation.y = bankNorm * BANK_SWEEP;
    this.tail.rotation.z = bird.roll * TAIL_TWIST;
  }
}

/** Inner wing (shoulder → wrist): a broad arm panel in the XZ plane,
 * root at the origin, extending +X, leading edge +Z. */
function makeInnerWingGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.55);      // leading edge at the shoulder
  s.lineTo(1.5, 0.42);    // leading edge out to the wrist
  s.lineTo(1.5, -0.5);    // wrist trailing corner
  s.lineTo(0.9, -0.62);   // trailing edge scallop
  s.lineTo(0, -0.75);     // trailing edge at the body (secondaries)
  s.closePath();
  return shapeToHorizontal(s);
}

/** Outer wing (wrist → tip): swept-back hand panel with notched slotted
 * primaries — the classic eagle fingertip silhouette. */
function makeOuterWingGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.35);       // wrist leading edge
  s.lineTo(1.2, 0.18);
  s.lineTo(1.8, -0.12);    // swept tip
  // Slotted primaries: notches marching back toward the wrist.
  s.lineTo(1.55, -0.28); s.lineTo(1.62, -0.02);
  s.lineTo(1.25, -0.3);  s.lineTo(1.3, -0.02);
  s.lineTo(0.95, -0.34); s.lineTo(0.98, -0.05);
  s.lineTo(0.6, -0.42);
  s.lineTo(0, -0.5);       // back to the wrist trailing edge
  s.closePath();
  return shapeToHorizontal(s);
}

/** Fan tail with feather notches, root at origin, sweeping −Z. */
function makeTailGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.18, 0);
  s.lineTo(-0.55, -1.25);
  s.lineTo(-0.32, -1.18); s.lineTo(-0.28, -1.38);
  s.lineTo(0, -1.3);      s.lineTo(0.28, -1.38);
  s.lineTo(0.32, -1.18);  s.lineTo(0.55, -1.25);
  s.lineTo(0.18, 0);
  s.closePath();
  return shapeToHorizontal(s);
}

/** ShapeGeometry lives in XY; rotate so shape-y → world +Z (horizontal
 * surfaces: wings and tail lie flat, extending in X/Z). */
function shapeToHorizontal(shape: THREE.Shape): THREE.BufferGeometry {
  const geom = new THREE.ShapeGeometry(shape);
  geom.rotateX(Math.PI / 2);
  return geom;
}
