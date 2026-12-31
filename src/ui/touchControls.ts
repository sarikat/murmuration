import './touch.css';
import { STICK, stickToControl, clampKnob, isTap } from '../input/touchStick';
import type { FlightController } from '../input/flightController';

export interface TouchHooks {
  flight: FlightController;
  fly(): void;
  land(): void;
  cycleMood(): void;
  /** Returns true when now muted. */
  toggleSound(): boolean;
}

/**
 * Phone and tablet controls (ADR 0023). DOM only — never reads the sim.
 *
 * Flying: put a thumb down anywhere and drag — a faint ring appears where it
 * landed and the bird steers toward the drag for as long as it's held. A quick
 * tap flaps. See-through buttons on the right: flap, and hold for faster.
 * Small chips along the top: change the light, lead or hunt, sound, land.
 *
 * Watching: the orbit view already handles touch (drag to look, pinch to
 * zoom); the chips offer the light, sound, and Fly once the title card is gone.
 */
export class TouchControls {
  private readonly root = el('div', 'touch-ui');
  private readonly zone = el('div', 'touch-zone');
  private readonly ring = el('div', 'touch-ring');
  private readonly knob = el('div', 'touch-knob');
  private readonly moodBtn: HTMLButtonElement;
  private readonly roleBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly flyBtn: HTMLButtonElement;

  private stickId: number | null = null;
  private ox = 0;
  private oy = 0;
  private downAt = 0;
  private travel = 0;
  private moodShown = '';

  constructor(private readonly hooks: TouchHooks) {
    const f = hooks.flight;
    this.ring.append(this.knob);
    this.zone.append(this.ring);

    const chips = el('div', 'touch-chips');
    this.moodBtn = chip('light', () => hooks.cycleMood());
    this.roleBtn = chip('hunt', () => { f.toggleRole(); this.showRole(); }, 'fly-only');
    this.soundBtn = chip('sound on', () => { this.soundBtn.textContent = hooks.toggleSound() ? 'sound off' : 'sound on'; });
    this.flyBtn = chip('fly', () => hooks.fly(), 'watch-only is-fly');
    const land = chip('land', () => hooks.land(), 'fly-only');
    chips.append(this.flyBtn, this.moodBtn, this.roleBtn, this.soundBtn, land);

    const acts = el('div', 'touch-acts fly-only');
    const faster = round('faster', 'touch-faster');
    const flap = round('flap', 'touch-flap');
    acts.append(faster, flap);

    flap.addEventListener('pointerdown', (e) => { e.preventDefault(); f.queueFlap(); pulse(flap); });
    faster.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      faster.setPointerCapture(e.pointerId);
      f.setBoost(true); faster.classList.add('is-held');
    });
    const release = () => { f.setBoost(false); faster.classList.remove('is-held'); };
    faster.addEventListener('pointerup', release);
    faster.addEventListener('pointercancel', release);

    this.zone.addEventListener('pointerdown', this.onDown);
    this.zone.addEventListener('pointermove', this.onMove);
    this.zone.addEventListener('pointerup', this.onUp);
    this.zone.addEventListener('pointercancel', this.onUp);
    // Long-press menus and text selection would interrupt a held thumb.
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());

    this.root.append(this.zone, chips, acts);
    document.body.append(this.root);
    this.showRole();
    this.setMode('god', false);
  }

  /** Called on every mode change. `flown`: the title card is gone for good. */
  setMode(mode: 'god' | 'fly', flown: boolean): void {
    this.root.classList.toggle('is-flying', mode === 'fly');
    this.flyBtn.classList.toggle('is-hidden', !flown);
    if (mode !== 'fly') this.endStick();
    this.showRole();
  }

  /** Per frame; only touches the DOM when the name changes. */
  showMood(name: string): void {
    if (name === this.moodShown) return;
    this.moodShown = name;
    this.moodBtn.textContent = `◐ ${name}`;
  }

  private showRole(): void {
    this.roleBtn.textContent = this.hooks.flight.role === 'peer' ? 'leading' : 'hunting';
  }

  private onDown = (e: PointerEvent) => {
    if (this.stickId !== null) return; // one steering thumb; others go to buttons
    e.preventDefault();
    this.stickId = e.pointerId;
    this.zone.setPointerCapture(e.pointerId);
    this.ox = e.clientX; this.oy = e.clientY;
    this.downAt = performance.now(); this.travel = 0;
    this.ring.style.transform = `translate(${this.ox}px, ${this.oy}px)`;
    this.knob.style.transform = 'translate(0px, 0px)';
    this.ring.classList.add('is-on');
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.stickId) return;
    const dx = e.clientX - this.ox, dy = e.clientY - this.oy;
    this.travel = Math.max(this.travel, Math.hypot(dx, dy));
    this.hooks.flight.setStick(stickToControl(dx, dy));
    const k = clampKnob(dx, dy, STICK.reach);
    this.knob.style.transform = `translate(${k.x}px, ${k.y}px)`;
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.stickId) return;
    if (isTap(performance.now() - this.downAt, this.travel)) this.hooks.flight.queueFlap();
    this.endStick();
  };

  private endStick(): void {
    this.stickId = null;
    this.hooks.flight.setStick(null);
    this.ring.classList.remove('is-on');
  }
}

function el(tag: string, cls: string): HTMLDivElement {
  const e = document.createElement(tag) as HTMLDivElement;
  e.className = cls;
  return e;
}

function chip(label: string, onTap: () => void, extra = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `touch-chip ${extra}`.trim();
  b.textContent = label;
  b.addEventListener('click', onTap);
  return b;
}

function round(label: string, cls: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `touch-round ${cls}`;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<span>${label}</span>`;
  return b;
}

function pulse(b: HTMLElement): void {
  b.classList.remove('is-pulse');
  void b.offsetWidth; // restart the animation
  b.classList.add('is-pulse');
}
