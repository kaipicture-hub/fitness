/**
 * Hybrid Logical Clock (sync.md §3). Format: "<ms 12 hex>-<zähler 4 hex>-<geräte-hash 8 hex>",
 * lexikografisch total geordnet (feste Breite, Kleinbuchstaben).
 */

export const HLC_RE = /^[0-9a-f]{12}-[0-9a-f]{4}-[0-9a-f]{8}$/;
export const MAX_ZAEHLER = 0xffff;
/** Server und Client lehnen HLCs ab, die mehr als 24 h in der Zukunft liegen. */
export const MAX_ZUKUNFT_MS = 24 * 60 * 60 * 1000;

export interface HlcTeile {
  ms: number;
  zaehler: number;
  geraet: string;
}

export function istHlc(s: unknown): s is string {
  return typeof s === "string" && HLC_RE.test(s);
}

export function formatHlc(ms: number, zaehler: number, geraetHash: string): string {
  return `${ms.toString(16).padStart(12, "0")}-${zaehler.toString(16).padStart(4, "0")}-${geraetHash}`;
}

export function parseHlc(h: string): HlcTeile {
  if (!istHlc(h)) throw new Error(`Ungültige HLC: ${h}`);
  return { ms: parseInt(h.slice(0, 12), 16), zaehler: parseInt(h.slice(13, 17), 16), geraet: h.slice(18) };
}

/** Lexikografischer Vergleich (<0, 0, >0). */
export function vergleicheHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 8 Hex-Zeichen aus der Geräte-ID (FNV-1a, 32 Bit). Kein Sicherheitsmerkmal, nur Gleichstands-Auflösung. */
export function geraeteHash(geraetId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < geraetId.length; i++) {
    h ^= geraetId.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** Prüft die Uhr-Schutzregel: HLC darf höchstens `MAX_ZUKUNFT_MS` nach der Referenzzeit liegen. */
export function hlcPlausibel(h: string, referenzMs: number, maxZukunftMs = MAX_ZUKUNFT_MS): boolean {
  if (!istHlc(h)) return false;
  return parseHlc(h).ms <= referenzMs + maxZukunftMs;
}

export class HlcUhr {
  readonly geraetHash: string;
  private ms = 0;
  private zaehler = 0;
  /** Korrektur aus `server_time_ms - lokale Zeit` (sync.md Uhr-Schutz). */
  private offsetMs = 0;

  private readonly jetzt: () => number;

  constructor(geraetId: string, jetzt: () => number = Date.now, letzte?: string) {
    this.jetzt = jetzt;
    this.geraetHash = geraeteHash(geraetId);
    if (letzte && istHlc(letzte)) {
      const t = parseHlc(letzte);
      this.ms = t.ms;
      this.zaehler = t.zaehler;
    }
  }

  /** Korrigierte lokale Zeit in ms. */
  zeit(): number {
    return this.jetzt() + this.offsetMs;
  }

  setzeOffset(ms: number): void {
    this.offsetMs = ms;
  }

  /**
   * A3.1 (WP7): Setzt den Zustand der Uhr auf `hoechsteGueltige` (die höchste bekannte HLC, die der Server noch akzeptiert,
   * also ≤ Serverzeit + 24 h) zurück; `null` = Anfangszustand. Ohne das bliebe `ms` nach einer abgelehnten Zukunfts-HLC
   * in der Zukunft (tick() ist monoton) und alle Folgeänderungen würden ebenfalls abgelehnt.
   */
  zuruecksetzen(hoechsteGueltige: string | null): void {
    if (hoechsteGueltige === null) {
      this.ms = 0;
      this.zaehler = 0;
      return;
    }
    const t = parseHlc(hoechsteGueltige);
    this.ms = t.ms;
    this.zaehler = t.zaehler;
  }

  get offset(): number {
    return this.offsetMs;
  }

  /** Zuletzt vergebene/beobachtete HLC (für Persistenz); null, solange keine existiert. */
  get letzte(): string | null {
    return this.ms === 0 && this.zaehler === 0 ? null : formatHlc(this.ms, this.zaehler, this.geraetHash);
  }

  /** Neue HLC für ein lokales Ereignis. Streng monoton. */
  tick(): string {
    const phys = Math.floor(this.zeit());
    if (phys > this.ms) {
      this.ms = phys;
      this.zaehler = 0;
    } else {
      this.erhoehe();
    }
    return formatHlc(this.ms, this.zaehler, this.geraetHash);
  }

  /** Empfang: lokale Uhr wird mindestens auf `empfangen` angehoben (hlc = max(lokal, empfangen) + 1 beim nächsten tick). */
  beobachte(empfangen: string): void {
    const r = parseHlc(empfangen);
    if (r.ms > this.ms || (r.ms === this.ms && r.zaehler > this.zaehler)) {
      this.ms = r.ms;
      this.zaehler = r.zaehler;
    }
  }

  private erhoehe(): void {
    if (this.zaehler >= MAX_ZAEHLER) {
      this.ms += 1;
      this.zaehler = 0;
    } else {
      this.zaehler += 1;
    }
  }
}
