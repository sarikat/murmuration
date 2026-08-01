export type Mode = 'god' | 'fly';

export class ModeManager {
  private _mode: Mode = 'god';
  constructor(private readonly onChange: (m: Mode) => void) {}
  get mode(): Mode { return this._mode; }
  set(m: Mode): void { if (m !== this._mode) { this._mode = m; this.onChange(m); } }
  toggle(): void { this.set(this._mode === 'god' ? 'fly' : 'god'); }
}
