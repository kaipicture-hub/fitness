/** Wiederholungsstrategie: exponentiell mit Jitter, Obergrenze, Vorgabe des Servers (Retry-After) hat Vorrang. */
export interface BackoffOptionen {
  startMs?: number;
  maxMs?: number;
  faktor?: number;
  /** Zufall 0..1 (Test: fest). */
  rnd?: () => number;
}

export class Backoff {
  private versuch = 0;
  private readonly start: number;
  private readonly max: number;
  private readonly faktor: number;
  private readonly rnd: () => number;

  constructor(o: BackoffOptionen = {}) {
    this.start = o.startMs ?? 2_000;
    this.max = o.maxMs ?? 15 * 60_000;
    this.faktor = o.faktor ?? 2;
    this.rnd = o.rnd ?? Math.random;
  }

  /** Nächste Wartezeit in ms: min(max, start·faktor^n) mit 50–100 % Jitter; `serverMs` (Retry-After) wirkt als Untergrenze. */
  naechste(serverMs?: number): number {
    const roh = Math.min(this.max, this.start * this.faktor ** this.versuch);
    this.versuch++;
    const mitJitter = Math.round(roh * (0.5 + 0.5 * this.rnd()));
    return Math.max(mitJitter, Math.min(serverMs ?? 0, 60 * 60_000));
  }

  get versuche(): number {
    return this.versuch;
  }

  zuruecksetzen(): void {
    this.versuch = 0;
  }
}
