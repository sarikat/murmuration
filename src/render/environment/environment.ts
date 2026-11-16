// src/render/environment/environment.ts
import * as THREE from 'three';
import { MOODS, lerpMood, lerpColor, crossfadeT, nextMoodIndex, keyLightDirection, sunPosition, MOON_ELEVATION, MOON_AZIMUTH_OFFSET, type Mood } from './moods';
import { Starfield, NightDome, Moon, Aurora } from './stars';
import { SkyDome } from './sky';
import { CloudField } from './clouds';

const CROSSFADE_SECONDS = 2;

/**
 * Owns the whole visual atmosphere: sky, clouds, fog, and lights, all driven by
 * the current Mood. `setMood` starts a timed crossfade; `update(dt)` advances the
 * fade and drifts the clouds. Render-only — reads nothing from the sim.
 */
export class Environment {
  private readonly sky: SkyDome;
  private readonly clouds: CloudField;
  private readonly ambient: THREE.AmbientLight;
  private readonly key: THREE.DirectionalLight;
  private readonly stars: Starfield;
  private readonly nightDome: NightDome;
  private readonly moon: Moon;
  private readonly aurora: Aurora;
  private time = 0;
  /** Renderer pixel ratio, for point sizes (set by sceneEnv). */
  pixelRatio = 1;

  private index: number;
  private from: Mood;
  private to: Mood;
  private elapsed = 0;   // seconds into the current crossfade
  private fading = false;
  private current: Mood; // the live (possibly interpolated) mood

  constructor(private readonly scene: THREE.Scene, halfX: number, halfY: number, halfZ: number, startIndex = 0) {
    this.index = startIndex;
    this.from = this.to = this.current = MOODS[startIndex];

    this.sky = new SkyDome();
    scene.add(this.sky.mesh);
    this.clouds = new CloudField(scene, halfX, halfY, halfZ);
    this.nightDome = new NightDome(scene);
    this.stars = new Starfield(scene);
    this.aurora = new Aurora(scene);
    this.moon = new Moon(scene);

    scene.fog = new THREE.Fog(this.current.fog.color, this.current.fog.near, this.current.fog.far);
    this.ambient = new THREE.AmbientLight(this.current.ambient.color, this.current.ambient.intensity);
    this.key = new THREE.DirectionalLight(this.current.key.color, this.current.key.intensity);
    scene.add(this.ambient, this.key);

    this.applyMood(this.current);
  }

  get mood(): Mood { return this.current; }
  get moodName(): string { return this.to.name; } // the mood we're heading to / on

  /** Advance to the next mood with a smooth crossfade. */
  cycleMood(): void {
    this.index = nextMoodIndex(this.index, MOODS.length);
    this.from = this.current;
    this.to = MOODS[this.index];
    this.elapsed = 0;
    this.fading = true;
  }

  /** Switch to mood `index` with no crossfade (capture/debug: `?mood=N`). */
  jumpTo(index: number): void {
    this.index = ((index % MOODS.length) + MOODS.length) % MOODS.length;
    this.from = this.to = this.current = MOODS[this.index];
    this.fading = false;
    this.applyMood(this.current);
  }

  /** `centerX/centerZ`: the follow point the cloud deck re-centers on. */
  update(dt: number, centerX = 0, centerZ = 0): void {
    if (this.fading) {
      this.elapsed += dt;
      const t = crossfadeT(this.elapsed, CROSSFADE_SECONDS);
      this.current = lerpMood(this.from, this.to, t);
      this.applyMood(this.current);
      if (t >= 1) this.fading = false;
    }
    this.clouds.update(dt, centerX, centerZ);
    this.time += dt;
    this.nightDome.update(this.current.stars, this.current.fog.color, centerX, centerZ);
    this.stars.update(this.current.stars, this.time, this.pixelRatio, centerX, centerZ);
    const az = this.current.sky.azimuth;
    // The moon sits where the night key light comes from; the aurora hangs on
    // the far side of the sky from it.
    this.moon.update(this.current.stars, sunPosition(MOON_ELEVATION, az + MOON_AZIMUTH_OFFSET), centerX, centerZ);
    this.aurora.update(this.current.stars, this.time, az + MOON_AZIMUTH_OFFSET + 180, centerX, centerZ);
  }

  /** Floating-origin rebase hook (clouds are the only positioned children). */
  applyOffset(dx: number, dz: number): void {
    this.clouds.applyOffset(dx, dz);
  }

  private applyMood(m: Mood): void {
    this.sky.apply(m);
    // Mutate the existing Fog in place (set once in the constructor) rather than
    // reallocating every crossfade frame.
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(m.fog.color);
    fog.near = m.fog.near;
    fog.far = m.fog.far;
    this.ambient.color.setHex(m.ambient.color);
    this.ambient.intensity = m.ambient.intensity;
    this.key.color.setHex(m.key.color);
    this.key.intensity = m.key.intensity;
    // Push the directional light far out along the sun direction — or, once the
    // sun has set, the moon's (direction is what matters for a DirectionalLight;
    // 1000 keeps it well outside the volume).
    const k = keyLightDirection(m.sky.elevation, m.sky.azimuth);
    this.key.position.set(k.x, k.y, k.z).multiplyScalar(1000);
    // By day clouds take the sun's colour; at night, moonlit-blue sprites glow
    // unnaturally, so they sink toward the haze instead.
    this.clouds.setTint(lerpColor(m.key.color, m.fog.color, m.stars * 0.75));
  }
}
