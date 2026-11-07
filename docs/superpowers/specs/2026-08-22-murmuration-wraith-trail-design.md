# Wraith trail — the wings end in smoke

- **Date:** 2026-08-22
- **Status:** Implemented 2026-11-07 as part of ADR 0021 (the Shroud) — motes come off cloak-blades rather than an outer wing panel
- **Supersedes nothing.** Extends the wraith pass (ADR 0015,
  `2026-08-18-murmuration-wraith-pass-design.md`). ADR 0015's dissolve stays;
  this changes what the dissolve is *for*.

## Why

The wraith pass shipped as mesh erosion: the outer wing punched itself full of
holes and grew a burning edge. Playtested at the chase camera it read as
**decay** — a bird rotting — not as a wraith. The intent all along was
Direction B, "you can tell what it is; you couldn't trace it," and a frayed
edge is still an edge. It has a definite last pixel.

The fix is not more erosion. It is to stop the wing being geometry at all past
the wrist and let particles carry it: the wing tapers out of existence and
smoke continues the shape into the air. The erosion front stops being a
hole-punch and becomes a **birth line**.

## Decisions taken

| Question | Choice |
|---|---|
| Where smoke lives | **World-space wake.** Particles are born at the wing and stay put; the bird outruns them. |
| Wing mesh | **Outer wing becomes the smoke.** It dissolves to nothing at the tip; particles take its place. |
| Look | **Glowing motes.** Small additive points in the mood's rim colour, bright at birth, fading out. |
| Simulation | **CPU ring buffer over `THREE.Points`.** |
| Scope | **Player bird only.** Never the flock. |

## Why a CPU ring buffer

The alternative is to upload each particle's birth position, velocity and time
once and let the vertex shader integrate from `uTime - birthTime`. That saves
CPU we do not need saved — 1024 particles of `pos += vel * dt` is microseconds
— and it makes the floating-origin rebase strictly worse, because shifting the
render origin means rewriting every birth position anyway, which is the same
loop we were trying to avoid. Instanced meshes are overkill for points.

The ring buffer is debuggable, unit-testable in node, and makes `applyOffset` a
four-line loop.

## Record

This gets **ADR 0016**, extending ADR 0015 rather than superseding it. Two
things in it are genuine architecture rather than art direction: a new
subsystem that stores world-space render positions and therefore joins the
ADR-0014 rebase, and the reversal of ADR 0015's reasoning that the legibility
floor comes from capping dissolve (it comes from `frayWeight` being 0 over the
body — which is why the cap can go to 1.0). ADR 0015 is not edited.

## Architecture

Two modules, mirroring the `wraith.ts` / `wraithMaterial.ts` split that the
wraith pass already established.

### `src/render/wraithTrail.ts` — pure, no Three import

Runs in Vitest's node env, per the project's pure-module convention. Owns:

- **The pool.** Parallel `Float32Array`s of length `MAX_PARTICLES` for
  `x, y, z, vx, vy, vz, age, life`. A particle is alive iff `age < life`.
- **Ring-buffer indexing.** A monotonic `head` modulo `MAX_PARTICLES`. When the
  pool is full, new particles overwrite the oldest — which is what a ring
  buffer does for free, and is the right failure mode: the tail of the wake
  gets shorter under load rather than emission stuttering.
- **Fractional emission accounting.** `pending += rate * dt`, then spawn while
  `pending >= 1`. Without the carry, a rate of 0.4 particles/frame emits
  nothing at all. Spawns per call are capped (`MAX_SPAWN_PER_STEP`) so a long
  tab-stall cannot spiral.
- **Integration.** `pos += vel * dt`; `vel *= exp(-dt / DRAG_TAU)` with
  `DRAG_TAU` 0.5s; `vel.y += BUOYANCY * dt` with `BUOYANCY` 0.6 u/s^2, so motes
  drift upward as they slow; `age += dt`.
- **The alpha and size curves.** With `u = age / life`:

  ```
  alpha = min(1, u / FADE_IN) * (1 - u) * (1 - u)
  size  = SIZE_BIRTH + (SIZE_DEATH - SIZE_BIRTH) * u
  ```

  `FADE_IN` is 0.06, so a mote brightens over its first ~90ms and then falls
  off quadratically — a long dim tail rather than a hard cutoff. Alpha is 0 at
  both `u = 0` and `u = 1`, which is what keeps particles from popping in or
  out. Size grows monotonically: smoke expands as it disperses.
- **`applyOffset(dx, dz)`.** Subtract from every slot's x/z.

Randomness is an **injected `rand: () => number`**, defaulting to a seeded
mulberry32. This is what makes emission unit-testable; it also keeps the trail
off the global `Math.random` state. It does not touch sim seeding — this module
is render-only and ADR 0001 is unaffected.

### `src/render/wraithTrailRenderer.ts` — Three only, visual verification only

Owns the `THREE.Points`, its material, and reading the rig. Per project
convention, no unit tests; it is verified by eye.

## Emission geometry

Particles are born along the segment from the **wrist** to the **swept tip** of
each outer wing panel — in wrist-local space, `x = 0` to `x = OUTER_WING_SPAN`
(1.8) — sampled uniformly at random so the emitter is a line, not a point, and
the smoke reads as a sheet coming off the whole outer panel.

The world position comes from `wrist.localToWorld(v)`. That traverses the full
matrix chain, so the left wing's `mirror` group (`scale.x = -1`) and the root's
`scale 1.5` are both handled with no hand-mirrored math — the same reason the
rig was built that way for the flap animation.

**Ordering constraint:** `root.updateMatrixWorld(true)` must be called after
the flap animation writes its rotations and before emission samples the rig, or
particles are born one frame behind the wing. One matrix update on a ten-node
subtree per frame; negligible.

Birth velocity is the bird's velocity scaled down (~0.35) plus a small random
scatter. Being immediately slower than the bird is what makes the bird visibly
outrun its own wake.

Emission rate is pinned as:

```
rate = EMIT_RATE_MAX * (1 - solidity) * clamp01(speed / cruiseSpeed)
```

per wing. A hard flap
therefore does two things at once: it re-forms the wing into geometry *and*
chokes off the smoke. That preserves the "solidifies on effort" dynamic already
approved in ADR 0015 — the trail is another readout of the same state, not a
second system.

Rate is **zero in god mode**, where the player bird is hidden.

## The wing mesh

`MAX_DISSOLVE` 0.92 → **1.0**.

The shader's erosion front is `max(0, aFray - (1 - dissolve))`. At dissolve 1.0
that is exactly `aFray`, so at full ghost:

| part | aFray | erosion |
|---|---|---|
| body / head / beak | 0 | **0 — never erodes, at any dissolve** |
| inner wing | 0 → 0.35 | 0 → 0.35 (light fraying near the wrist) |
| outer wing | 0.35 → 1.0 | 0.35 → **1.0 — completely gone at the tip** |
| tail | 0 → 1.0 | 0 → 1.0 |

The outer panel now tapers out of existence exactly where the particles take
over. The structural legibility floor is untouched: `frayWeight` is identically
0 over the body, so head, beak and the amber eyes survive at any dissolve. The
floor is a property of the fray function, not of the cap — which is why raising
the cap to its maximum is safe.

## Rendering

A small purpose-built `THREE.ShaderMaterial` on a `THREE.Points`:

- `blending: AdditiveBlending`, `depthWrite: false`, `depthTest: true`.
  Additive needs no back-to-front sort, so the trail cannot flicker against the
  wings — the same reasoning that made ADR 0015 choose `discard` over alpha.
- Per-particle attributes: `aAlpha`, `aSize`. Colour is a single uniform set
  from `mood.wraithRim`, so it crossfades between moods for free, exactly like
  the rim already does.
- Size grows with age (smoke expands) and uses standard size attenuation.

### Why not `onBeforeCompile`, when ADR 0015 insisted on it

ADR 0015 chose `onBeforeCompile` over a hand-written shader specifically to
keep three's fog, so the bird would not look pasted onto a fogged world. That
argument does not transfer here, for two reasons. Additive blending has no
sensible fog term — fog blends *toward* a colour, and additive light has to
attenuate *toward zero* — so three's fog chunk would be wrong even if included.
And the trail lives within ~100u of the camera against fog that reaches zero at
1300–1600u, so the correction is nil.

**Recorded as a limitation:** if the trail is ever made long-lived enough to
stretch into the fog band, it will need an explicit distance attenuation. It is
not needed now and will not be built now.

## Floating-origin rebase (ADR 0014)

`wraithTrailRenderer.applyOffset(dx, dz)` joins the list in `main.ts`'s
`maybeRebase()`, alongside `manager`, `chunks` and `env.environment`.

ADR 0014 names this obligation explicitly: *"Anything new that stores
world-space render positions (future features: audio emitters, persistent
effects) must join the rebase or be re-derived per frame."* This is the one
part of the feature that would rot silently — the symptom is a wake snapping
sideways after roughly two minutes of sustained flight, long after anyone is
still looking for it. It gets a unit test rather than a visual check.

## Lifecycle

The trail is flushed on god↔fly transitions. Without it, entering god mode,
flying elsewhere, and returning shows a stale wake hanging in the air where the
bird used to be.

## Budget

| | |
|---|---|
| `MAX_PARTICLES` | 1024 |
| `EMIT_RATE_MAX` | 260 / second / wing |
| `PARTICLE_LIFE` | 1.5 s |
| Steady-state alive at full ghost | ~780, with headroom in the pool |

Player bird only. At 1594 flock birds a trail each is not a tuning question,
it is a different program.

## Testing

**`wraithTrail.ts` — unit (node env):**

- Fractional emission: a rate that is less than one particle per frame still
  emits over time, and the count over a second is within one of `rate`.
- Ring wraparound: emitting past `MAX_PARTICLES` overwrites the oldest slots
  and never grows the arrays.
- `MAX_SPAWN_PER_STEP` caps a single absurd `dt`.
- Rate is zero at solidity 1, maximal at solidity 0.
- `applyOffset` shifts every live particle by exactly `-dx` / `-dz`, leaves y
  alone, and leaves ages untouched.
- Integration: a particle's age reaches its life and it stops being counted.
- No NaN under absurd `dt`, zero `dt`, and negative input.
- Alpha curve is 0 at birth-edge and at death, positive in between, and never
  exceeds 1.

**`wraithTrailRenderer.ts` — visual only**, per project convention.

**Unchanged and re-run:** `git diff main --stat -- src/sim/` must remain empty.
This is a render-only pass; ADR 0001 determinism holds by construction.

## Risks

- **Emission sampled from a stale matrix** produces a wake that lags the wing
  by a frame — subtle, and easy to introduce by moving the
  `updateMatrixWorld` call. Called out above as an ordering constraint.
- **Additive over bright dawn sky** could blow out. The wraith pass already
  measured clipped-pixel counts as zero at 10× exaggeration; the same check
  should be repeated once with the trail at full rate.
- **Headless capture cannot verify this.** Captures lose the player bird
  entirely (`mode fly`, empty sky) and advance a nondeterministic number of
  frames, so A/B capture is worthless here. Verification is a human playtest,
  with the HUD `solidity` readout as the instrument.
