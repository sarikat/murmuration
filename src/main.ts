import { Flock, defaultConfig, type BoidsConfig } from './sim/flock';
import { makeInfluence } from './sim/influence';
import { polarization } from './sim/metrics';
import { PlayerBird, defaultPlayerConfig } from './sim/playerBird';
import { createSceneEnv } from './render/sceneEnv';
import { speedToBlurStrength } from './render/flightFeel';
import { GodCamera } from './camera/godCamera';
import { FlightCamera } from './camera/flightCamera';
import { FlockRenderer } from './render/flockRenderer';
import { PredatorRenderer } from './render/predatorRenderer';
import { PlayerBirdRenderer } from './render/playerBirdRenderer';
import { ModeManager } from './camera/modeManager';
import { PredatorController } from './input/predatorController';
import { FlightController } from './input/flightController';
import { Cockpit } from './ui/cockpit';

// Fly-mode influence tuning: as a predator the player pushes birds away over a
// tighter zone; as a peer it leads them over a wider, gentler one.
const FLY_RADIUS = { predator: 90, peer: 200 } as const;
const FLY_WEIGHT = { predator: 4, peer: 2.5 } as const;

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const cfg: BoidsConfig = { ...defaultConfig };
const flock = new Flock(cfg);
// Use the default radius as the visible sphere radius so the influence zone is clear.
const influence = makeInfluence({ role: 'predator', active: false });

const env = createSceneEnv(canvas, cfg);
const god = new GodCamera(env.camera, canvas);
const flightCamera = new FlightCamera(env.camera);
const flockR = new FlockRenderer(env.scene, cfg.count);
const predR = new PredatorRenderer(env.scene, influence.radius);
const playerBird = new PlayerBird(defaultPlayerConfig);
const playerBirdRenderer = new PlayerBirdRenderer(env.scene);
playerBirdRenderer.setVisible(false);

const flightController = new FlightController(canvas);

// God↔Fly switch. On mode change, hand off camera/controls and influence ownership.
const modeManager = new ModeManager((m) => {
  if (m === 'fly') {
    playerBirdRenderer.setVisible(true);
    god.controls.enabled = false;
    influence.active = true;
  } else {
    playerBirdRenderer.setVisible(false);
    god.controls.enabled = true;
    // Restore God-mode influence exactly as M1: inactive until the drag controller re-arms it.
    // Reset pos/vel to fresh objects so we no longer alias the player bird's vectors
    // (fly mode assigns influence.pos = playerBird.pos by reference).
    influence.active = false;
    influence.role = 'predator';
    influence.pos = { x: 0, y: 0, z: 0 };
    influence.vel = { x: 0, y: 0, z: 0 };
  }
});

// The predator drag controls are inert in fly mode (the player bird owns the influence there).
new PredatorController(canvas, env.camera, influence, cfg.halfY, () => modeManager.mode === 'god');
const cockpit = new Cockpit(cfg, influence);

window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') modeManager.set('fly');
  else if (e.key === 'Escape') modeManager.set('god');
  else if (e.key === 'm' || e.key === 'M') env.environment.cycleMood();
  else if (e.code === 'Backquote') { // ` / ~ toggles the dev HUD for a clean view
    const hud = document.getElementById('hud');
    if (hud) hud.style.display = hud.style.display === 'none' ? '' : 'none';
  }
});
// Losing pointer lock (e.g. browser Esc) drops back to God mode.
document.addEventListener('pointerlockchange', () => {
  if (!flightController.isLocked && modeManager.mode === 'fly') modeManager.set('god');
});

function resize() { env.resize(window.innerWidth, window.innerHeight); }
window.addEventListener('resize', resize);
resize();

// Optional warmup: advance the sim N steps before the first render (for screenshots).
const warmup = parseInt(new URLSearchParams(location.search).get('warmup') ?? '0', 10);
for (let s = 0; s < warmup; s++) flock.step(1 / 60, influence);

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
  while (acc >= DT) {
    if (modeManager.mode === 'fly') {
      const c = flightController.sample();
      playerBird.step(DT, c);
      // The player bird governs the influence each fixed step (before flock.step reads it).
      influence.active = true;
      influence.role = flightController.role;
      influence.pos = playerBird.pos;
      influence.vel = playerBird.vel;
      influence.radius = FLY_RADIUS[flightController.role];
      influence.weight = FLY_WEIGHT[flightController.role];
      flock.step(DT, influence);
      const lk = flightController.look;
      flightCamera.update(playerBird, DT, lk.yaw, lk.pitch);
    } else {
      flock.step(DT, influence);
    }
    acc -= DT;
  }
  flockR.update(flock);
  if (modeManager.mode === 'fly') {
    // In fly mode the influence rides the player bird; don't draw the red
    // predator sphere on top of them (it's the God-mode drag cursor).
    predR.setVisible(false);
    playerBirdRenderer.update(playerBird);
  } else {
    predR.update(influence);
    god.update();
  }
  env.environment.update(DT);
  flockR.setTint(env.environment.mood.flockTint);
  env.setBlur(
    modeManager.mode === 'fly'
      ? speedToBlurStrength(playerBird.speed, defaultPlayerConfig.cruiseSpeed, defaultPlayerConfig.maxSpeed)
      : 0,
  );
  env.composer.render();

  frames++;
  if (now - fpsAt >= 500) {
    const fps = Math.round((frames * 1000) / (now - fpsAt));
    frames = 0;
    fpsAt = now;
    // Sample NND over first 400 birds (O(160k) — fast enough at ~2 Hz).
    nndCache = nndSubset(flock, Math.min(400, flock.count));
    cockpit.showMetrics(polarization(flock), nndCache, fps);
  }
  cockpit.showFlight(modeManager.mode, flightController.role, playerBird.speed);
  cockpit.showMood(env.environment.moodName);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/** O(n^2) NND over a subset of the flock for the live HUD. */
function nndSubset(f: Flock, limit: number): number {
  if (limit < 2) return 0;
  // Inline nearest-neighbor distance over the first `limit` birds (kept cheap).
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
