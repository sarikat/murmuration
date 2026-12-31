// src/render/environment/clouds.ts
import * as THREE from 'three';
import { cloudPuff, toTexture } from '../proceduralTexture';

/** A soft round cloud puff (computed pixels — see render/proceduralTexture.ts). */
function makeCloudTexture(): THREE.Texture {
  return toTexture(cloudPuff(128), 128);
}

interface Cloud { sprite: THREE.Sprite; speed: number; }

/**
 * A field of camera-facing cloud billboards that drift slowly along +X and wrap.
 * The field re-centers on the follow point each frame (the world is infinite),
 * wrapping sprites that fall too far behind on any axis. Decorative +
 * fog-affected for depth. Not part of the sim — drifts on wall-clock dt.
 */
export class CloudField {
  private readonly group = new THREE.Group();
  private readonly clouds: Cloud[] = [];
  private readonly spanX: number;
  private readonly spanZ: number;

  constructor(scene: THREE.Scene, halfX: number, halfY: number, halfZ: number, count = 22) {
    this.spanX = halfX * 4;
    this.spanZ = halfZ * 2.5;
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
        halfY * (0.6 + Math.random() * 1.4),          // a deck above typical flight
        (Math.random() * 2 - 1) * this.spanZ,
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

  /** Drift + wrap RELATIVE to the follow point so the deck travels with you. */
  update(dt: number, centerX = 0, centerZ = 0): void {
    for (const c of this.clouds) {
      const p = c.sprite.position;
      p.x += c.speed * dt;
      // Wrap on both axes around the moving center (a torus of clouds).
      if (p.x > centerX + this.spanX) p.x -= this.spanX * 2;
      else if (p.x < centerX - this.spanX) p.x += this.spanX * 2;
      if (p.z > centerZ + this.spanZ) p.z -= this.spanZ * 2;
      else if (p.z < centerZ - this.spanZ) p.z += this.spanZ * 2;
    }
  }

  /** Floating-origin rebase: shift the whole deck with the world. */
  applyOffset(dx: number, dz: number): void {
    for (const c of this.clouds) {
      c.sprite.position.x -= dx;
      c.sprite.position.z -= dz;
    }
  }
}
