import './intro.css';

/** No mouse or trackpad at all — a phone or tablet. These get the on-screen
 *  touch controls (ADR 0023) instead of pointer lock and keys. */
export function isTouchOnly(): boolean {
  return !window.matchMedia('(any-pointer: fine)').matches;
}

/**
 * The public front door (ADR 0022): a title card over the God-mode view, a
 * Fly button, a link home, and a small hint after you've flown once. Touch-
 * only devices get touch instructions instead of keys, and their on-screen
 * chips replace the hint (ADR 0023). DOM only — never reads the sim.
 */
export class Intro {
  private readonly card = document.getElementById('intro')!;
  private readonly home = document.getElementById('home')!;
  private readonly hint = document.getElementById('hint')!;
  private flown = false;
  private readonly touch = isTouchOnly();

  constructor(onFly: () => void) {
    if (this.touch) this.card.classList.add('is-touch');
    const btn = this.card.querySelector<HTMLButtonElement>('.fly')!;
    btn.addEventListener('click', (e) => { e.stopPropagation(); onFly(); });
    this.hint.classList.add('is-hidden');
  }

  /** Called on every mode change. */
  setMode(mode: 'god' | 'fly'): void {
    const flying = mode === 'fly';
    if (flying) this.flown = true;
    this.card.classList.toggle('is-hidden', flying || this.flown);
    this.home.classList.toggle('is-hidden', flying);
    this.hint.classList.toggle('is-hidden', flying || !this.flown || this.touch);
  }

  get hasFlown(): boolean { return this.flown; }
}
