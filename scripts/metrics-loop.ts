// Headless parameter sweep over the pure sim. Runs the peer scenario
// (src/sim/peerScenario.ts) for each config and prints a ranked table.
//
//   npm run metrics-loop                # sweep the peer knobs
//   npm run metrics-loop -- --baseline  # just the current defaults
//
// Deterministic: identical output on every machine and every run.
import { defaultConfig, type BoidsConfig } from '../src/sim/flock';
import { runPeerScenario, type PeerScenarioResult } from '../src/sim/peerScenario';

/** Higher is better. Rewards leading and keeping the flock with you; punishes
 *  collapse, crowding onto the avatar, and the flock coming apart. (No
 *  "too aligned" penalty: following a straight leader IS ~0.998 polarized.) */
export function score(r: PeerScenarioResult): number {
  const collapse = Math.max(0, 0.85 - r.nndRatio) * 4;           // spacing below 85% of baseline
  const crowd = Math.max(0, r.crowdRatio - 1.5);                  // denser than the flock's own norm on the avatar
  const chaos = Math.max(0, r.basePolarization - r.polarization - 0.03) * 8; // or came apart
  return r.heading + 0.5 * r.retained - collapse - crowd - chaos;
}

/** BoidsConfig fields, plus `weight` = the peer influence weight (main.ts FLY_WEIGHT.peer). */
type Knobs = Partial<BoidsConfig> & { weight?: number };

function evaluate(knobs: Knobs) {
  const { weight, ...boids } = knobs;
  const cfg = { ...defaultConfig, ...boids };
  // Two seeds × straight + turning paths, so a winner isn't a fluke of one run.
  const runs = [11, 23].flatMap((seed) => [0, 0.35].map((turnRate) =>
    runPeerScenario(cfg, { seed, turnRate, ...(weight !== undefined ? { weight } : {}) })));
  const mean = (k: keyof PeerScenarioResult) => runs.reduce((a, r) => a + r[k], 0) / runs.length;
  const r = Object.fromEntries(
    (Object.keys(runs[0]) as (keyof PeerScenarioResult)[]).map((k) => [k, mean(k)]),
  ) as unknown as PeerScenarioResult;
  // Rank by the WORST run, not the mean: a config that collapses one flock in
  // four is not a good default, however nice its average looks.
  const worst = Math.min(...runs.map(score));
  return { knobs, r, score: worst, minNnd: Math.min(...runs.map((x) => x.nndRatio)) };
}

// The search space. Edit freely — this is the tuning loop's whole input.
const GRID: Record<string, number[]> = {
  weight: [3, 4, 5],
  peerFalloff: [0.5, 1, 1.5],
  peerPersonalSpace: [40],
  peerFollowWeight: [0.1, 0.25, 0.4],
};

function grid(): Knobs[] {
  const out: Knobs[] = [];
  const axes = GRID;
  const keys = Object.keys(axes);
  if (keys.length === 0) return [{}];
  const rec = (i: number, acc: Knobs) => {
    if (i === keys.length) { out.push({ ...acc }); return; }
    for (const v of axes[keys[i]]) rec(i + 1, { ...acc, [keys[i]]: v });
  };
  rec(0, {});
  return out;
}

const baselineOnly = process.argv.includes('--baseline');
const configs = baselineOnly ? [{}] : grid();
const fmt = (n: number) => n.toFixed(3).padStart(7);
const results = configs.map(evaluate).sort((a, b) => b.score - a.score);
console.log('  worst  heading nndRatio  minNnd   polar basePol crowdRx retained  knobs   (columns: mean over runs)');
for (const { knobs, r, score: s, minNnd } of results.slice(0, 15)) {
  console.log([s, r.heading, r.nndRatio, minNnd, r.polarization, r.basePolarization, r.crowdRatio, r.retained].map(fmt).join(' ') + '  ' + JSON.stringify(knobs));
}
