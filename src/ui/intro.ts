import './intro.css';

/** Mouse + keyboard available? Flying needs pointer lock and keys. */
export function canFly(): boolean {
  return window.matchMedia('(any-pointer: fine)').matches;
}

/**
 * The public front door (ADR 0022): a title card over the God-mode view, a
 * Fly button, a link home, and a small hint after you've flown once. Touch-
 * only devices get "watch" instead of "fly". DOM only — never reads the sim.
 */
export class Intro {
  private readonly card = document.getElementById('intro')!;
  private readonly home = document.getElementById('home')!;
  private readonly hint = document.getElementById('hint')!;
  private flown = false;

  constructor(onFly: () => void) {
    if (!canFly()) this.card.classList.add('is-touch');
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
    this.hint.classList.toggle('is-hidden', flying || !this.flown);
  }
}
