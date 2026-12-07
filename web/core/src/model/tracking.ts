/** Satzwerte je Tracking-Typ (datenmodell.md §4): Pflicht- und optionale Felder. Effektive Last: WP6. */
import type { TrackingTyp } from "./types.ts";

export interface TrackingSpec {
  pflicht: readonly string[];
  optional: readonly string[];
}

export const TRACKING: Readonly<Record<TrackingTyp, TrackingSpec>> = {
  gewicht_wdh: { pflicht: ["gewicht_kg", "wdh"], optional: ["widerstand"] },
  wdh: { pflicht: ["wdh"], optional: ["zusatz_kg", "widerstand"] },
  koerpergewicht_plus: { pflicht: ["wdh"], optional: ["zusatz_kg"] },
  assistiert: { pflicht: ["wdh", "hilfe_kg"], optional: [] },
  zeit: { pflicht: ["zeit_s"], optional: ["ziel_s"] },
  zeit_gewicht: { pflicht: ["gewicht_kg", "zeit_s"], optional: [] },
  distanz_zeit: { pflicht: ["distanz_m", "zeit_s"], optional: ["kcal", "puls_avg"] },
  distanz_gewicht: { pflicht: ["distanz_m", "gewicht_kg"], optional: ["zeit_s"] },
  zeit_cardio: { pflicht: ["zeit_s"], optional: ["kcal", "puls_avg", "intervall"] },
};

export const TRACKING_TYPEN = Object.keys(TRACKING) as TrackingTyp[];
export const GEWICHT_MODI = ["gesamt", "pro-hand", "pro-seite", "stange+scheiben", "scheiben-einseitig"] as const;
export const UEBUNGS_TYPEN = ["kraft", "hiit", "dehnen", "cardio", "reha", "aufwaermen", "mobilitaet", "faszien", "balance"] as const;

/** Fehlende Pflichtwerte eines abgeschlossenen Satzes. */
export function fehlendeSatzwerte(tracking: TrackingTyp, satz: Record<string, unknown>): string[] {
  return TRACKING[tracking].pflicht.filter((f) => typeof satz[f] !== "number" || !Number.isFinite(satz[f] as number));
}
