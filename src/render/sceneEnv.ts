import * as THREE from 'three';
import type { BoidsConfig } from '../sim/flock';

export interface SceneEnv {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  resize(w: number, h: number): void;
}

export function createSceneEnv(canvas: HTMLCanvasElement, cfg: BoidsConfig): SceneEnv {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0e1a);
  scene.fog = new THREE.Fog(0x0a0e1a, 400, 1100);

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 5000);
  camera.position.set(cfg.halfX * 0.8, cfg.halfY * 1.5, cfg.halfZ * 2.0);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  scene.add(new THREE.AmbientLight(0x6688aa, 1.2));
  const key = new THREE.DirectionalLight(0xbad4ff, 1.1);
  key.position.set(1, 2, 1);
  scene.add(key);

  // bounds visualization
  const box = new THREE.Box3(
    new THREE.Vector3(-cfg.halfX, -cfg.halfY, -cfg.halfZ),
    new THREE.Vector3(cfg.halfX, cfg.halfY, cfg.halfZ),
  );
  scene.add(new THREE.Box3Helper(box, new THREE.Color(0x1d2b46)));

  return {
    scene, camera, renderer,
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    },
  };
}
