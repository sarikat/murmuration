// Streams terrain chunks (displaced ground planes + instanced conifers) around
// a follow point. All heights/placements are sampled at ABSOLUTE world coords
// via the pure sim modules, so chunk content is deterministic and seamless;
// this class only owns the Three.js lifecycle (build, place, dispose).

import * as THREE from 'three';
import type { Terrain } from '../../sim/terrain';
import { CHUNK_SIZE, treesForChunk } from '../../sim/worldGen';

// Load/drop radii sit beyond the fog far plane (≤1600) so streaming is
// invisible; the gap between them is hysteresis against thrash at the edge.
const LOAD_RADIUS = 1800;
const DROP_RADIUS = 2100;
const MAX_BUILDS_PER_UPDATE = 2;
const SEGMENTS = 32;

interface Chunk {
  group: THREE.Group;
  ground: THREE.Mesh;
  trees: THREE.InstancedMesh | null;
}

export class ChunkManager {
  private readonly chunks = new Map<string, Chunk>();
  private readonly groundMat: THREE.MeshLambertMaterial;
  private readonly treeMat: THREE.MeshLambertMaterial;
  private readonly treeGeom: THREE.ConeGeometry;
  private readonly dummy = new THREE.Object3D();
  // Absolute world coords of the render origin (floating-origin rebase).
  private originX = 0;
  private originZ = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly terrain: Terrain,
    private readonly worldSeed: number,
  ) {
    this.groundMat = new THREE.MeshLambertMaterial({ color: 0x2e2a3e, flatShading: true });
    this.treeMat = new THREE.MeshLambertMaterial({ color: 0x1c1828, flatShading: true });
    this.treeGeom = new THREE.ConeGeometry(1, 1, 6);
  }

  /** Mood tint for ground + trees (crossfaded upstream). */
  setColors(terrainHex: number, treeHex: number): void {
    this.groundMat.color.setHex(terrainHex);
    this.treeMat.color.setHex(treeHex);
  }

  /**
   * Stream around the follow point (render-space coords). Drops far chunks,
   * builds up to MAX_BUILDS_PER_UPDATE missing near chunks (nearest first).
   */
  update(followX: number, followZ: number): void {
    const ax = followX + this.originX; // absolute follow point
    const az = followZ + this.originZ;

    // Drop pass.
    for (const [key, chunk] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number);
      if (this.distTo(cx, cz, ax, az) > DROP_RADIUS) {
        this.disposeChunk(chunk);
        this.chunks.delete(key);
      }
    }

    // Build pass: collect missing chunks in range, nearest first.
    const c0x = Math.floor((ax - LOAD_RADIUS) / CHUNK_SIZE);
    const c1x = Math.floor((ax + LOAD_RADIUS) / CHUNK_SIZE);
    const c0z = Math.floor((az - LOAD_RADIUS) / CHUNK_SIZE);
    const c1z = Math.floor((az + LOAD_RADIUS) / CHUNK_SIZE);
    const missing: { cx: number; cz: number; d: number }[] = [];
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const d = this.distTo(cx, cz, ax, az);
        if (d <= LOAD_RADIUS && !this.chunks.has(`${cx},${cz}`)) missing.push({ cx, cz, d });
      }
    }
    missing.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(MAX_BUILDS_PER_UPDATE, missing.length); i++) {
      this.buildChunk(missing[i].cx, missing[i].cz);
    }
  }

  /** Floating-origin rebase: render origin moved by (dx, dz) in absolute terms. */
  applyOffset(dx: number, dz: number): void {
    this.originX += dx;
    this.originZ += dz;
    for (const chunk of this.chunks.values()) {
      chunk.group.position.x -= dx;
      chunk.group.position.z -= dz;
    }
  }

  get loadedCount(): number { return this.chunks.size; }

  private distTo(cx: number, cz: number, ax: number, az: number): number {
    const dx = (cx + 0.5) * CHUNK_SIZE - ax;
    const dz = (cz + 0.5) * CHUNK_SIZE - az;
    return Math.hypot(dx, dz);
  }

  private buildChunk(cx: number, cz: number): void {
    const centerX = (cx + 0.5) * CHUNK_SIZE; // absolute chunk center
    const centerZ = (cz + 0.5) * CHUNK_SIZE;

    // Ground: a plane displaced by the shared height field. Vertices are local
    // to the chunk center; heights are sampled at absolute coords, so shared
    // edge vertices of neighboring chunks get identical heights (no seams).
    const geom = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, SEGMENTS, SEGMENTS);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, this.terrain.heightAt(centerX + pos.getX(i), centerZ + pos.getZ(i)));
    }
    geom.computeVertexNormals();
    const ground = new THREE.Mesh(geom, this.groundMat);

    const group = new THREE.Group();
    group.add(ground);

    // Trees: one InstancedMesh per chunk, matrices set once at build time.
    const treeData = treesForChunk(cx, cz, this.worldSeed, this.terrain);
    let trees: THREE.InstancedMesh | null = null;
    if (treeData.length > 0) {
      trees = new THREE.InstancedMesh(this.treeGeom, this.treeMat, treeData.length);
      for (let i = 0; i < treeData.length; i++) {
        const t = treeData[i];
        // Unit cone is centered at origin; lift by height/2 so the base sits on the ground.
        this.dummy.position.set(t.x - centerX, t.y + t.height / 2, t.z - centerZ);
        this.dummy.scale.set(t.radius, t.height, t.radius);
        this.dummy.updateMatrix();
        trees.setMatrixAt(i, this.dummy.matrix);
      }
      trees.instanceMatrix.needsUpdate = true;
      group.add(trees);
    }

    group.position.set(centerX - this.originX, 0, centerZ - this.originZ);
    this.scene.add(group);
    this.chunks.set(`${cx},${cz}`, { group, ground, trees });
  }

  private disposeChunk(chunk: Chunk): void {
    this.scene.remove(chunk.group);
    chunk.ground.geometry.dispose(); // per-chunk geometry
    chunk.trees?.dispose();          // frees the instance buffer (geometry/material shared)
  }
}
