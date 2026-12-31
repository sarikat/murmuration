# Architecture

> Living document. Overwrite it when the system changes. For the *why* behind
> decisions, see the immutable records in [`adr/`](adr/). When a decision changes,
> add a new ADR (superseding the old one) and update this file.

## Doctrine (the one rule everything depends on)

The **simulation is a pure, deterministic, headless module** (`src/sim/`) with
zero rendering or DOM dependencies. Seed + config + input stream fully describe a
run. Rendering, input, and UI are separate layers that only *read* sim state.
See [ADR 0001](adr/0001-pure-deterministic-sim-core.md). Do not put Three.js or
DOM code in `src/sim/`.

## Stack

TypeScript · Three.js (render) · Vite (dev/build) · Vitest (headless tests).
Node pinned in `.nvmrc`; `package-lock.json` committed. See
[ADR 0002](adr/0002-typescript-three-vitest-stack.md).

## Current state (implemented)

**Milestones 1, 2 & 3 + beauty pass + flight-feel pass + the infinite procedural
world + the wraith pass + the polish pass** (render interpolation, winged
flapping flock birds, horizon shimmer of distant flocks, procedural audio, a
Night mood, `?seed=` worlds, CI). As a **peer**, the player now leads with a
tapered, personal-space-respecting, follow-behind influence that brings a flock
through a turn (ADR [0018](adr/0018-peer-leadership-tapered-influence.md)). The player is **the Shroud**
(ADR [0021](adr/0021-the-shroud-player-character.md), building on
[0015](adr/0015-wraith-pass-dissolving-player-bird.md)): a hooded wraith with
cloak-blade wings, a constant teal soul-flame between its shoulders, a single
cloth tail feather, and blade tips that break into smoke motes in the mood's light —
materializing under effort, coming apart on the glide. The fixed box is gone: an endless, deterministic forest of misty
conifer hills streams beneath you (ADR [0012](adr/0012-procedural-infinite-world-chunked-terrain.md)),
with **multiple region-seeded flocks** discovered as you explore
(ADR [0013](adr/0013-region-seeded-multi-flock-manager.md)) and a **floating
origin** so indefinite flight never hits Float32 jitter
(ADR [0014](adr/0014-floating-origin-rebase.md)). Flying near the ground gives
a gentle no-crash pull-up; dense per-mood haze (linear fog, far 1300–1600)
hides all chunk/flock streaming, which happens beyond 1800/2000u.

```
src/
  sim/     rng.ts · vec3.ts · metrics.ts · influence.ts
           spatialHash.ts (integer-keyed, pooled buckets; gather() into an
                       Int32Array — allocation-free; visit order is part of
                       the determinism contract)
           peerScenario.ts (PURE headless scenario measuring ADR 0009's
                       criteria — heading/NND ratio/crowd ratio/polarization/
                       retained; drives tests + scripts/metrics-loop.ts)
           golden.test.ts (bit-exact fingerprints of fixed runs — any change
                       to sim arithmetic must be deliberate)
           noise.ts   (hash2/valueNoise2/fbm2 over ABSOLUTE coords — seamless at negatives)
           terrain.ts (Terrain.heightAt/maxHeightIn; HeightSampler interface)
           worldGen.ts (CHUNK_SIZE 320 · REGION_SIZE 1280 · treesForChunk ·
                        flockSpecForRegion — hash-seeded, ~45% of regions)
           flock.ts   (Flock(cfg, spawn): shared live-tunable BoidsConfig +
                       per-flock FlockSpawn; home-relative soft boundary + soft
                       terrain floor; applyOffset for rebase; prevPos arrays for
                       render interpolation; peer = tapered heading pull +
                       personal space + follow-behind (ADR 0018); neighborMode
                       metric (default) | topological (experimental, ADR 0019))
           flockManager.ts (activate ≤3 flocks within 2000u, drop at 2600u,
                            rescan every 30 steps; nearestTo/totalBirds/applyOffset;
                            flocksWithin() — memoized specs incl. inactive, for shimmer)
           playerBird.ts (coordinated-turn flight dynamics — bank is a spring,
                          drives yaw; pitch has inertia + is bank-attenuated;
                          ADR 0016 — + soft ground pull-up @35u, hard floor
                          terrain+6, soft ceiling 350/hard 450; optional HeightSampler)
           (+ *.test.ts)                                   ← pure, 3D, deterministic
  render/  sceneEnv.ts (renderer/camera + bloom & radial-blur composer; setPixelRatio)
           adaptiveResolution.ts (pixel-ratio governor) · viewFov.ts (wider FOV
           on upright phones) — both pure, ADR 0023
           proceduralTexture.ts (cloud/glow/moon pixels computed directly —
           never canvas-drawn: Safari noises canvas readback, ADR 0024)
           flocksRenderer.ts (ONE pooled InstancedMesh, capacity 1800, all flocks;
                    chevron birds, vertex-shader wingbeats; interpolated)
           birdTraits.ts (PURE — per-bird phase/rate/size keyed by flock seed+index)
           birdPose.ts (PURE — prev→current pose blend for the player bird)
           distantFlocks.ts + shimmer.ts (PURE curve) — fog-ignoring point-cloud
                    smudges for flocks 900–5500u from the camera (ADR 0013 gap)
           predatorRenderer.ts · playerBirdRenderer.ts (the Shroud: hood + peak,
           4 cloak-blades/wing with per-blade lag, soul-flame sprite, slit eyes;
           world-space streamers + motes → applyOffset joins the rebase)
           streamers.ts · wraithTrail.ts (PURE, tested — ribbon paths; mote ring buffer)
           radialBlurPass.ts · flightFeel.ts (PURE, tested)
           wraith.ts (PURE, tested — solidity dynamics + fray weights: body | blade)
           wraithMaterial.ts (onBeforeCompile dissolve/rim on MeshStandardMaterial)
    terrain/ chunkManager.ts (streams displaced 320u ground planes + instanced
             cone trees around the follow point; keep 1800u / drop 2100u;
             ≤2 builds/frame nearest-first; per-mood setColors; applyOffset)
    environment/ moods.ts (PURE presets + crossfade math; per-mood fog/terrain/
                 tree colours — fog far 1300–1600 hides streaming)
                 sky.ts · clouds.ts (deck re-centers on the follow point, wraps)
                 stars.ts (Starfield + NightDome + crescent Moon (at the night
                 key-light direction) + faint Aurora — opacity = mood.stars)
                 moods: dawn · golden · dusk · night; keyLightDirection()
                 hands the key light from sun to moon as the sun sets
                 environment.ts (sky+clouds+fog+lights; crossfade; applyOffset)
                 — moods also carry wraithRim (the mood's light on the player bird)
  camera/  godCamera.ts (OrbitControls) · flightCamera.ts · modeManager.ts
  input/   touchStick.ts (floating thumbstick maths, pure — ADR 0023) ·
           predatorController.ts (drag plane clamped around the follow point's y)
           flightController.ts
  audio/   mix.ts (PURE — speed/nearby birds → wind & wing-whoosh levels)
           ambience.ts (Web Audio noise voices; starts on first gesture; N mutes)
  ui/      intro.ts + intro.css (public title card / Fly button / home link /
           touch copy — ADR 0022) · touchControls.ts + touch.css (phone
           thumbstick, flap/faster buttons, light/role/sound/land chips — ADR 0023) · cockpit.ts (dev HUD, hidden by default) (sliders mutate the SHARED BoidsConfig → all flocks;
           metrics show nearest-flock pol/NND + active birds/flocks)
  main.ts  fixed-timestep loop (DT=1/60), rendering at alpha = acc/DT between
           the last two steps (ADR 0017); WORLD_SEED (?seed=, ints or text) → Terrain/FlockManager/
           ChunkManager; follow point = player (fly) or orbit target (god);
           floating-origin rebase (|follow| > 16000 → shift by REGION_SIZE
           multiples, ~1/s check); ?seed= · ?warmup=N · ?fly=1 (snaps the chase cam) ·
           capture-only: ?mood=N (instant) · ?solidity=0..1 · ?chase=N ·
           ?hud=0 · ?flywarm=N
scripts/   metrics-loop.ts (npm run metrics-loop — headless knob sweep, ranked
           by WORST run; edit GRID)
.github/   workflows/ci.yml (typecheck, test, build on push to main + PRs)
```

Live at https://murmuration.sarikatt.com (Cloudflare Workers static assets via `wrangler.jsonc`, deploys `main`; ADR 0022). Phones fly with touch controls (ADR 0023).
Run it: `npm run dev` (→ http://localhost:5173), `npm test`, `npm run typecheck`,
`npm run metrics-loop`.
Controls (God orbit/drag-predator · `F` fly · `P` predator/peer · `M` mood ·
`N` sound · `` ` `` clean view); entering God mode re-targets the orbit on the player's position.

**World generation is stateless and absolute** (ADR 0012): every terrain height,
tree, and flock spec is a pure function of absolute world coordinates (float64)
hashed with `WORLD_SEED`. Nothing is stored, so revisiting a region — or
rebasing the origin — regenerates identical content. The renderer and the sim
share the *same* `Terrain` instance, so ground truth cannot diverge.

Data flow (per fixed step):
- **God:** pointer → `influence` → `manager.update(DT, orbitTarget, influence)`;
  OrbitControls drives the shared camera.
- **Fly:** `flightController.sample()` → `playerBird.step()` (soft ground/ceiling)
  → player becomes the `influence` → `manager.update(DT, playerBird.pos, influence)`;
  `flightCamera` chases the bird.

`FlockManager.update` steps every active flock with the single influence; the
per-bird radius gate inside `Flock.step` limits it spatially, so you interact
with whichever flock you're near. Per frame (render): `flocksR.update(manager)`
writes all active birds into the pooled mesh; `chunks.update(follow)` streams
terrain; `environment.update(dt, follow)` drifts/re-centers clouds; mood colours
tint terrain/trees/birds. Metrics (500 ms): nearest-flock polarization/NND +
active bird/flock counts.

## Deferred

Sim in a Web Worker (ADR 0020 — measured trigger); topological neighbours as
default (ADR 0019 — needs its own tuning); Storms; fly-through volumetric clouds; solidity
reacting to flock proximity (needs flock queries in the render layer; belongs
with M3); flock-bird possession; first-person
camera; scoring/objectives;
obstacles/wind (trees are silhouettes, not colliders); terrain biomes/water;
persisted flock state across deactivation; GPU compute.

## Testing strategy

Headless Vitest (172 tests), run in CI. Golden fingerprints lock the sim's
exact output; `peerScenario` turns ADR 0009's criteria into invariants. Over the pure core: determinism (seed
reproducibility — flocks, noise, terrain, world layout, manager walk-paths),
invariants (no NaN, speed bounded, roam bounds, terrain floor, player never
below terrain+6, ceiling), metrics, spatial-hash correctness property, mood
math, flight-feel math, and floating-origin frame changes (`applyOffset`
preserves region identity + relative geometry). Visual snapshots via headless
Chrome + `?warmup=N` (playtest-capture skill).
