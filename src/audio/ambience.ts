// Procedural ambience on Web Audio — no audio files. Two voices:
//  - wind: looped noise → low-pass (cutoff follows speed) → gain
//  - flock: looped noise → band-pass (wing-whoosh band) → flutter AM → gain
// Parameters come from the pure ambientMix(); this class only plumbs them in,
// with short ramps so nothing clicks.
import type { Mix } from './mix';

const RAMP = 0.25; // seconds — parameter glide time

export class Ambience {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private flockGain!: GainNode;
  private flutter!: OscillatorNode;
  private muted = false;

  /** Must be called from a user gesture (browser autoplay policy). Idempotent. */
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return; // no audio support: stay silent, never throw
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    // Brown-ish noise for wind (deep, soft), white for the wing hiss.
    const d = noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const hiss = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const h = hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;

    // Wind.
    const windSrc = ctx.createBufferSource(); windSrc.buffer = noise; windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();

    // Flock: band-passed hiss, amplitude-fluttered like thousands of wingbeats.
    const flockSrc = ctx.createBufferSource(); flockSrc.buffer = hiss; flockSrc.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1400; band.Q.value = 0.8;
    const am = ctx.createGain(); am.gain.value = 0.7;
    this.flutter = ctx.createOscillator(); this.flutter.frequency.value = 10;
    const depth = ctx.createGain(); depth.gain.value = 0.3;
    this.flutter.connect(depth).connect(am.gain);
    this.flockGain = ctx.createGain(); this.flockGain.gain.value = 0;
    flockSrc.connect(band).connect(am).connect(this.flockGain).connect(this.master);
    flockSrc.start(); this.flutter.start();
  }

  apply(m: Mix): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.windGain.gain.setTargetAtTime(m.windGain, t, RAMP);
    this.windFilter.frequency.setTargetAtTime(m.windCutoff, t, RAMP);
    this.flockGain.gain.setTargetAtTime(m.flockGain, t, RAMP);
    this.flutter.frequency.setTargetAtTime(m.flutterHz, t, RAMP);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    return this.muted;
  }
}
