// Golden fingerprints: lock the EXACT numerical output of the sim for fixed
// seeds + scripted inputs. Determinism tests (same seed twice) cannot catch a
// refactor that changes the arithmetic; these can. If a fingerprint changes,
// the sim's behaviour changed — that must be a deliberate, ADR-backed decision,
// after which you update the constant here.
// History: peer 'be158c32' → '2e43d025' (ADR 0018, M3 peer leadership).
import { describe, it, expect } from 'vitest';
import { Flock, defaultConfig } from './flock';
import { makeInfluence } from './influence';
import { PlayerBird, defaultPlayerConfig } from './playerBird';

/** FNV-1a over the raw float bits — any bit flip changes the hash. */
export function fingerprint(...arrays: (Float32Array | Float64Array)[]): string {
  let h = 0x811c9dc5;
  for (const a of arrays) {
    const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const spawn = { count: 300, seed: 7, home: { x: 0, y: 0, z: 0 }, halfX: 220, halfY: 130, halfZ: 220, floorY: -60 };

function flockPrint(role: 'predator' | 'peer' | null): string {
  const f = new Flock({ ...defaultConfig }, spawn);
  for (let s = 0; s < 240; s++) {
    const inf = role
      ? makeInfluence({ active: true, role, radius: 120, weight: 3,
          pos: { x: Math.sin(s / 20) * 80, y: 10, z: Math.cos(s / 25) * 60 },
          vel: { x: 40, y: 0, z: 20 } })
      : undefined;
    f.step(1 / 60, inf);
  }
  return fingerprint(f.posX, f.posY, f.posZ, f.velX, f.velY, f.velZ);
}

describe('golden sim fingerprints', () => {
  it('flock, no influence', () => expect(flockPrint(null)).toBe(GOLDEN.none));
  it('flock, predator', () => expect(flockPrint('predator')).toBe(GOLDEN.predator));
  it('flock, peer', () => expect(flockPrint('peer')).toBe(GOLDEN.peer));
  it('player bird scripted flight', () => {
    const b = new PlayerBird(defaultPlayerConfig, { y: 100 });
    for (let s = 0; s < 600; s++) {
      b.step(1 / 60, { yaw: Math.sin(s / 50), pitch: Math.cos(s / 70) * 0.5, throttle: s % 200 < 100 ? 1 : 0, flap: s % 45 === 0 });
    }
    expect(fingerprint(new Float64Array([b.pos.x, b.pos.y, b.pos.z, b.yaw, b.pitch, b.roll, b.speed]))).toBe(GOLDEN.player);
  });
});

const GOLDEN = { none: 'd2f12f25', predator: '768d3620', peer: '2e43d025', player: 'e0a78fc0' };
