// src/render/sceneEnv.ts
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Environment } from './environment/environment';
import { createRadialBlurPass } from './radialBlurPass';

// Initial god-camera vantage and the cloud-field extents. The world itself is
// infinite; these only shape the first view and the decorative cloud volume.
const START_EYE = { x: 0, y: 195, z: 440 };
const CLOUD_HALF = { x: 220, y: 130, z: 220 };

export interface SceneEnv {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  environment: Environment;
  resize(w: number, h: number): void;
  setBlur(strength: number): void;
  /** Change render resolution (adaptive resolution, ADR 0023); call resize() after. */
  setPixelRatio(r: number): void;
}

/** `pixelRatio`: starting render resolution (see render/adaptiveResolution.ts). */
export function createSceneEnv(canvas: HTMLCanvasElement, pixelRatio = Math.min(window.devicePixelRatio, 2)): SceneEnv {
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 800000);
  camera.position.set(START_EYE.x, START_EYE.y, START_EYE.z);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // filmic response for the sky HDR range
  renderer.toneMappingExposure = 0.42; // pulled back so bright moods don't blow out (calm, not glary)

  // The environment owns sky, clouds, fog, and lights (mood-driven).
  const environment = new Environment(scene, CLOUD_HALF.x, CLOUD_HALF.y, CLOUD_HALF.z);
  environment.pixelRatio = renderer.getPixelRatio();

  // Bloom composer for the soft sun/atmosphere glow.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Soft glow: a light strength + tight radius + high threshold so only the sun
  // gets a gentle halo — not a big blown-out disc washing over the sky.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.4, 0.95); // strength, radius, threshold
  composer.addPass(bloom);

  const radialBlur = createRadialBlurPass();
  composer.addPass(radialBlur);

  return {
    scene, camera, renderer, composer, environment,
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      bloom.setSize(w, h);
    },
    setBlur(strength) { radialBlur.uniforms.strength.value = strength; },
    setPixelRatio(r) {
      renderer.setPixelRatio(r);
      composer.setPixelRatio(r);
      environment.pixelRatio = r;
    },
  };
}
