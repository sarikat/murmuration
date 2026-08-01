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
  // Fog fades distant birds/grid into the horizon colour for depth. End pushed
  // out so the far wall of the (440-wide) volume stays legible while flying.
  scene.fog = new THREE.Fog(0x0b1020, 500, 2200);

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 8000);
  camera.position.set(0, cfg.halfY * 1.5, cfg.halfZ * 2.0);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // World-fixed gradient sky (a big back-side sphere). Being world-fixed — not a
  // flat screen background — it gives a real up/down + heading reference when you
  // look around in flight.
  scene.add(makeSky());

  // Lighting: a hemisphere (sky above / ground below) reads volume orientation,
  // plus a key light for form.
  scene.add(new THREE.HemisphereLight(0x9fc4ff, 0x0a0d16, 1.0));
  scene.add(new THREE.AmbientLight(0x38507a, 0.5));
  const key = new THREE.DirectionalLight(0xdfeaff, 1.0);
  key.position.set(1, 2, 1);
  scene.add(key);

  // Ground grid at the floor of the volume — the single strongest orientation cue.
  const grid = new THREE.GridHelper(cfg.halfX * 3, 30, 0x4a6da8, 0x24345a);
  grid.position.y = -cfg.halfY;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.6;
  scene.add(grid);

  // Brighter bounding box so the walls are visible while flying inside them.
  const box = new THREE.Box3(
    new THREE.Vector3(-cfg.halfX, -cfg.halfY, -cfg.halfZ),
    new THREE.Vector3(cfg.halfX, cfg.halfY, cfg.halfZ),
  );
  scene.add(new THREE.Box3Helper(box, new THREE.Color(0x3f5f96)));

  return {
    scene, camera, renderer,
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    },
  };
}

// A large back-side sphere shaded with a vertical gradient (zenith → horizon →
// nadir), unaffected by fog, so the sky stays a stable orientation reference.
function makeSky(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(4000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(0x1b2f57) },
      horizon: { value: new THREE.Color(0x0b1020) },
      nadir: { value: new THREE.Color(0x05070d) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 nadir;
      varying vec3 vDir;
      void main() {
        float h = vDir.y; // -1 (down) .. +1 (up)
        vec3 col = h > 0.0 ? mix(horizon, zenith, pow(h, 0.7))
                           : mix(horizon, nadir, pow(-h, 0.7));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}
