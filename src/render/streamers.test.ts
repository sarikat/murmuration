import { describe, it, expect } from 'vitest';
import { Streamer, STREAMER_POINTS, SAMPLE_SPACING, streamerHalfWidth, streamerAlpha } from './streamers';

const R = { x: 1, y: 0, z: 0 };

describe('Streamer', () => {
  it('the newest sample always sits exactly on the anchor (no gap at the body)', () => {
    const s = new Streamer();
    for (let i = 0; i < 50; i++) s.update({ x: 0, y: 0, z: i * 0.37 }, R);
    expect(s.pz[s.at(0)]).toBeCloseTo(49 * 0.37);
  });
  it('commits samples about SAMPLE_SPACING apart, capped at STREAMER_POINTS', () => {
    const s = new Streamer();
    for (let i = 0; i < 400; i++) s.update({ x: 0, y: 0, z: i * 0.1 }, R);
    expect(s.length).toBe(STREAMER_POINTS);
    const gap = s.pz[s.at(1)] - s.pz[s.at(2)];
    expect(gap).toBeGreaterThanOrEqual(SAMPLE_SPACING - 1e-4); // Float32 storage
    expect(gap).toBeLessThan(SAMPLE_SPACING + 0.11);
  });
  it('a hovering anchor does not pile up samples', () => {
    const s = new Streamer();
    for (let i = 0; i < 100; i++) s.update({ x: 0, y: 0, z: 0 }, R);
    expect(s.length).toBeLessThanOrEqual(2);
  });
  it('rebase shifts the whole path', () => {
    const s = new Streamer();
    for (let i = 0; i < 30; i++) s.update({ x: 100, y: 0, z: i }, R);
    const before = s.pz[s.at(3)];
    s.applyOffset(40, 10);
    expect(s.px[s.at(3)]).toBe(60);
    expect(s.pz[s.at(3)]).toBe(before - 10);
  });
  it('reset empties it', () => {
    const s = new Streamer();
    s.update({ x: 0, y: 0, z: 0 }, R); s.reset();
    expect(s.length).toBe(0);
  });
});

describe('ribbon profile', () => {
  it('tapers to nothing and fades out at the tail end', () => {
    expect(streamerHalfWidth(1, 0.4)).toBeCloseTo(0);
    expect(streamerAlpha(1)).toBeCloseTo(0);
    expect(streamerAlpha(0)).toBe(1);
    expect(streamerHalfWidth(0, 0.4)).toBeCloseTo(0.4);
  });
});
