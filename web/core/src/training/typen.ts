/** Gemeinsame Typen der Trainings-Logik (WP6). Alles reine Funktionen auf Klartext-Daten, kein Store-Zugriff. */
import type { GewichtModus, Satz, TrackingTyp } from "../model/types.ts";

export type Zahl = number | null | undefined;

/** Das, was die Logik von einer Übung braucht (Felder aus `exercises.json` bzw. `eigene_uebungen`). */
export interface UebungsProfil {
  tracking: TrackingTyp;
  gewicht_eingabe?: GewichtModus | null;
  koerpergewicht_anteil?: number | null;
  stangengewicht_kg?: number | null;
  unilateral?: boolean | null;
  gewicht_schritt_kg?: number | null;
}

/** Nur die Satz-Felder, die die Logik liest. `Satz` ist dazu zuweisbar. */
export interface SatzWerte {
  satz_typ?: Satz["satz_typ"];
  gewicht_kg?: Zahl;
  wdh?: Zahl;
  zusatz_kg?: Zahl;
  hilfe_kg?: Zahl;
  zeit_s?: Zahl;
  ziel_s?: Zahl;
  distanz_m?: Zahl;
  kcal?: Zahl;
  puls_avg?: Zahl;
  rir?: Zahl;
  rpe?: Zahl;
  widerstand?: string | null;
  widerstand_stufe?: boolean | null;
  intervall?: { arbeit_s?: Zahl; pause_s?: Zahl; runden?: Zahl } | null;
  erledigt?: boolean | null;
  /** Snapshot des Gewichtsmodus beim Satz (schlägt den Modus der Übung). */
  gewicht_modus?: GewichtModus | null;
}

export const istZahl = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Rundet auf `schritt` (Standard 0,1) kaufmännisch (halb nach oben), frei von Gleitkomma-Rauschen. */
export function runde(x: number, schritt = 0.1): number {
  const n = Math.floor(x / schritt + 0.5 + 1e-9);
  return Number((n * schritt).toFixed(6));
}
