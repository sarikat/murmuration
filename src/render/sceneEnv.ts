// src/render/sceneEnv.ts
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { BoidsConfig } from '../sim/flock';
import { Environment } from './environment/environment';
import { createRadialBlurPass } from './radialBlurPass';

export interface SceneEnv {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  environment: Environment;
  resize(w: number, h: number): void;
  setBlur(strength: number): void;
}

export function createSceneEnv(canvas: HTMLCanvasElement, cfg: BoidsConfig): SceneEnv {
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 800000);
  camera.position.set(0, cfg.halfY * 1.5, cfg.halfZ * 2.0);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // filmic response for the sky HDR range
  renderer.toneMappingExposure = 0.42; // pulled back so bright moods don't blow out (calm, not glary)

  // The environment owns sky, clouds, fog, and lights (mood-driven).
  const environment = new Environment(scene, cfg.halfX, cfg.halfY, cfg.halfZ);

  // Keep a faint ground grid + bounds for orientation while flying.
  const grid = new THREE.GridHelper(cfg.halfX * 3, 30, 0x54709c, 0x2a3a58);
  grid.position.y = -cfg.halfY;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.35;
  scene.add(grid);
  const box = new THREE.Box3(
    new THREE.Vector3(-cfg.halfX, -cfg.halfY, -cfg.halfZ),
    new THREE.Vector3(cfg.halfX, cfg.halfY, cfg.halfZ),
  );
  scene.add(new THREE.Box3Helper(box, new THREE.Color(0x3f5f96)));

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
  };
}
