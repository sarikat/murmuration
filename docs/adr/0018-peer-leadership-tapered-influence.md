# ADR 0018: Peer leadership — tapered influence, personal space, follow-behind

- **Status:** Accepted (pending feel playtest)
- **Date:** 2026-11-07
- **Implements:** [ADR 0009](0009-peer-behavior-milestone-3.md) (Milestone 3)

## Context

ADR 0009 set the goal "influence without convergence" and asked for it to be
*measured*. M2's interim peer was a flat, hard-edged force: every bird inside
`radius` got the full alignment pull toward the player's heading plus a light
cohesion pull toward the player's position (`PEER_COHESION = 0.15`).

We built the instrument first: `sim/peerScenario.ts` (pure, deterministic) flies
a scripted peer across a settled flock — straight, and in a sustained turn —
and reports heading (is the flock led?), NND ratio (collapse?), crowd ratio
(birds piled on the avatar vs. the flock's own density), polarization, and
retained (fraction of the flock still with the player at the end).
`npm run metrics-loop` sweeps knobs over 2 seeds × {straight, turn}.

Findings on the interim model:
- The original "ball" convergence was already gone (crowd ratio ~0.2).
- On a straight pass it led well — but **in a turn it shed ~75–80% of the
  flock** (retained 0.19–0.25) and polarization fell to ~0.83.
- On a straight pass *every* model ends ~0.998 polarized (all birds fly one
  line), so polarization there is not a rigidity signal. An early version of
  the score penalized it and briefly picked the wrong winner; removed.
- Means hid failures: configs that looked best on average collapsed one run in
  four. The sweep now ranks by **worst run**.

## Decision

Replace the interim peer branch in `Flock.step` with three terms, all knobs in
`BoidsConfig`:

1. **Tapered heading pull:** `w = weight · (1 − d/radius)^peerFalloff`. Near
   birds turn hard; far birds turn mostly because their neighbours did —
   alignment carries the turn through the flock as a wave.
2. **Personal space:** inside `peerPersonalSpace` (40) a repulsion from the
   player replaces everything else — never pile onto the avatar.
3. **Follow-behind:** beyond it, a pull (`peerFollowWeight`) toward a point
   `peerFollowDistance` (60) *behind* the leader along its velocity —
   "where we're going", never "come to me". Replaces `PEER_COHESION`.

Defaults (`peerFalloff 0.5`, `peerFollowWeight 0.25`, fly peer weight 3) were
chosen by the worst-run sweep. Spacing collapses as weight × followWeight grows
(≈1.5+); 3 × 0.25 = 0.75 keeps margin. Weights 4–5 retain more of the flock
but their worst-run NND sits at ~0.84 — rejected for margin, but they are the
first thing to try if leading feels too loose in play.

The peer golden fingerprint changed (`be158c32` → `2e43d025`) — deliberately.

## Consequences

- In turns the flock now comes with you (retained 0.65–0.74 vs 0.19–0.25),
  polarization 0.94–0.97; straight passes unchanged in quality.
- ADR 0009's criteria are now tests (`peerScenario.test.ts`), including a
  regression guard that the tapered model beats the flat one in turns.
- Feel is not proven by numbers: the defaults need an interactive playtest
  (`F`, then `P` for peer). Tuning: `defaultConfig.peer*` in `sim/flock.ts`,
  `FLY_WEIGHT.peer` in `main.ts` (keep `peerScenario` default in sync).
- `metrics-loop` is now the project's tuning instrument; edit its `GRID`.
