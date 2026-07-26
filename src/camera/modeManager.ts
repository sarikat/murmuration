export type Mode = 'god' | 'hawk';

export class ModeManager {
  private _mode: Mode = 'god';
  constructor(private onChange: (m: Mode) => void) {}
  get mode(): Mode { return this._mode; }
  set(m: Mode): void {
    if (m === 'hawk') { console.info('Hawk mode is stubbed in Milestone 1.'); return; }
    this._mode = m;
    this.onChange(m);
  }
}
