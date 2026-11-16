import * as THREE from 'three';
import type { BirdPose } from './birdPose';
import { initialWraithState, stepWraith, wraithVisuals } from './wraith';
import { createWraithMaterial, setFrayAttribute, type WraithUniforms } from './wraithMaterial';
import { WraithTrail, MAX_PARTICLES, moteAlpha, moteSize } from './wraithTrail';
import { Streamer, STREAMER_POINTS, streamerHalfWidth, streamerAlpha } from './streamers';
import { mulberry32 } from '../sim/rng';

const FORWARD = new THREE.Vector3(0, 0, 1);

// Flap choreography (render-only, wall-clock): a flap impulse in the sim
// (speed jumps by ~flapImpulse) triggers a decaying burst of wingbeats;
// between bursts the Shroud glides, its blades rippling like cloth.
const FLAP_FREQ = 2.6;        // wingbeats/s during a burst
const FLAP_BURST = 0.9;       // seconds a burst lasts (wraith.ts CHARGE_HALF_LIFE must exceed this)
const FLAP_AMPLITUDE = 0.85;  // shoulder swing (rad)
const BLADE_LAG = 0.055;      // s each blade trails the one in front — the cloth ripple
const GLIDE_DIHEDRAL = 0.2;   // blades held in a shallow V while gliding
const RIPPLE = 0.08;          // rad of glide undulation travelling out along the fan
const FLAP_DETECT = 20;       // speed jump (u/s) that means "the bird flapped"
const BANK_SWEEP = 0.3;       // rad of differential sweep at full bank
const SCALE = 1.5;            // whole rig — ~11u span, reads at the 42u chase distance

/** The cloak-blades of one wing, front to back: length, root width, fan angle
 *  (rad swept back), root z offset along the shoulder. */
const BLADES = [
  { len: 3.4, width: 0.72, fan: 0.04, z: 0.18 },
  { len: 3.0, width: 0.66, fan: 0.3, z: 0.02 },
  { len: 2.5, width: 0.6, fan: 0.58, z: -0.14 },
  { len: 1.9, width: 0.5, fan: 0.9, z: -0.3 },
] as const;

/** Soul-flame colour: the Shroud's constant identity, whatever the mood. The
 *  rim/edge light stays the mood's (ADR 0015); this is the one thing that is
 *  always *it*. Cold, pale, slightly green — not any mood's colour. */
const SOUL = 0xc8fff0;

const MOTE_RATE_GHOST = 110; // motes/s while fully ghosted (gliding)…
const MOTE_RATE_SOLID = 12;  // …and while fully material
// One long tail feather off the base of the cloak. (Three streamers read as a
// flag / trident sticking out of its back — Sarika, 2026-11-16.)
const STREAMER_WIDTH = 0.26; // half-width at the root (local units × SCALE)
const STREAMER_ANCHORS = [new THREE.Vector3(0, 0.06, -1.42)];

/**
 * The player: **the Shroud** — a hooded wraith with cloak-blade wings
 * (ADR 0021). Built procedurally, no assets. Read from behind (where the chase
 * camera lives) its identity is the hood's swept peak, the soul-flame between
 * its shoulders, and one trailing tail feather; its blade tips come apart into
 * smoke motes in the mood's light. Effort makes it material, gliding makes it
 * smoke (ADR 0015). Purely render-side: reads sim state only.
 */
export class PlayerBirdRenderer {
  private readonly root = new THREE.Group();
  private readonly shoulders: THREE.Group[] = [];      // [right, left(mirrored)]
  private readonly blades: THREE.Group[][] = [[], []]; // pivot per blade, per side
  private readonly bladeMeshes: THREE.Mesh[] = [];
  private readonly soul: THREE.Sprite;
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly roll = new THREE.Quaternion();
  private lastTime = -1;
  private prevSpeed = -1;
  private flapT = FLAP_BURST; // start settled in a glide
  private readonly uniforms: WraithUniforms[] = [];
  private wraith = initialWraithState();
  private elapsed = 0;

  // World-space effects (NOT children of root — they stay behind in the world
  // and join the floating-origin rebase via applyOffset).
  private readonly trail = new WraithTrail();
  private readonly motes: THREE.Points;
  private readonly moteAlphaAttr: THREE.BufferAttribute;
  private readonly moteSizeAttr: THREE.BufferAttribute;
  private readonly moteUniforms = { uColor: { value: new THREE.Color() }, uScale: { value: 600 } };
  private readonly streamers = STREAMER_ANCHORS.map(() => new Streamer());
  private readonly ribbon: THREE.Mesh;
  private readonly ribbonPos: THREE.BufferAttribute;
  private readonly ribbonCol: THREE.BufferAttribute;
  private readonly pick = mulberry32(0x5b0d);
  private readonly tmp = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly rim = new THREE.Color();
  private readonly dark = new THREE.Color(0x0b0912);

  /** What the material is currently reading — 0 smoke, 1 material. HUD only. */
  get solidity(): number {
    return Number.isFinite(this.forcedSolidity) ? this.forcedSolidity : this.wraith.solidity;
  }
  /** `?solidity=0.0..1.0` pins solidity for headless capture. NaN = simulate. */
  private readonly forcedSolidity =
    Number(new URLSearchParams(location.search).get('solidity') ?? NaN);

  constructor(scene: THREE.Scene) {
    // Near-black with a whisper of violet; the cloak a shade lighter than the
    // hood so the blades separate from the body when they cross it.
    const hoodW = createWraithMaterial({ color: 0x0e0b16, emissive: 0x07050d, doubleSide: false });
    const cloakW = createWraithMaterial({ color: 0x15111f, emissive: 0x08060f, doubleSide: true });
    this.uniforms.push(hoodW.uniforms, cloakW.uniforms);
    const soulMat = new THREE.MeshBasicMaterial({ color: SOUL });

    // --- Hood + body: one lathed teardrop, blunt cowl forward, tapering back
    // into the streamers. Flattened so it reads as a cloaked back from above.
    const profile = [
      [0.02, -1.5], [0.2, -1.0], [0.42, -0.2], [0.56, 0.45], [0.52, 0.95], [0.34, 1.25], [0.02, 1.38],
    ].map(([r, z]) => new THREE.Vector2(r, z));
    const bodyGeom = new THREE.LatheGeometry(profile, 10);
    bodyGeom.rotateX(Math.PI / 2); // lathe axis Y → Z
    bodyGeom.scale(0.78, 0.74, 1); // slim from behind — a cloaked back, not a barrel
    setFrayAttribute(bodyGeom, 'body');
    const body = new THREE.Mesh(bodyGeom, hoodW.material);

    // The hood's peak: a long horn sweeping up and back off the crown — the
    // silhouette you see from the chase camera, the Shroud's "ears".
    const peakGeom = new THREE.ConeGeometry(0.2, 1.5, 5);
    peakGeom.translate(0, 0.75, 0); // base at the origin, tip up
    setFrayAttribute(peakGeom, 'body');
    const peak = new THREE.Mesh(peakGeom, hoodW.material);
    peak.position.set(0, 0.32, 0.85);
    peak.rotation.x = -Math.PI / 2 + 0.45; // tip points back and up

    // The face: a void in the cowl with two slit eyes in the soul colour.
    // Seen in God mode and on free-look (C), never from the chase camera.
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.27, 16), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    face.position.set(0, 0.04, 1.3);
    const eyeGeom = new THREE.BoxGeometry(0.15, 0.035, 0.02);
    const eyeL = new THREE.Mesh(eyeGeom, soulMat);
    const eyeR = new THREE.Mesh(eyeGeom, soulMat);
    eyeL.position.set(-0.1, 0.07, 1.32); eyeL.rotation.z = -0.28;
    eyeR.position.set(0.1, 0.07, 1.32); eyeR.rotation.z = 0.28;

    // The soul-flame: an additive glow between the shoulders, the identity
    // you can see from behind. It flares with effort (see update).
    this.soul = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: SOUL, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
      // Drawn through the hood: from the chase camera the body sits in front
      // of it, and the soul is the one thing that must always be seen.
      depthTest: false,
    }));
    this.soul.renderOrder = 10;
    this.soul.position.set(0, 0.5, 0.25);

    this.root.add(body, peak, face, eyeL, eyeR, this.soul);

    // --- Wings: each a fan of cloak-blades on a shoulder pivot. The left side
    // lives in a mirror group (scale.x = −1) so identical angles animate
    // symmetrically.
    const buildWing = (side: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0.32, 0.12, 0.3);
      for (const b of BLADES) {
        const pivot = new THREE.Group();
        pivot.position.z = b.z;
        const geom = bladeGeometry();
        setFrayAttribute(geom, 'blade'); // authored x ∈ [0,1] before scaling
        const mesh = new THREE.Mesh(geom, cloakW.material);
        mesh.scale.set(b.len, 1, b.width);
        pivot.add(mesh);
        shoulder.add(pivot);
        this.blades[side].push(pivot);
        this.bladeMeshes.push(mesh);
      }
      return shoulder;
    };
    const rightWing = buildWing(0);
    const leftWing = buildWing(1);
    const mirror = new THREE.Group();
    mirror.scale.x = -1;
    mirror.add(leftWing);
    this.root.add(rightWing, mirror);
    this.shoulders.push(rightWing, leftWing);

    this.root.scale.setScalar(SCALE);
    scene.add(this.root);

    // --- Smoke motes (world space).
    const mg = new THREE.BufferGeometry();
    const posArr = new Float32Array(MAX_PARTICLES * 3);
    mg.setAttribute('position', new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.moteAlphaAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1).setUsage(THREE.DynamicDrawUsage);
    this.moteSizeAttr = new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES), 1).setUsage(THREE.DynamicDrawUsage);
    mg.setAttribute('aAlpha', this.moteAlphaAttr);
    mg.setAttribute('aSize', this.moteSizeAttr);
    this.motes = new THREE.Points(mg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: this.moteUniforms,
      vertexShader: /* glsl */ `
        attribute float aAlpha; attribute float aSize;
        uniform float uScale;
        varying float vA;
        void main() {
          vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha > 0.0 ? aSize * uScale / -mv.z : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(uColor, vA * smoothstep(0.5, 0.0, d));
          #include <colorspace_fragment>
        }`,
    }));
    this.motes.frustumCulled = false;
    scene.add(this.motes);

    // --- Tail feather (world space): a ribbon strip geometry (one per anchor).
    const nv = STREAMER_ANCHORS.length * STREAMER_POINTS * 2;
    const rg = new THREE.BufferGeometry();
    this.ribbonPos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.ribbonCol = new THREE.BufferAttribute(new Float32Array(nv * 4), 4).setUsage(THREE.DynamicDrawUsage);
    rg.setAttribute('position', this.ribbonPos);
    rg.setAttribute('color', this.ribbonCol);
    const idx: number[] = [];
    for (let s = 0; s < STREAMER_ANCHORS.length; s++) {
      const o = s * STREAMER_POINTS * 2;
      for (let k = 0; k < STREAMER_POINTS - 1; k++) {
        const a = o + k * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
    }
    rg.setIndex(idx);
    this.ribbon = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.ribbon.frustumCulled = false;
    scene.add(this.ribbon);
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
    this.motes.visible = v;
    this.ribbon.visible = v;
    if (v) for (const s of this.streamers) s.reset(); // don't draw a ribbon from where we last were
  }

  /** Floating-origin rebase (ADR 0014): streamers and motes are world-space. */
  applyOffset(dx: number, dz: number): void {
    this.trail.applyOffset(dx, dz);
    for (const s of this.streamers) s.applyOffset(dx, dz);
  }

  /** Point size scale for the motes (pixels at 1u distance ≈ viewport height / (2 tan(fov/2))). */
  setViewport(heightPx: number, fovDeg: number): void {
    this.moteUniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  update(bird: BirdPose, rimHex: number): void {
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

    // Effort solidifies (ADR 0015).
    this.elapsed += dt;
    this.wraith = stepWraith(this.wraith, speedDelta, dt);
    const solidity = this.solidity;
    const { dissolve, rimIntensity } = wraithVisuals(solidity);
    for (const u of this.uniforms) {
      u.uDissolve.value = dissolve;
      u.uRimIntensity.value = rimIntensity;
      u.uRimColor.value.setHex(rimHex);
      u.uTime.value = this.elapsed;
    }

    // --- Wings: a beat that rolls out along the fan, blade by blade.
    const burst = Math.max(0, 1 - this.flapT / FLAP_BURST); // 1 → 0 over the burst
    const dihedral = GLIDE_DIHEDRAL * (1 - burst);
    const bankNorm = THREE.MathUtils.clamp(bird.roll / bird.cfg.maxBank, -1, 1);
    for (let side = 0; side < 2; side++) {
      // bird.roll < 0 = right bank: the inner (right) wing sweeps back and
      // tucks, the outer one reaches forward. Mirrored frames → opposite signs.
      this.shoulders[side].rotation.y = (side === 0 ? -1 : 1) * bankNorm * BANK_SWEEP;
      const pivots = this.blades[side];
      for (let i = 0; i < pivots.length; i++) {
        const t = this.flapT - i * BLADE_LAG;
        const beat = Math.sin(t * Math.PI * 2 * FLAP_FREQ) * FLAP_AMPLITUDE * burst * (1 + 0.12 * i);
        const ripple = Math.sin(now * 2.3 - i * 0.9 + side * 0.4) * RIPPLE * (1 - 0.6 * burst);
        const p = pivots[i];
        p.rotation.y = BLADES[i].fan + (beat > 0 ? 0 : -beat * 0.25); // upstroke folds the fan in
        p.rotation.z = dihedral + beat + ripple;
      }
    }

    // --- Soul-flame: steady glow that flares on the flap and with solidity.
    const pulse = 0.5 + 0.5 * Math.sin(now * 3.1);
    const flare = 0.75 + 0.35 * solidity + 0.6 * burst + 0.08 * pulse;
    this.soul.scale.setScalar(1.45 * flare);
    (this.soul.material as THREE.SpriteMaterial).opacity = Math.min(1, 0.6 + 0.3 * solidity + 0.3 * burst);

    // Everything below samples the rig in world space — bring matrices current.
    this.root.updateMatrixWorld(true);
    this.rim.setHex(rimHex);
    this.updateStreamers(now);
    this.updateMotes(bird, solidity, dt);
  }

  private updateStreamers(now: number): void {
    this.right.set(1, 0, 0).transformDirection(this.root.matrixWorld);
    const pos = this.ribbonPos.array as Float32Array;
    const col = this.ribbonCol.array as Float32Array;
    const last = STREAMER_POINTS - 1;
    for (let s = 0; s < this.streamers.length; s++) {
      const st = this.streamers[s];
      this.tmp.copy(STREAMER_ANCHORS[s]);
      this.root.localToWorld(this.tmp);
      st.update(this.tmp, this.right);
      const n = st.length;
      for (let k = 0; k < STREAMER_POINTS; k++) {
        const kk = Math.min(k, n - 1);
        const i = st.at(kk);
        const t = k / last;
        const hw = k < n ? streamerHalfWidth(t, STREAMER_WIDTH * SCALE) : 0;
        // Cloth flutter: a wave travelling down the ribbon, growing to the tip.
        const flutter = Math.sin(now * 5.5 - k * 0.5 + s * 2.1) * 0.5 * t;
        const x = st.px[i], y = st.py[i] + flutter, z = st.pz[i];
        const o = ((s * STREAMER_POINTS + k) * 2) * 3;
        pos[o] = x - st.rx[i] * hw; pos[o + 1] = y - st.ry[i] * hw; pos[o + 2] = z - st.rz[i] * hw;
        pos[o + 3] = x + st.rx[i] * hw; pos[o + 4] = y + st.ry[i] * hw; pos[o + 5] = z + st.rz[i] * hw;
        // Dark cloth at the root, catching the mood's light as it thins.
        const g = Math.min(1, t * 0.7);
        const r = this.dark.r + (this.rim.r - this.dark.r) * g;
        const gg = this.dark.g + (this.rim.g - this.dark.g) * g;
        const b = this.dark.b + (this.rim.b - this.dark.b) * g;
        const a = k < n ? streamerAlpha(t) * 0.92 : 0;
        const c = ((s * STREAMER_POINTS + k) * 2) * 4;
        col[c] = r; col[c + 1] = gg; col[c + 2] = b; col[c + 3] = a;
        col[c + 4] = r; col[c + 5] = gg; col[c + 6] = b; col[c + 7] = a;
      }
    }
    this.ribbonPos.needsUpdate = true;
    this.ribbonCol.needsUpdate = true;
  }

  private updateMotes(bird: BirdPose, solidity: number, dt: number): void {
    // Emission: smoke pours off the blade tips while gliding, a trickle when solid.
    const rate = MOTE_RATE_SOLID + (MOTE_RATE_GHOST - MOTE_RATE_SOLID) * (1 - solidity);
    const n = this.trail.emitCount(rate, dt);
    for (let e = 0; e < n; e++) {
      const mesh = this.bladeMeshes[Math.floor(this.pick() * this.bladeMeshes.length)];
      // Anywhere along the fraying outer part of the blade, mid-chord.
      this.tmp.set(0.55 + 0.45 * this.pick(), 0, (this.pick() - 0.5) * 0.4);
      mesh.localToWorld(this.tmp);
      this.trail.spawn(this.tmp.x, this.tmp.y, this.tmp.z, bird.vel.x * 0.35, bird.vel.y * 0.35, bird.vel.z * 0.35);
    }
    this.trail.step(dt);

    const pos = (this.motes.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    const al = this.moteAlphaAttr.array as Float32Array;
    const sz = this.moteSizeAttr.array as Float32Array;
    const tr = this.trail;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!tr.alive(i)) { al[i] = 0; continue; }
      const u = tr.age[i] / tr.life[i];
      pos[i * 3] = tr.x[i]; pos[i * 3 + 1] = tr.y[i]; pos[i * 3 + 2] = tr.z[i];
      al[i] = moteAlpha(u) * 0.85;
      sz[i] = moteSize(u) * SCALE;
    }
    this.motes.geometry.getAttribute('position').needsUpdate = true;
    this.moteAlphaAttr.needsUpdate = true;
    this.moteSizeAttr.needsUpdate = true;
    this.moteUniforms.uColor.value.copy(this.rim);
  }
}

/**
 * One cloak-blade, authored with x ∈ [0,1] root → tip (scaled to its real
 * length by the mesh) and z ∈ ±0.5 root chord. Built as a strip of segments
 * along x — not a ShapeGeometry — so the fray attribute interpolates
 * correctly along the length. Leading edge curves back to a scythe tip; the
 * trailing edge is scalloped into tatters.
 */
function bladeGeometry(): THREE.BufferGeometry {
  const N = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const sweep = 0.32 * t * t;                                  // tip swept back
    const lead = 0.5 * (1 - Math.pow(t, 1.8)) - sweep;
    const tatter = 0.14 * Math.pow(Math.sin(t * Math.PI * 4.5), 2) * t; // scalloped trailing edge
    const trail = -0.5 * Math.pow(1 - t, 0.7) - sweep + tatter;
    const camber = 0.05 * Math.sin(Math.PI * t);                 // a little billow
    pos.push(t, camber, lead, t, camber, Math.min(lead, trail));
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Soft radial glow for the soul-flame sprite (procedural — no asset). */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.25)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
