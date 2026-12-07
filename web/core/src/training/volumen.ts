/**
 * Volumen je Muskel = gewichtete Arbeitssätze: Hauptmuskel (`primary`) 1,0, Nebenmuskel (`secondary`) 0,5 je Satz
 * (Muskeln aus `data/muscles.json` bzw. `eigene_uebungen.muscles`). Zählt ein Muskel in beiden Listen, gilt der höhere Wert.
 * Es zählen erledigte Sätze außer Aufwärmsätzen; Cardio-Typen (zeit_cardio, distanz_zeit) zählen nicht, weil sie keinen
 * Kraftreiz je Muskel darstellen. Zielband für die Anzeige: 10–20 gewichtete Sätze je Muskel und Woche (ia_flows F6).
 * Woche = Montag bis Sonntag (ISO).
 */
import type { SatzTyp, TrackingTyp } from "../model/types.ts";
import { wochenStart } from "./streak.ts";
import { zaehltAlsArbeitssatz } from "./rekorde.ts";

export const GEWICHT_HAUPT = 1.0;
export const GEWICHT_NEBEN = 0.5;
export const ZIELBAND_SAETZE_WOCHE = { min: 10, max: 20 } as const;
const OHNE_VOLUMEN: ReadonlySet<TrackingTyp> = new Set<TrackingTyp>(["zeit_cardio", "distanz_zeit"]);

export interface MuskelZuordnung { primary?: readonly string[]; secondary?: readonly string[] }
export interface VolumenSatz {
  uebung_id: string;
  /** Datum des Trainings (YYYY-MM-DD). */
  datum: string;
  satz_typ?: SatzTyp;
  erledigt?: boolean | null;
  tracking?: TrackingTyp;
}

export type VolumenJeMuskel = Record<string, number>;

/** Gewichtete Satzzahl je Muskel für die gegebenen Sätze (alle, ohne Zeitfilter). */
export function volumenJeMuskel(saetze: readonly VolumenSatz[], muskeln: (uebung_id: string) => MuskelZuordnung | undefined): VolumenJeMuskel {
  const out: VolumenJeMuskel = {};
  for (const s of saetze) {
    if (!zaehltAlsArbeitssatz(s) || (s.tracking && OHNE_VOLUMEN.has(s.tracking))) continue;
    const m = muskeln(s.uebung_id);
    if (!m) continue;
    const je = new Map<string, number>();
    for (const x of m.secondary ?? []) je.set(x, GEWICHT_NEBEN);
    for (const x of m.primary ?? []) je.set(x, GEWICHT_HAUPT);
    for (const [k, w] of je) out[k] = (out[k] ?? 0) + w;
  }
  return out;
}

/** Volumen der Woche, die `datum` enthält (Montag–Sonntag). */
export function volumenWoche(saetze: readonly VolumenSatz[], muskeln: (uebung_id: string) => MuskelZuordnung | undefined, datum: string): VolumenJeMuskel {
  const start = wochenStart(datum);
  return volumenJeMuskel(saetze.filter((s) => wochenStart(s.datum) === start), muskeln);
}

export type VolumenStufe = "unter" | "im_ziel" | "ueber";
export function volumenStufe(saetze: number): VolumenStufe {
  return saetze < ZIELBAND_SAETZE_WOCHE.min ? "unter" : saetze > ZIELBAND_SAETZE_WOCHE.max ? "ueber" : "im_ziel";
}

/** `data/muscles.json` (Übungs-ID → {primary, secondary, …}) als Nachschlagefunktion. */
export function muskelnAusDaten(daten: Readonly<Record<string, MuskelZuordnung>>): (uebung_id: string) => MuskelZuordnung | undefined {
  return (id) => daten[id];
}
