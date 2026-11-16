// src/render/environment/stars.ts
import * as THREE from 'three';
import { mulberry32 } from '../../sim/rng';

const COUNT = 2600;
// Inside the Sky box (450000 scale → ±225000 half-extent) so stars draw in
// front of it; far enough that the floating-origin cap (~17k) is no parallax.
const RADIUS = 200000;

/**
 * A fixed, seeded starfield on a dome. Opacity comes from the mood (`stars`),
 * so it crossfades in with night. Unfogged, depth-tested (hills occlude it),
 * and twinkles a little in the shader.
 */
export class Starfield {
  readonly points: THREE.Points;
  private readonly mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const rand = mulberry32(0x5741);
    const pos = new Float32Array(COUNT * 3);
    const mag = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      // Upper hemisphere plus a little below the horizon (hidden by hills/haze).
      const y = rand() * 1.08 - 0.08;
      const th = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(th) * r * RADIUS;
      pos[i * 3 + 1] = y * RADIUS;
      pos[i * 3 + 2] = Math.sin(th) * r * RADIUS;
      mag[i] = Math.pow(rand(), 3); // mostly faint, a few bright
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 }, uPx: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aMag;
        uniform float uTime; uniform float uPx;
        varying float vB;
        void main() {
          float tw = 0.75 + 0.25 * sin(uTime * (1.3 + aMag * 2.0) + position.x * 0.001);
          vB = (0.45 + 0.9 * aMag) * tw;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = uPx * (1.4 + 2.2 * aMag);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; varying float vB;
        void main() {
          float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vB, a * uOpacity * vB);
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = -1; // before the flock/shimmer transparents
    scene.add(this.points);
  }

  update(opacity: number, time: number, pixelRatio: number, centerX: number, centerZ: number): void {
    this.mat.uniforms.uOpacity.value = opacity;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uPx.value = pixelRatio;
    this.points.visible = opacity > 0.001;
    // Ride with the follow point so the dome never drifts relative to the view.
    this.points.position.set(centerX, 0, centerZ);
  }
}

/**
 * Below the horizon three's Sky renders black, which would swallow the hills
 * and the (black) birds. This dome paints a night gradient over it — a glow at
 * the horizon that matches the fog colour (so distant terrain melts into it and
 * silhouettes read), falling to a deep blue at the zenith. Its opacity is the
 * mood's `stars`, so it crossfades in with night and is absent by day.
 * Not tone-mapped: exposure (0.42) would crush these values to black.
 */
export class NightDome {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { uOpacity: { value: 0 }, uHorizon: { value: new THREE.Color() }, uZenith: { value: new THREE.Color(0x03050c) } },
      vertexShader: /* glsl */ `
        varying float vY;
        void main() {
          vY = normalize(position).y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; uniform vec3 uHorizon; uniform vec3 uZenith;
        varying float vY;
        void main() {
          float t = pow(clamp(vY, 0.0, 1.0), 0.45);
          gl_FragColor = vec4(mix(uHorizon, uZenith, t), uOpacity);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.05, 32, 16), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2; // over the sky, under the stars
    scene.add(this.mesh);
  }

  update(opacity: number, horizonHex: number, centerX: number, centerZ: number): void {
    this.mat.uniforms.uOpacity.value = opacity;
    this.mat.uniforms.uHorizon.value.setHex(horizonHex);
    this.mesh.visible = opacity > 0.001;
    this.mesh.position.set(centerX, 0, centerZ);
  }
}

/**
 * A crescent moon on the night dome. Drawn procedurally (canvas): a pale disc
 * with soft maria, masked to a crescent with a soft terminator, plus faint
 * earthshine on the dark part and a gentle halo. It sits where the night key
 * light comes from (keyLightDirection), so the moon you see is the light on
 * the hills. Opacity follows the mood's `stars`.
 */
export class Moon {
  private readonly disc: THREE.Sprite;
  private readonly halo: THREE.Sprite;

  constructor(scene: THREE.Scene) {
    const common = { transparent: true, depthWrite: false, fog: false, toneMapped: false } as const;
    this.disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: crescentTexture(), ...common }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTexture(), color: 0xaebfe6, blending: THREE.AdditiveBlending, ...common,
    }));
    // ~1.1° across — a touch larger than the real moon (0.5°), which reads
    // as a pinprick on a laptop screen.
    const d = 2 * RADIUS * Math.tan((1.1 * Math.PI) / 360);
    this.disc.scale.setScalar(d);
    this.halo.scale.setScalar(d * 7);
    // Lit limb faces down-and-sunward (the sun is just below the horizon).
    (this.disc.material as THREE.SpriteMaterial).rotation = -0.5;
    this.disc.renderOrder = -1;
    this.halo.renderOrder = -1;
    scene.add(this.halo, this.disc);
  }

  update(opacity: number, dir: { x: number; y: number; z: number }, centerX: number, centerZ: number): void {
    const v = opacity > 0.001;
    this.disc.visible = this.halo.visible = v;
    if (!v) return;
    const r = RADIUS * 0.97;
    this.disc.position.set(centerX + dir.x * r, dir.y * r, centerZ + dir.z * r);
    this.halo.position.copy(this.disc.position);
    (this.disc.material as THREE.SpriteMaterial).opacity = opacity;
    (this.halo.material as THREE.SpriteMaterial).opacity = opacity * 0.22;
  }
}

function crescentTexture(): THREE.Texture {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const R = S * 0.42, cx = S / 2, cy = S / 2;
  // Full disc: pale, cool, with soft darker maria (seeded so it never changes).
  g.save();
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
  const base = g.createRadialGradient(cx - R * 0.2, cy - R * 0.2, R * 0.1, cx, cy, R);
  base.addColorStop(0, '#f4f2ea'); base.addColorStop(1, '#cfcbbf');
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  const rand = mulberry32(0x0b00);
  for (let i = 0; i < 14; i++) {
    const mx = cx + (rand() - 0.5) * R * 1.4, my = cy + (rand() - 0.5) * R * 1.4, mr = R * (0.1 + rand() * 0.28);
    const m = g.createRadialGradient(mx, my, 0, mx, my, mr);
    m.addColorStop(0, 'rgba(120,118,112,0.35)'); m.addColorStop(1, 'rgba(120,118,112,0)');
    g.fillStyle = m; g.fillRect(0, 0, S, S);
  }
  // Crescent mask: keep the lit limb, dim the rest to earthshine. The dark
  // part is a disc offset toward the unlit side, with a soft terminator.
  g.globalCompositeOperation = 'destination-out';
  const ox = cx - R * 0.55;
  const shade = g.createRadialGradient(ox, cy, R * 0.92, ox, cy, R * 1.08);
  shade.addColorStop(0, 'rgba(0,0,0,0.93)'); // 7% left: earthshine
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = shade; g.fillRect(0, 0, S, S);
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function haloTexture(): THREE.Texture {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.12, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.4, 'rgba(255,255,255,0.08)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

/** Azimuthal span (deg) and elevation band (deg) of the aurora curtain. */
const AURORA_SPAN = 120;
const AURORA_LOW = 2;
const AURORA_HIGH = 34;
/** Peak brightness — "slight": a presence low on the sky, not a light show. */
const AURORA_STRENGTH = 0.5;

/**
 * Faint aurora curtains low on the night sky, on the side away from the moon.
 * One open cylinder band on the dome; the shader draws folding curtains with
 * vertical rays, green at the lower edge fading to violet above, drifting
 * slowly. Additive, unfogged, not tone-mapped; opacity follows `stars`.
 */
export class Aurora {
  private readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const r = RADIUS * 0.9;
    const lo = Math.tan((AURORA_LOW * Math.PI) / 180) * r;
    const hi = Math.tan((AURORA_HIGH * Math.PI) / 180) * r;
    const geom = new THREE.CylinderGeometry(r, r, hi - lo, 96, 1, true, 0, (AURORA_SPAN * Math.PI) / 180);
    geom.translate(0, (hi + lo) / 2, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, toneMapped: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uOpacity;
        varying vec2 vUv;
        float h(float n) { return fract(sin(n) * 43758.5453); }
        float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
        void main() {
          float x = vUv.x, y = vUv.y, t = uTime;
          // The curtain's lower edge folds and drifts.
          float fold = 0.10 * sin(x * 9.0 + t * 0.07) + 0.06 * sin(x * 23.0 - t * 0.11);
          float edge = 0.12 + fold;
          float above = y - edge;
          if (above < -0.03) discard;
          // Soft lower edge: a hard cut reads as a dark mountain range in the sky.
          float lower = smoothstep(-0.03, 0.03, above);
          above = max(above, 0.0);
          // Vertical rays: high-frequency noise across, smeared upward.
          float rays = n1(x * 140.0 + t * 0.6) * 0.6 + n1(x * 47.0 - t * 0.25) * 0.4;
          rays = pow(rays, 2.2);
          // Light lives in the rays (a broad diffuse sheet makes the sky above
          // the edge read as a lighter band); bright low, long fade upward.
          float body = exp(-above * 3.2) * (0.08 + 0.92 * rays) * lower;
          float ends = smoothstep(0.0, 0.3, x) * smoothstep(1.0, 0.7, x);
          float pulse = 0.75 + 0.25 * n1(x * 6.0 + t * 0.05);
          vec3 green = vec3(0.25, 1.0, 0.62), violet = vec3(0.55, 0.3, 0.95);
          vec3 col = mix(green, violet, smoothstep(0.05, 0.6, above));
          float a = body * ends * pulse * uOpacity * ${AURORA_STRENGTH.toFixed(2)};
          gl_FragColor = vec4(col * a, a);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(geom, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }

  /** `azimuthDeg`: centre of the curtain (same convention as sunPosition). */
  update(opacity: number, time: number, azimuthDeg: number, centerX: number, centerZ: number): void {
    this.mat.uniforms.uOpacity.value = opacity;
    this.mat.uniforms.uTime.value = time;
    this.mesh.visible = opacity > 0.001;
    this.mesh.position.set(centerX, 0, centerZ);
    // CylinderGeometry's theta starts at +Z and runs toward +X, matching
    // sunPosition's azimuth (z = cos, x = sin); centre the span on azimuth.
    this.mesh.rotation.y = ((azimuthDeg - AURORA_SPAN / 2) * Math.PI) / 180;
  }
}
