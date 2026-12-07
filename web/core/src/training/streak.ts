/**
 * Wochen-Streak: Anzahl aufeinanderfolgender Wochen (Montag–Sonntag, ISO), in denen das Wochenziel erreicht wurde.
 * - Gezählt werden beendete Trainings (je Eintrag ein Training, auch mehrere am selben Tag).
 * - Die laufende Woche zählt mit, sobald das Ziel erreicht ist; solange sie noch offen ist, bricht sie die Serie nicht.
 * - Wochen in `ausgesetzt` (Montag-Datum oder beliebiger Tag der Woche; z. B. Urlaub, Krankheit) werden übersprungen:
 *   sie zählen nicht und unterbrechen nicht.
 * - Das Wochenziel kommt aus der Einstellung `wochenziel` (Standard 3).
 */
const MS_TAG = 86_400_000;

export function tagNummer(datum: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datum);
  if (!m) throw new RangeError(`Ungültiges Datum: ${datum}`);
  const t = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
  const d = new Date(t);
  if (d.getUTCFullYear() !== +m[1]! || d.getUTCMonth() !== +m[2]! - 1 || d.getUTCDate() !== +m[3]!) throw new RangeError(`Ungültiges Datum: ${datum}`);
  return Math.round(t / MS_TAG);
}
export function datumAusTagNummer(n: number): string {
  return new Date(n * MS_TAG).toISOString().slice(0, 10);
}
/** Wochentag ISO: 1 = Montag … 7 = Sonntag. */
export function isoWochentag(datum: string): number {
  return ((((tagNummer(datum) + 3) % 7) + 7) % 7) + 1; // 1970-01-01 war ein Donnerstag
}
export function wochenStart(datum: string): string {
  return datumAusTagNummer(tagNummer(datum) - (isoWochentag(datum) - 1));
}
export function addiereTage(datum: string, tage: number): string {
  return datumAusTagNummer(tagNummer(datum) + tage);
}

export interface WochenStreak {
  /** Aktuelle Serie in Wochen. */
  aktuell: number;
  /** Längste Serie im übergebenen Zeitraum. */
  laengste: number;
  diese_woche: { start: string; anzahl: number; ziel: number; erfuellt: boolean };
}

export function wochenStreak(trainingsDaten: readonly string[], heute: string, wochenziel = 3, ausgesetzt: readonly string[] = []): WochenStreak {
  const ziel = Math.max(1, Math.floor(wochenziel));
  const proWoche = new Map<number, number>();
  for (const d of trainingsDaten) {
    const w = tagNummer(wochenStart(d));
    proWoche.set(w, (proWoche.get(w) ?? 0) + 1);
  }
  const skip = new Set(ausgesetzt.map((d) => tagNummer(wochenStart(d))));
  const jetzt = tagNummer(wochenStart(heute));
  const anzahl = proWoche.get(jetzt) ?? 0;
  const erfuellt = anzahl >= ziel;

  let aktuell = 0;
  const alle = [...proWoche.keys()];
  const ersteWoche = alle.length ? Math.min(...alle) : jetzt;
  for (let w = erfuellt ? jetzt : jetzt - 7; w >= ersteWoche; w -= 7) {
    if (skip.has(w)) continue;
    if ((proWoche.get(w) ?? 0) >= ziel) aktuell++;
    else break;
  }
  let laengste = 0, lauf = 0;
  for (let w = ersteWoche; w <= jetzt; w += 7) {
    if (skip.has(w)) continue;
    if ((proWoche.get(w) ?? 0) >= ziel) laengste = Math.max(laengste, ++lauf);
    else if (w === jetzt) continue; // offene laufende Woche
    else lauf = 0;
  }
  return { aktuell, laengste, diese_woche: { start: datumAusTagNummer(jetzt), anzahl, ziel, erfuellt } };
}
