// src/render/environment/clouds.ts
import * as THREE from 'three';

/** A soft round cloud puff texture drawn to a canvas (no external asset). */
function makeCloudTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  // A few overlapping soft radial blobs → a fluffy silhouette.
  const blob = (cx: number, cy: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  };
  blob(size * 0.5, size * 0.55, size * 0.42, 0.9);
  blob(size * 0.35, size * 0.5, size * 0.3, 0.7);
  blob(size * 0.65, size * 0.52, size * 0.32, 0.7);
  blob(size * 0.5, size * 0.42, size * 0.26, 0.6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Cloud { sprite: THREE.Sprite; speed: number; }

/**
 * A field of camera-facing cloud billboards that drift slowly along +X and wrap.
 * Decorative + fog-affected for depth. Not part of the sim — drifts on wall-clock dt.
 */
export class CloudField {
  private readonly group = new THREE.Group();
  private readonly clouds: Cloud[] = [];
  private readonly spanX: number;

  constructor(scene: THREE.Scene, halfX: number, halfY: number, halfZ: number, count = 22) {
    this.spanX = halfX * 4;
    const tex = makeCloudTexture();
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false, fog: true,
        opacity: 0.35 + Math.random() * 0.35, color: 0xffffff,
      });
      const sprite = new THREE.Sprite(mat);
      const scale = 180 + Math.random() * 320; // big, soft puffs (world units)
      sprite.scale.set(scale, scale * 0.6, 1); // wider than tall — cloud-shaped
      sprite.position.set(
        (Math.random() * 2 - 1) * this.spanX,
        halfY * (0.6 + Math.random() * 1.4),          // mostly above the flock
        (Math.random() * 2 - 1) * halfZ * 2.5,
      );
      this.clouds.push({ sprite, speed: 3 + Math.random() * 7 });
      this.group.add(sprite);
    }
    scene.add(this.group);
  }

  /** Tint the clouds toward the mood's key-light colour so they sit in the palette. */
  setTint(hex: number): void {
    for (const c of this.clouds) (c.sprite.material as THREE.SpriteMaterial).color.setHex(hex);
  }

  update(dt: number): void {
    for (const c of this.clouds) {
      // Speeds are always positive, so only the +X edge needs wrapping.
      c.sprite.position.x += c.speed * dt;
      if (c.sprite.position.x > this.spanX) c.sprite.position.x = -this.spanX;
    }
  }
}
