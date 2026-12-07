/**
 * Geschätztes 1RM. Formeln:
 *   Epley   e1RM = Last × (1 + Wdh / 30)
 *   Brzycki e1RM = Last × 36 / (37 − Wdh)
 * Gültigkeitsbereich: ganze Wdh 1…10 (darüber werden beide Formeln unzuverlässig, Brzycki hat bei 37 einen Pol), Last > 0.
 * Bei genau 1 Wdh ist das 1RM die Last selbst. Außerhalb: `null` (kein Schätzwert, nie raten).
 * Option `reserve`: bei Wert wird zur Wdh die Reserve (RIR) addiert (Wdh bis zum Muskelversagen) – Standard aus, damit Rekorde einfach nachrechenbar bleiben.
 * Ergebnis auf 0,1 kg gerundet.
 */
import { istZahl, runde } from "./typen.ts";

export type E1rmFormel = "epley" | "brzycki";
export const E1RM_MAX_WDH = 10;

export interface E1rmOptionen {
  formel?: E1rmFormel;
  /** RIR des Satzes; wird nur beachtet, wenn `mitReserve` gesetzt ist. */
  rir?: number | null;
  mitReserve?: boolean;
}

export function e1rm(last_kg: number, wdh: number, opt: E1rmOptionen = {}): number | null {
  if (!istZahl(last_kg) || !istZahl(wdh) || last_kg <= 0 || !Number.isInteger(wdh) || wdh < 1) return null;
  let r = wdh;
  if (opt.mitReserve && istZahl(opt.rir) && opt.rir > 0) r = wdh + Math.floor(opt.rir);
  if (r > E1RM_MAX_WDH) return null;
  if (r === 1) return runde(last_kg, 0.1);
  const f = opt.formel ?? "epley";
  const w = f === "brzycki" ? (last_kg * 36) / (37 - r) : last_kg * (1 + r / 30);
  return runde(w, 0.1);
}

/** Kehrwert: Last für `wdh` Wiederholungen bei gegebenem 1RM (für Vorschläge, ohne Rundung auf Scheiben). */
export function lastAusE1rm(e1rm_kg: number, wdh: number, formel: E1rmFormel = "epley"): number | null {
  if (!istZahl(e1rm_kg) || e1rm_kg <= 0 || !Number.isInteger(wdh) || wdh < 1 || wdh > E1RM_MAX_WDH) return null;
  if (wdh === 1) return runde(e1rm_kg, 0.1);
  return runde(formel === "brzycki" ? (e1rm_kg * (37 - wdh)) / 36 : e1rm_kg / (1 + wdh / 30), 0.1);
}

/** RPE ↔ RIR (RPE 10 = 0 Wdh Reserve); RPE in 0,5-Schritten, RIR ganzzahlig. */
export const rirZuRpe = (rir: number): number => Math.min(10, Math.max(1, 10 - rir));
export const rpeZuRir = (rpe: number): number => Math.max(0, Math.round(10 - rpe));
