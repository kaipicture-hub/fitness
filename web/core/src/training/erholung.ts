/**
 * Erholung je Muskel – einfaches, bewusst grobes Modell (Trainingshinweis, kein Medizinclaim).
 *
 * Je Training (`workout_id`) und Muskel: gewichtete Sätze s (Haupt 1,0 / Neben 0,5, ohne Aufwärmsätze, Regeln wie `volumen.ts`).
 * Volle Erholungszeit R des Muskels: groß 72 h, mittel 48 h, klein 36 h (Tabelle `ERHOLUNG_STUNDEN`; unbekannt = 48 h).
 * Erholungsdauer des Trainings: D = R × min(1,25; 0,25 + 0,75 × s / 8) – 8 gewichtete Sätze belasten voll, ein Satz wenig.
 * Zeit t = jetzt − letzter erledigter Satz des Trainings für diesen Muskel. Erholung = min(1; t / D) × 100 %.
 * Mehrere Trainings: der niedrigste Wert gilt. Nicht trainierte Muskeln und Trainings älter als D: 100 %.
 * Stufen für die Anzeige: bereit ≥ 85 %, teilweise 50–84 %, müde < 50 %.
 */
import { zaehltAlsArbeitssatz } from "./rekorde.ts";
import { GEWICHT_HAUPT, GEWICHT_NEBEN } from "./volumen.ts";
import type { MuskelZuordnung } from "./volumen.ts";
import type { TrackingTyp } from "../model/types.ts";
import { istZahl } from "./typen.ts";
import type { Zahl } from "./typen.ts";

const GROSS = ["brust", "latissimus", "oberer-ruecken", "unterer-ruecken", "quadrizeps", "beinbeuger", "gesaess"];
const KLEIN = ["bizeps", "trizeps", "unterarme", "waden", "schienbein", "bauch-gerade", "bauch-seitlich", "bauch-tief", "fussmuskeln", "halsbeuger", "wadenbeinmuskeln", "zwerchfell", "beckenboden", "saegemuskel"];
export const ERHOLUNG_STUNDEN: Readonly<Record<string, number>> = {
  ...Object.fromEntries(GROSS.map((m) => [m, 72])),
  ...Object.fromEntries(KLEIN.map((m) => [m, 36])),
};
export const ERHOLUNG_STANDARD_H = 48;
const VOLLE_SAETZE = 8;

export interface ErholungsSatz {
  uebung_id: string;
  workout_id: string;
  /** Abschlusszeit in ms (UTC). */
  erledigt_am: Zahl;
  satz_typ?: "aufwaerm" | "arbeit" | "drop" | "failure";
  erledigt?: boolean | null;
  tracking?: TrackingTyp;
}
export type ErholungsStufe = "bereit" | "teilweise" | "muede";
export interface MuskelErholung { prozent: number; stufe: ErholungsStufe; /** Stunden bis 100 %. */ rest_h: number }

export const erholungsStufe = (p: number): ErholungsStufe => (p >= 85 ? "bereit" : p >= 50 ? "teilweise" : "muede");

export function erholungJeMuskel(saetze: readonly ErholungsSatz[], muskeln: (uebung_id: string) => MuskelZuordnung | undefined, jetzt_ms: number): Record<string, MuskelErholung> {
  const je = new Map<string, { s: number; letzte: number }>(); // Schlüssel: muskel|workout
  for (const s of saetze) {
    if (!zaehltAlsArbeitssatz(s) || !istZahl(s.erledigt_am) || s.erledigt_am > jetzt_ms) continue;
    if (s.tracking === "zeit_cardio" || s.tracking === "distanz_zeit") continue;
    const m = muskeln(s.uebung_id);
    if (!m) continue;
    const g = new Map<string, number>();
    for (const x of m.secondary ?? []) g.set(x, GEWICHT_NEBEN);
    for (const x of m.primary ?? []) g.set(x, GEWICHT_HAUPT);
    for (const [k, w] of g) {
      const key = `${k}|${s.workout_id}`;
      const e = je.get(key) ?? { s: 0, letzte: 0 };
      e.s += w;
      e.letzte = Math.max(e.letzte, s.erledigt_am);
      je.set(key, e);
    }
  }
  const out: Record<string, MuskelErholung> = {};
  for (const [key, e] of je) {
    const muskel = key.slice(0, key.indexOf("|"));
    const R = ERHOLUNG_STUNDEN[muskel] ?? ERHOLUNG_STANDARD_H;
    const D = R * Math.min(1.25, 0.25 + (0.75 * e.s) / VOLLE_SAETZE);
    const t = (jetzt_ms - e.letzte) / 3_600_000;
    const anteil = Math.min(1, Math.max(0, t / D));
    const prozent = Math.round(anteil * 100);
    const rest_h = Math.max(0, Math.round((D - t) * 10) / 10);
    const alt = out[muskel];
    if (!alt || prozent < alt.prozent) out[muskel] = { prozent, stufe: erholungsStufe(prozent), rest_h };
  }
  return out;
}
