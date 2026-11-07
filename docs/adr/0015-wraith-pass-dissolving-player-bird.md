# ADR 0015: Wraith pass (dissolving player bird)

- **Status:** Accepted — partially superseded by ADR 0021 (character design; identity anchor)
- **Date:** 2026-08-18

## Context

The infinite procedural world (ADRs 0012–0014) made the world beautiful and
endless. The player bird did not keep up. `HANDOFF.md` has carried
"Player-bird mesh/appearance distinctness" as an open question since M2, and
the mood system — three moods with a full crossfade — is read by the sky, fog,
lights, terrain, trees and flock tint, but **not** by the player's own bird.

An uncommitted working-tree change had already replaced the original gold cone
with a procedurally-built shadowy eagle (fusiform lathed body, two-segment
articulated wings with slotted primaries, notched fan tail, emissive amber
eyes, flap choreography with wrist lag driven off the sim's flap impulse). That
eagle is the foundation this pass builds on; it is a *shadow* bird that has not
committed to being one.

The brainstorm considered authoring the bird in Blender and rejected it. At the
42u chase distance through 1300–1600u linear fog, the camera reads a silhouette
in motion — mesh detail and textures are the part the framing throws away.
More decisively, the current flap is driven by a *sim signal* (`FLAP_DETECT`
watches for the speed jump from `flapImpulse` and fires a decaying wingbeat
burst). Baked skeletal clips from a GLTF would fight that coupling rather than
improve it, and an asset pipeline breaks the standing "git clone + npm install
is the whole story" constraint.

Four decisions were settled in brainstorm:

- **Dissolving, not merely dark.** Bird-shaped at the core; the extremities
  genuinely break up and have no fixed edge. You can tell what it is; you
  could not trace it.
- **Effort solidifies.** The bird is smoke when it glides and *materializes*
  when it flaps and commits. Gliding is where the player actually lives (drag
  pulls speed toward `minSpeed`), so the resting state is the haunted one.
  Speed-driven dissolution was rejected: the radial blur is already
  speed-driven, and it would spend the effect on the wrong beat.
- **Made of the world's light.** The rim colour comes from the current mood, so
  the wraith is a hole in the landscape that the light bends around, and each
  mood yields a different bird. The amber eyes stay constant as the identity
  anchor.
- **Inject into `MeshStandardMaterial` via `onBeforeCompile`** rather than
  writing a `ShaderMaterial` from scratch. Fog is not optional in this world —
  everything sits in linear fog that reaches zero at 1300–1600u, and a bird
  that fogs differently from the terrain looks pasted on. Injection inherits
  three's fog, lighting and tone mapping. The usual brittleness objection is
  bought off by the pinned `three@0.169.0` and committed lockfile.

## Decision

Ship a **render-only pass**. `src/sim/` is untouched, so ADR 0001 determinism
holds by construction.

- The pure feel math lives in a new **pure, unit-tested** `src/render/wraith.ts`
  (no Three.js — like `flightFeel.ts` and `environment/moods.ts`): flight state
  → `{ solidity, rimIntensity, dissolve }`, with fast attack on effort and slow
  exponential decay back to the ghost floor. **Effort is the positive rate of
  change of speed** — drag continuously pulls speed toward `minSpeed`, so any
  sustained rise is exertion, and one signal covers both the flap jump and held
  throttle. `throttle` is a `ControlInput` on `step()` and is not visible to the
  render layer; deriving effort from speed avoids widening that boundary.
- A new `src/render/wraithMaterial.ts` holds the `onBeforeCompile` injection and
  per-frame uniform updates.
- Where the bird frays is a **build-time vertex attribute** (`aFray`, 0..1)
  derived from the local coordinates the shapes are already authored in — body
  and head 0, wingtips and tail notches 1.0. No painted mask, no asset.
- The break-up is **`discard` with a hot emissive edge band**, not alpha
  blending. Two overlapping wings plus a tail would fight over sort order with
  depth-write off, and the seams would flicker in frame constantly. Discard has
  correct depth and no sorting; the glow band hides its aliasing and feeds the
  existing bloom composer.
- `environment/moods.ts` gains a per-mood `wraithRim` colour, participating in
  `lerpMood` exactly as `flockTint` does, so the rim crossfades for free.
- `playerBirdRenderer.ts` writes `aFray`, swaps to the wraith materials, and
  drives the uniforms. Its `update` gains the rim colour as a second argument —
  the only signature change in the pass.

**A single flap is deliberately not enough to fully materialize the bird.** If
it were, ordinary cruising — which involves regular flapping — would lock the
player solid and the pass would never be seen. One flap gives a partial surge
that ebbs; full solidity requires sustained effort.

**A legibility floor** clamps the dissolve so it can never eat past the inner
wing. At maximum ghostliness a body, two inner wings, a tail root and the eyes
remain — enough silhouette to fly by against dusk fog.

## Consequences

- The player bird finally reads as distinct from the flock's `0x9fd3ff` cones,
  closing an open question carried since M2.
- The mood system reaches the player bird for the first time; each mood now
  yields a visibly different wraith.
- Solidity gives the renderer an axis it did not have. When M3 or a strike verb
  lands, "the wraith becomes real when it commits" is already the visual
  grammar for it.
- **Bloom budget risk.** The beauty pass was deliberately tuned *down* (bloom
  0.22/0.4/0.95, exposure 0.42) because bright moods blew out. This pass adds a
  hot emissive edge to an object at dead centre of frame at all times, and may
  re-break exactly what that tuning fixed. Golden hour will show it first.
- `onBeforeCompile` couples the pass to three's shader-chunk names. A `three`
  upgrade must re-verify the injection. The pinned version and committed
  lockfile contain this.
- Headless capture cannot reach the materialized end of the range from
  `?warmup=N` alone; a small debug parameter forces solidity so the whole range
  stays reviewable without a human in the loop.
- **Deferred:** wingtip smoke trails (they compete with the dissolve for the
  same visual space, and a trail is by definition a buffer of stale world
  positions, so it would have to join the floating-origin rebase per ADR 0014 —
  its own pass, its own ADR); solidity reacting to flock proximity (needs flock
  queries in the render layer; belongs with M3); any treatment of the flock
  birds themselves.
