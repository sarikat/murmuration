// src/render/radialBlurPass.ts
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Peripheral radial blur: samples toward screen centre, with offset growing from
 * 0 at the centre to a maximum at the edges, scaled by `strength` (0..1). A cheap
 * 6-tap — at strength 0 it samples the same texel 6× (a no-op image). Drive
 * `strength` from the player's speed each frame.
 */
export function createRadialBlurPass(): ShaderPass {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      strength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float strength;
      varying vec2 vUv;
      void main() {
        vec2 dir = vUv - vec2(0.5);       // vector from centre
        float amt = strength * length(dir) * 0.35; // 0 at centre, grows to edges
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 6; i++) {
          float t = float(i) / 5.0;        // 0..1
          sum += texture2D(tDiffuse, vUv - dir * amt * t);
        }
        gl_FragColor = sum / 6.0;
      }
    `,
  });
}
