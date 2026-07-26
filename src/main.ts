import { Flock, defaultConfig, type BoidsConfig } from './sim/boids';
import { polarization } from './sim/metrics';
import { FlockRenderer } from './render/renderer';

const canvas = document.getElementById('scene') as HTMLCanvasElement;

const cfg: BoidsConfig = {
  ...defaultConfig,
  width: window.innerWidth,
  height: window.innerHeight,
  count: 900,
};

let flock = new Flock(cfg);
const renderer = new FlockRenderer(canvas, flock);
renderer.setBounds(window.innerWidth, window.innerHeight);

// Optional warmup: pre-step the sim before first paint. Handy for capturing a
// reproducible, already-organized frame (e.g. ?warmup=2000 for screenshots).
const warmup = parseInt(new URLSearchParams(location.search).get('warmup') ?? '0', 10);
for (let s = 0; s < warmup; s++) flock.step(1 / 60);

// --- Fixed-timestep loop: sim advances in constant DT steps regardless of
// render framerate. This decouples simulation from rendering and keeps runs
// reproducible (the same idea the tests rely on).
const DT = 1 / 60;
let last = performance.now();
let acc = 0;

let frames = 0;
let fpsAt = last;
let fps = 0;

const polEl = document.getElementById('pol')!;
const fpsEl = document.getElementById('fps')!;
const countEl = document.getElementById('count')!;
countEl.textContent = String(flock.count);

function frame(now: number): void {
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= DT) {
    flock.step(DT);
    acc -= DT;
  }
  renderer.render(flock);

  frames++;
  if (now - fpsAt >= 500) {
    fps = Math.round((frames * 1000) / (now - fpsAt));
    frames = 0;
    fpsAt = now;
    fpsEl.textContent = String(fps);
    polEl.textContent = polarization(flock).toFixed(3);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// --- Live parameter tuning: mutate cfg in place; the sim reads it each step.
function bindSlider(id: keyof BoidsConfig): void {
  const input = document.getElementById(id) as HTMLInputElement | null;
  const label = document.getElementById(`${id}-val`);
  if (!input) return;
  const sync = () => {
    (cfg[id] as number) = parseFloat(input.value);
    if (label) label.textContent = input.value;
  };
  input.addEventListener('input', sync);
  sync();
}
(['separationWeight', 'alignmentWeight', 'cohesionWeight', 'maxSpeed', 'perceptionRadius'] as const).forEach(
  bindSlider,
);

document.getElementById('reseed')!.addEventListener('click', () => {
  cfg.seed = (Math.random() * 1e9) | 0;
  flock = new Flock(cfg);
});

window.addEventListener('resize', () => {
  cfg.width = window.innerWidth;
  cfg.height = window.innerHeight;
  renderer.setBounds(window.innerWidth, window.innerHeight);
});
