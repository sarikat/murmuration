import { Flock, defaultConfig, type BoidsConfig } from './sim/flock';
import { makePredator } from './sim/predator';
import { polarization, meanNearestNeighborDistance } from './sim/metrics';
import { createSceneEnv } from './render/sceneEnv';
import { GodCamera } from './camera/godCamera';
import { FlockRenderer } from './render/flockRenderer';
import { PredatorRenderer } from './render/predatorRenderer';
import { ModeManager } from './camera/modeManager';
import { PredatorController } from './input/predatorController';
import { Cockpit } from './ui/cockpit';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const cfg: BoidsConfig = { ...defaultConfig };
const flock = new Flock(cfg);
// Use the default fearRadius as the visible sphere radius so the influence zone is clear.
const predator = makePredator({ active: false });

const env = createSceneEnv(canvas, cfg);
const god = new GodCamera(env.camera, canvas);
const flockR = new FlockRenderer(env.scene, cfg.count);
const predR = new PredatorRenderer(env.scene, predator.fearRadius);
new PredatorController(canvas, env.camera, predator, cfg.halfY);
const cockpit = new Cockpit(cfg, predator);

// Minimal ModeManager wiring: 'h' key attempts hawk mode (logs stub message).
const modes = new ModeManager((m) => { console.info('Mode changed to', m); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') modes.set('hawk');
});

function resize() { env.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

// Optional warmup: advance the sim N steps before the first render (for screenshots).
const warmup = parseInt(new URLSearchParams(location.search).get('warmup') ?? '0', 10);
for (let s = 0; s < warmup; s++) flock.step(1 / 60, predator);

const DT = 1 / 60;
let last = performance.now();
let acc = 0;
let frames = 0;
let fpsAt = last;
// Alternate NND sampling: compute over first 400 birds to keep it cheap (~2 Hz, O(400^2)).
let nndCache = 0;

function frame(now: number) {
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= DT) { flock.step(DT, predator); acc -= DT; }
  flockR.update(flock);
  predR.update(predator);
  god.update();
  env.renderer.render(env.scene, env.camera);

  frames++;
  if (now - fpsAt >= 500) {
    const fps = Math.round((frames * 1000) / (now - fpsAt));
    frames = 0;
    fpsAt = now;
    // Sample NND over first 400 birds (O(160k) — fast enough at ~2 Hz).
    nndCache = nndSubset(flock, Math.min(400, flock.count));
    cockpit.showMetrics(polarization(flock), nndCache, fps);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/** O(n^2) NND over a subset of the flock for the live HUD. */
function nndSubset(f: Flock, limit: number): number {
  if (limit < 2) return 0;
  // Temporarily override count so meanNearestNeighborDistance only sees `limit` birds.
  // We avoid modifying the flock; instead inline the computation.
  let total = 0;
  for (let i = 0; i < limit; i++) {
    let best = Infinity;
    for (let j = 0; j < limit; j++) {
      if (i === j) continue;
      const dx = f.posX[j] - f.posX[i];
      const dy = f.posY[j] - f.posY[i];
      const dz = f.posZ[j] - f.posZ[i];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) best = d2;
    }
    total += Math.sqrt(best);
  }
  return total / limit;
}

// Suppress unused import warning: meanNearestNeighborDistance is available for full-flock use.
void meanNearestNeighborDistance;
