// Milestone 3 success criteria (ADR 0009 / ADR 0018) as invariants:
// the player LEADS the flock without collapsing it, crowding it, or freezing it
// into a rigid sheet. Each scenario is deterministic.
import { describe, it, expect } from 'vitest';
import { runPeerScenario } from './peerScenario';
import { defaultConfig } from './flock';

describe.each([
  ['straight pass', { seed: 11, turnRate: 0 }],
  ['turning pass', { seed: 23, turnRate: 0.35 }],
])('peer leadership — %s', (_name, opts) => {
  const r = runPeerScenario(defaultConfig, opts);

  it('steers the flock toward the leader\'s heading', () => {
    expect(r.heading).toBeGreaterThan(0.8);
  });
  it('does not collapse spacing (NND stays ≥ 85% of baseline)', () => {
    expect(r.nndRatio).toBeGreaterThan(0.85);
  });
  it('does not pile birds onto the avatar', () => {
    expect(r.crowdRatio).toBeLessThan(1.5);
  });
  it('does not come apart (polarization stays healthy)', () => {
    expect(r.polarization).toBeGreaterThan(0.9);
  });
  it('brings most of the flock along', () => {
    expect(r.retained).toBeGreaterThan(0.55);
  });
});

describe('peer scenario', () => {
  it('is deterministic', () => {
    expect(runPeerScenario(defaultConfig, { seed: 5, leadSteps: 120 }))
      .toEqual(runPeerScenario(defaultConfig, { seed: 5, leadSteps: 120 }));
  });
  // Why M3 exists, as a regression guard. NOTE: on a STRAIGHT pass any
  // follower ends ~0.998 polarized (they all fly one line), so polarization is
  // not a rigidity signal there. The real difference is in turns: the old flat,
  // hard-edged influence sheds most of the flock (~20% retained); the tapered
  // model brings it through the turn.
  it('leads a flock through a turn far better than the old flat influence', () => {
    const opts = { seed: 11, turnRate: 0.35 };
    const flat = runPeerScenario({ ...defaultConfig, peerFalloff: 0, peerFollowWeight: 0 }, { ...opts, weight: 2.5 });
    const now = runPeerScenario(defaultConfig, opts);
    expect(now.retained).toBeGreaterThan(flat.retained * 2);
    expect(now.polarization).toBeGreaterThan(flat.polarization);
  });
});
