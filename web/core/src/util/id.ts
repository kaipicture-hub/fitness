/** IDs: UUIDv7 (zeitsortiert, innerhalb einer Millisekunde monoton) und deterministische IDs (datenmodell.md §2). */

export type ZufallsBytes = (n: number) => Uint8Array;

export function standardZufall(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}

const HEX = "0123456789abcdef";
function hex(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += HEX[x >> 4]! + HEX[x & 15]!;
  return s;
}

/**
 * UUIDv7 nach RFC 9562 (Methode 1: 12-Bit-Zähler `rand_a`, bei gleicher ms erhöht).
 * Der Generator ist zustandsbehaftet, damit IDs eines Geräts streng aufsteigend sind.
 */
export function createUuidv7(now: () => number = Date.now, zufall: ZufallsBytes = standardZufall): () => string {
  let letzteMs = -1;
  let zaehler = 0;
  return () => {
    let ms = Math.max(now(), letzteMs);
    if (ms === letzteMs) {
      zaehler++;
      if (zaehler > 0xfff) {
        ms++;
        zaehler = zufall(2).reduce((a, x) => (a << 8) | x, 0) & 0x3ff;
      }
    } else {
      zaehler = zufall(2).reduce((a, x) => (a << 8) | x, 0) & 0x3ff;
    }
    letzteMs = ms;
    const b = new Uint8Array(16);
    let rest = ms;
    for (let i = 5; i >= 0; i--) {
      b[i] = rest % 256;
      rest = Math.floor(rest / 256);
    }
    b[6] = 0x70 | (zaehler >> 8);
    b[7] = zaehler & 0xff;
    const r = zufall(8);
    b[8] = 0x80 | (r[0]! & 0x3f);
    for (let i = 1; i < 8; i++) b[8 + i] = r[i]!;
    const h = hex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;

export function istDatum(s: unknown): s is string {
  if (typeof s !== "string" || !DATUM_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function datumPflicht(d: string): string {
  if (!istDatum(d)) throw new Error(`Ungültiges Datum: ${d}`);
  return d;
}

/** Deterministische IDs für „eine pro Schlüssel“-Tabellen. */
export const detId = {
  settings: (schluessel: string): string => schluessel,
  uebungEinstellungen: (uebungId: string): string => uebungId,
  fastenTag: (datum: string): string => `ft-${datumPflicht(datum)}`,
  fastenAusnahme: (datum: string): string => `fa-${datumPflicht(datum)}`,
  tagesziel: (gueltigAb: string): string => `tz-${datumPflicht(gueltigAb)}`,
} as const;
