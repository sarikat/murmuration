import type { BoidsConfig } from '../sim/flock';
import type { Influence } from '../sim/influence';

type NumKey = 'separationWeight' | 'alignmentWeight' | 'cohesionWeight' | 'maxSpeed' | 'perceptionRadius';

export class Cockpit {
  private readonly pol = document.getElementById('pol')!;
  private readonly nnd = document.getElementById('nnd')!;
  private readonly fps = document.getElementById('fps')!;

  constructor(cfg: BoidsConfig, influence: Influence) {
    (['separationWeight', 'alignmentWeight', 'cohesionWeight', 'maxSpeed', 'perceptionRadius'] as NumKey[])
      .forEach((k) => this.bind(k, (v) => { (cfg[k] as number) = v; }));
    this.bind('fearRadius', (v) => { influence.radius = v; });
    document.getElementById('count')!.textContent = String(cfg.count);
  }

  private bind(id: string, apply: (v: number) => void): void {
    const input = document.getElementById(id) as HTMLInputElement | null;
    const label = document.getElementById(`${id}-val`);
    if (!input) return;
    const sync = () => { const v = parseFloat(input.value); apply(v); if (label) label.textContent = input.value; };
    input.addEventListener('input', sync);
    sync();
  }

  showMetrics(polarization: number, nnDist: number, fps: number): void {
    this.pol.textContent = polarization.toFixed(3);
    this.nnd.textContent = nnDist.toFixed(1);
    this.fps.textContent = String(fps);
  }
}
