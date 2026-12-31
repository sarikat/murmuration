import { defaultConfig, type BoidsConfig, type Flock } from './sim/flock';
import { FlockManager } from './sim/flockManager';
import { makeInfluence } from './sim/influence';
import { polarization } from './sim/metrics';
import { PlayerBird, defaultPlayerConfig } from './sim/playerBird';
import { Terrain, defaultTerrainConfig, type HeightSampler } from './sim/terrain';
import { REGION_SIZE } from './sim/worldGen';
import { createSceneEnv } from './render/sceneEnv';
import { speedToBlurStrength } from './render/flightFeel';
import { makePose, copyPose, lerpPose } from './render/birdPose';
import { GodCamera } from './camera/godCamera';
import { FlightCamera } from './camera/flightCamera';
import { FlocksRenderer } from './render/flocksRenderer';
import { DistantFlocks } from './render/distantFlocks';
import { PredatorRenderer } from './render/predatorRenderer';
import { PlayerBirdRenderer } from './render/playerBirdRenderer';
import { ModeManager } from './camera/modeManager';
import { PredatorController } from './input/predatorController';
import { FlightController } from './input/flightController';
import { Cockpit } from './ui/cockpit';
import { Intro, isTouchOnly } from './ui/intro';
import { TouchControls } from './ui/touchControls';
import { initialPixelRatio, ResolutionGovernor } from './render/adaptiveResolution';
import { fovForAspect } from './render/viewFov';
import { Ambience } from './audio/ambience';
import { ambientMix, NEAR_RADIUS } from './audio/mix';
import { ChunkManager } from './render/terrain/chunkManager';

// Fly-mode influence tuning: as a predator the player pushes birds away over a
// tighter zone; as a peer it leads them over a wider, gentler one.
const FLY_RADIUS = { predator: 90, peer: 200 } as const;
const FLY_WEIGHT = { predator: 4, peer: 3 } as const; // peer: tuned with the M3 falloff (ADR 0018)

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const cfg: BoidsConfig = { ...defaultConfig };
// Use the default radius as the visible sphere radius so the influence zone is clear.
const influence = makeInfluence({ role: 'predator', active: false });

// One seed describes the whole world: terrain, trees, and flock layout.
// `?seed=N` picks another world — share the URL and the recipient flies the
// same hills and meets the same flocks (generation is stateless, ADR 0012).
const WORLD_SEED = parseSeed(new URLSearchParams(location.search).get('seed'));

/** Integer seeds pass through; any other text hashes to one (so ?seed=heron works). */
function parseSeed(raw: string | null): number {
  if (raw === null || raw === '') return 1;
  if (/^-?\d+$/.test(raw)) return Number(raw) | 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) { h ^= raw.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h | 0;
}
const terrain = new Terrain({ seed: WORLD_SEED, ...defaultTerrainConfig });
const manager = new FlockManager(cfg, terrain, WORLD_SEED);

// Floating origin: absolute world coords of the render origin, always a
// multiple of REGION_SIZE. absolute = render + worldOrigin. All seeding/height
// lookups happen in absolute float64 coords (exact), so rebasing can never
// change what the world contains — only where it is drawn.
const worldOrigin = { x: 0, z: 0 };
// The player bird samples the ground in RENDER space; this adapter re-anchors
// the pure terrain to the current origin.
const renderGround: HeightSampler = {
  heightAt: (x, z) => terrain.heightAt(x + worldOrigin.x, z + worldOrigin.z),
};

// Phones and tablets (no mouse at all) get on-screen touch controls, a lower
// starting resolution, and no pointer lock (ADR 0023).
const TOUCH = isTouchOnly();
const governor = new ResolutionGovernor(initialPixelRatio(window.devicePixelRatio, TOUCH));
const env = createSceneEnv(canvas, governor.ratio);
const chunks = new ChunkManager(env.scene, terrain, WORLD_SEED);
const god = new GodCamera(env.camera, canvas);
// `?chase=N`: chase-camera distance (default 42). Capture/inspection only —
// the bird is small at the real framing, so close-ups need this.
const chaseParam = Number(new URLSearchParams(location.search).get('chase'));
const flightCamera = Number.isFinite(chaseParam) && chaseParam > 0
  ? new FlightCamera(env.camera, chaseParam, chaseParam * 0.36)
  : new FlightCamera(env.camera);
const flocksR = new FlocksRenderer(env.scene);
const distantR = new DistantFlocks(env.scene);
const predR = new PredatorRenderer(env.scene, influence.radius);
const playerBird = new PlayerBird(defaultPlayerConfig, {}, renderGround);
const playerBirdRenderer = new PlayerBirdRenderer(env.scene);
// Render interpolation: the bird's pose at the previous fixed step, and the
// blended pose actually drawn this frame (see render/birdPose.ts).
const prevPose = makePose(playerBird);
const drawPose = makePose(playerBird);
playerBirdRenderer.setVisible(false);

// Pointer lock only in fly mode (modeManager is declared below; read lazily).
const flightController = new FlightController(canvas, undefined, () => modeManager.mode === 'fly' && !TOUCH);

// God↔Fly switch. On mode change, hand off camera/controls and influence ownership.
const modeManager = new ModeManager((m) => {
  intro?.setMode(m);
  touchUI?.setMode(m, intro?.hasFlown ?? false);
  if (m === 'fly') {
    playerBirdRenderer.setVisible(true);
    god.controls.enabled = false;
    influence.active = true;
  } else {
    playerBirdRenderer.setVisible(false);
    god.controls.enabled = true;
    // Orbit where the player was, so god mode stays anchored to the journey.
    god.controls.target.set(playerBird.pos.x, playerBird.pos.y, playerBird.pos.z);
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
new PredatorController(canvas, env.camera, influence, () => god.controls.target.y, () => modeManager.mode === 'god');
const cockpit = new Cockpit(cfg, influence);
// The public title card. Its Fly button is a user gesture, so it can take the
// pointer lock in the same click (browsers refuse it otherwise).
const intro: Intro | undefined = new Intro(startFlying);

/** Fly button (card or chip). Desktop takes the pointer; phones go fullscreen
 *  where the browser allows it (Android; iPhone Safari has no element fullscreen). */
function startFlying(): void {
  modeManager.set('fly');
  if (!TOUCH) { canvas.requestPointerLock?.(); return; }
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
  }
}

// Ambient sound starts on the first gesture (browser autoplay policy).
const ambience = new Ambience();
const startAudio = () => ambience.start();
window.addEventListener('pointerdown', startAudio);
window.addEventListener('touchend', startAudio); // iOS unlocks audio on touchend
window.addEventListener('keydown', startAudio);

const touchUI: TouchControls | undefined = TOUCH ? new TouchControls({
  flight: flightController,
  fly: startFlying,
  land: () => modeManager.set('god'),
  cycleMood: () => env.environment.cycleMood(),
  toggleSound: () => { ambience.start(); return ambience.toggleMute(); },
}) : undefined;

window.addEventListener('keydown', (e) => {
  if (e.key === 'n' || e.key === 'N') ambience.toggleMute();
  else if (e.key === 'f' || e.key === 'F') modeManager.set('fly');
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

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  env.camera.fov = fovForAspect(w / h); // upright phones see wider (render/viewFov.ts)
  env.resize(w, h);
  playerBirdRenderer.setViewport(window.innerHeight * env.renderer.getPixelRatio(), env.camera.fov);
}
window.addEventListener('resize', resize);
resize();

/** The sim/streaming center: the player in fly mode, the orbit target otherwise. */
function followPos(): { x: number; y: number; z: number } {
  return modeManager.mode === 'fly' ? playerBird.pos : god.controls.target;
}

// Optional `?fly=1`: start in fly mode. Headless capture cannot press F, and
// the player bird is hidden in God mode, so without this a screenshot of the
// bird is impossible. Same purpose as `?warmup=N` below.
if (new URLSearchParams(location.search).get('fly') === '1') { modeManager.set('fly'); flightCamera.snapNext(); }
// Optional `?flywarm=N` (with ?fly=1): pre-fly the player N steps along a
// gentle banking path, so a capture shows the streamers' trailing shape.
const flywarm = parseInt(new URLSearchParams(location.search).get('flywarm') ?? '0', 10) || 0;
for (let s = 0; s < flywarm; s++) {
  playerBird.step(1 / 60, { yaw: 0.35, pitch: 0, throttle: 0, flap: false });
  copyPose(prevPose, playerBird);
  playerBirdRenderer.update(playerBird, env.environment.mood.wraithRim);
}
// The dev HUD starts hidden for the public (` toggles it). `?hud=1` shows it
// on load; `?intro=0` hides the title card (captures).
if (new URLSearchParams(location.search).get('hud') === '1') {
  const hud = document.getElementById('hud');
  if (hud) hud.style.display = '';
}
if (new URLSearchParams(location.search).get('intro') === '0') {
  for (const id of ['intro', 'home', 'hint']) document.getElementById(id)?.classList.add('is-hidden');
}
// Optional `?mood=N`: start on mood N with no crossfade, so headless capture
// (which only gets a few frames) sees the real mood, not a mid-fade blend.
const moodParam = new URLSearchParams(location.search).get('mood');
if (moodParam !== null) env.environment.jumpTo(parseInt(moodParam, 10) || 0);

// Optional warmup: advance the sim N steps before the first render (for screenshots).
const warmup = parseInt(new URLSearchParams(location.search).get('warmup') ?? '0', 10);
for (let s = 0; s < warmup; s++) manager.update(1 / 60, followPos(), influence);

// Rebase when the follow point strays this far from the render origin. At
// 150 u/s that's ~2 min of flight; Float32 jitter starts near ~100k, so this
// keeps a wide safety margin while rebasing rarely.
const REBASE_LIMIT = 16000;
let rebaseAt = performance.now();

/** Shift the render frame by a REGION_SIZE multiple so coords stay small. */
function maybeRebase(): void {
  const f = followPos();
  const dx = Math.abs(f.x) > REBASE_LIMIT ? Math.round(f.x / REGION_SIZE) * REGION_SIZE : 0;
  const dz = Math.abs(f.z) > REBASE_LIMIT ? Math.round(f.z / REGION_SIZE) * REGION_SIZE : 0;
  if (dx === 0 && dz === 0) return;
  worldOrigin.x += dx;
  worldOrigin.z += dz;
  playerBird.pos.x -= dx;
  playerBird.pos.z -= dz;
  prevPose.pos.x -= dx;
  prevPose.pos.z -= dz;
  // In fly mode influence.pos aliases playerBird.pos — don't shift it twice.
  if (influence.pos !== playerBird.pos) { influence.pos.x -= dx; influence.pos.z -= dz; }
  manager.applyOffset(dx, dz);
  chunks.applyOffset(dx, dz);
  env.environment.applyOffset(dx, dz);
  env.camera.position.x -= dx;
  env.camera.position.z -= dz;
  god.controls.target.x -= dx;
  god.controls.target.z -= dz;
  distantR.invalidate(); // cached shimmer homes are in the old frame
  playerBirdRenderer.applyOffset(dx, dz); // streamers + smoke motes are world-space
}

const DT = 1 / 60;
let last = performance.now();
let acc = 0;
let frames = 0;
let fpsAt = last;
// Alternate NND sampling: compute over first 400 birds to keep it cheap (~2 Hz, O(400^2)).
let nndCache = 0;
let audioAt = 0;

function frame(now: number) {
  const frameDt = Math.min(0.1, (now - last) / 1000);
  acc += frameDt;
  last = now;
  while (acc >= DT) {
    if (modeManager.mode === 'fly') {
      const c = flightController.sample();
      copyPose(prevPose, playerBird);
      playerBird.step(DT, c);
      // The player bird governs the influence each fixed step (before the flocks read it).
      influence.active = true;
      influence.role = flightController.role;
      influence.pos = playerBird.pos;
      influence.vel = playerBird.vel;
      influence.radius = FLY_RADIUS[flightController.role];
      influence.weight = FLY_WEIGHT[flightController.role];
      manager.update(DT, playerBird.pos, influence);
    } else {
      copyPose(prevPose, playerBird); // bird is parked in God; keep prev in sync
      manager.update(DT, followPos(), influence);
    }
    acc -= DT;
  }
  // Floating-origin check ~1/s (sub-millisecond when it fires).
  if (now - rebaseAt >= 1000) { rebaseAt = now; maybeRebase(); }
  // How far this display frame sits between the last two fixed steps.
  const alpha = acc / DT;
  flocksR.update(manager, alpha, now / 1000);
  lerpPose(drawPose, prevPose, playerBird, alpha);
  if (modeManager.mode === 'fly') {
    // In fly mode the influence rides the player bird; don't draw the red
    // predator sphere on top of them (it's the God-mode drag cursor).
    predR.setVisible(false);
    const lk = flightController.look;
    flightCamera.update(drawPose, frameDt, lk.yaw, lk.pitch);
    playerBirdRenderer.update(drawPose, env.environment.mood.wraithRim);
  } else {
    predR.update(influence);
    god.update();
  }
  // Terrain and clouds stream around the follow point; haze hides the churn.
  const follow = followPos();
  env.environment.update(DT, follow.x, follow.z);
  chunks.update(follow.x, follow.z);
  chunks.setColors(env.environment.mood.terrain.color, env.environment.mood.trees.color);
  flocksR.setTint(env.environment.mood.flockTint);
  distantR.update(manager, follow, env.camera.position, now / 1000, now, env.environment.mood.flockTint, env.renderer.getPixelRatio());
  env.setBlur(
    modeManager.mode === 'fly'
      ? speedToBlurStrength(playerBird.speed, defaultPlayerConfig.cruiseSpeed, defaultPlayerConfig.maxSpeed)
      : 0,
  );
  env.composer.render();

  frames++;
  if (now - fpsAt >= 500) {
    const span = (now - fpsAt) / 1000;
    const fps = Math.round((frames * 1000) / (now - fpsAt));
    frames = 0;
    fpsAt = now;
    // Metrics track the flock nearest the follow point (the one you're with).
    const nearest = manager.nearestTo(follow);
    nndCache = nearest ? nndSubset(nearest, Math.min(400, nearest.count)) : 0;
    // Adaptive resolution: skip the first seconds (shader compiles) and any
    // span the tab spent hidden (rAF pauses, which reads as a long slow frame).
    if (now > 4000 && span < 1.5) {
      const r = governor.sample(fps, span);
      if (r !== null) { env.setPixelRatio(r); resize(); }
    }
    cockpit.showMetrics(nearest ? polarization(nearest) : 0, nndCache, fps, manager.totalBirds(), manager.active.size);
  }
  if (now - audioAt >= 100) { // ~10 Hz is plenty for ambience
    audioAt = now;
    const ear = modeManager.mode === 'fly' ? playerBird.pos : env.camera.position;
    ambience.apply(ambientMix({
      mode: modeManager.mode, speed: playerBird.speed,
      minSpeed: defaultPlayerConfig.minSpeed, maxSpeed: defaultPlayerConfig.maxSpeed,
      nearBirds: birdsNear(ear, NEAR_RADIUS),
    }));
  }
  cockpit.showFlight(modeManager.mode, flightController.role, playerBird.speed);
  cockpit.showSolidity(modeManager.mode, playerBirdRenderer.solidity);
  cockpit.showMood(env.environment.moodName);
  touchUI?.showMood(env.environment.moodName);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/** Birds (across active flocks) within r of p — drives the flock whoosh. */
function birdsNear(p: { x: number; y: number; z: number }, r: number): number {
  const r2 = r * r;
  let n = 0;
  for (const f of manager.active.values()) {
    for (let i = 0; i < f.count; i++) {
      const dx = f.posX[i] - p.x, dy = f.posY[i] - p.y, dz = f.posZ[i] - p.z;
      if (dx * dx + dy * dy + dz * dz < r2) n++;
    }
  }
  return n;
}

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
