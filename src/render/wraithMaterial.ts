// src/render/wraithMaterial.ts
import * as THREE from 'three';
import { frayWeight, type FrayPart } from './wraith';

/** Width of the glowing band before the discard threshold. Wider reads softer
 *  and blooms more; narrower reads like a sharper tear. */
const EDGE_WIDTH = 0.08; // the Shroud (ADR 0021): a thin hairline, not a burning band — wide edges read as embers/decay
/** Object-space frequency of the dissolve noise — how coarse the tatters are.
 *  At 3.5 a wing panel got ~6 noise cells, i.e. 2-3px tatters at the chase
 *  camera's framing: sub-perceptual. Lower means fewer, bigger, readable ones. */
const NOISE_SCALE = 2.0;
/** How fast the dissolve edge crawls (Hz-ish; deliberately slow and uneasy). */
const NOISE_DRIFT = 0.08;
/** Fresnel falloff exponent for the rim. Higher = tighter to the silhouette;
 *  at 3.0 the rim was a hairline on a ~65px bird and carried no mood colour. */
const RIM_POWER = 3.5; // the chase camera sees the flat cloak-blades at ~20° grazing; a soft falloff lit the whole surface

export interface WraithUniforms {
  uDissolve: { value: number };
  uRimIntensity: { value: number };
  uRimColor: { value: THREE.Color };
  uTime: { value: number };
}

/**
 * Write the `aFray` attribute (0..1, where this vertex sits on the
 * body-to-wingtip gradient) onto a geometry. Must be called before the geometry
 * is first rendered. Reads the geometry's own local coordinates, so it must be
 * called on the un-transformed shape.
 */
export function setFrayAttribute(geom: THREE.BufferGeometry, part: FrayPart): void {
  const pos = geom.getAttribute('position');
  const fray = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    fray[i] = frayWeight(part, pos.getX(i), pos.getZ(i));
  }
  geom.setAttribute('aFray', new THREE.BufferAttribute(fray, 1));
}

/**
 * A MeshStandardMaterial with the wraith dissolve + rim spliced into its
 * shader. Keeps three's fog, lighting and tone mapping intact.
 *
 * Returns the material and its uniforms — the caller writes the uniforms every
 * frame from `wraithVisuals()`.
 */
export function createWraithMaterial(opts: {
  color: number; emissive: number; doubleSide: boolean;
}): { material: THREE.MeshStandardMaterial; uniforms: WraithUniforms } {
  const uniforms: WraithUniforms = {
    uDissolve: { value: 0 },
    uRimIntensity: { value: 0 },
    uRimColor: { value: new THREE.Color(0xffffff) },
    uTime: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: opts.color,
    emissive: opts.emissive,
    emissiveIntensity: 0.6,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDissolve = uniforms.uDissolve;
    shader.uniforms.uRimIntensity = uniforms.uRimIntensity;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uTime = uniforms.uTime;

    // --- vertex: carry aFray and the object-space position to the fragment ---
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aFray;
         varying float vFray;
         varying vec3 vObjPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vFray = aFray;
         vObjPos = position;`
      );

    // --- fragment: dissolve (discard + hot edge) and the fresnel rim ---
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uDissolve;
         uniform float uRimIntensity;
         uniform vec3 uRimColor;
         uniform float uTime;
         varying float vFray;
         varying vec3 vObjPos;

         float wraithHash(vec3 p) {
           p = fract(p * 0.1031);
           p += dot(p, p.yzx + 33.33);
           return fract((p.x + p.y) * p.z);
         }

         float wraithNoise(vec3 p) {
           vec3 i = floor(p);
           vec3 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           float n000 = wraithHash(i);
           float n100 = wraithHash(i + vec3(1.0, 0.0, 0.0));
           float n010 = wraithHash(i + vec3(0.0, 1.0, 0.0));
           float n110 = wraithHash(i + vec3(1.0, 1.0, 0.0));
           float n001 = wraithHash(i + vec3(0.0, 0.0, 1.0));
           float n101 = wraithHash(i + vec3(1.0, 0.0, 1.0));
           float n011 = wraithHash(i + vec3(0.0, 1.0, 1.0));
           float n111 = wraithHash(i + vec3(1.0, 1.0, 1.0));
           return mix(
             mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
             mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
             f.z);
         }

         /** How far the erosion front has advanced at this fragment.
          *  The front sweeps inboard from the wingtips as uDissolve grows;
          *  where aFray <= 1 - uDissolve nothing erodes at all. */
         float wraithErosion() {
           return max(0.0, vFray - (1.0 - uDissolve));
         }`
      )
      // Discard as early as possible — before any lighting work is done.
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
         float wErosion = wraithErosion();
         // Object-space sampling: the pattern is locked to the bird, so it does
         // not swim across the surface as the bird flies.
         float wNoise = wraithNoise(vObjPos * ${NOISE_SCALE.toFixed(2)} + vec3(0.0, uTime * ${NOISE_DRIFT.toFixed(3)}, 0.0));
         if (wNoise < wErosion) discard;`
      )
      // Rim + burning edge, added to the lit result just before output.
      .replace(
        '#include <opaque_fragment>',
        `{
           vec3 wV = normalize(vViewPosition);
           float wFresnel = pow(1.0 - clamp(dot(normalize(normal), wV), 0.0, 1.0), ${RIM_POWER.toFixed(1)});
           outgoingLight += uRimColor * wFresnel * uRimIntensity;
           // The band just inside the discard threshold burns — this both hides
           // discard aliasing and feeds the bloom composer.
           float wEdge = 1.0 - smoothstep(wErosion, wErosion + ${EDGE_WIDTH.toFixed(2)}, wNoise);
           outgoingLight += uRimColor * wEdge * step(0.001, wErosion) * 0.55;
         }
         #include <opaque_fragment>`
      );
  };

  // Materials that differ only by onBeforeCompile source must not share a
  // cached program. Three keys the cache on this.
  material.customProgramCacheKey = () => 'wraith';

  return { material, uniforms };
}
