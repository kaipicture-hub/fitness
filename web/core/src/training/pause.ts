/**
 * Pausentimer-Dauer (automatisch nach jedem erledigten Satz, Einstellung `pause_auto`).
 * Rangfolge: Übung im Training (`workout_uebungen.pause_s`) > Übungs-Einstellung (`uebung_einstellungen.pause_s`)
 * > Standard je Tracking-Typ (`pause_standard_s`) > 90 s. Aufwärmsätze: halbe Dauer, mindestens 30 s (nie länger als die volle).
 * Keine Pause nach dem letzten Satz des Trainings. ±15 s: `anpassePause`, Grenzen 0…3600 s.
 */
import type { SatzTyp, TrackingTyp } from "../model/types.ts";
import { istZahl } from "./typen.ts";
import type { Zahl } from "./typen.ts";

export const PAUSE_FALLBACK_S = 90;
export const PAUSE_SCHRITT_S = 15;
export const PAUSE_MAX_S = 3600;

export interface PauseQuellen {
  tracking: TrackingTyp;
  satz_typ?: SatzTyp;
  workout_uebung_pause_s?: Zahl;
  einstellung_pause_s?: Zahl;
  standard_je_typ?: Partial<Record<TrackingTyp, number>> | null;
  /** Einstellung `pause_auto`. */
  auto?: boolean;
  letzter_satz_des_trainings?: boolean;
}

export function pauseDauer(q: PauseQuellen): number | null {
  if (q.auto === false || q.letzter_satz_des_trainings) return null;
  const pos = (x: unknown): x is number => istZahl(x) && x >= 0;
  const voll = [q.workout_uebung_pause_s, q.einstellung_pause_s, q.standard_je_typ?.[q.tracking]].find(pos) ?? PAUSE_FALLBACK_S;
  if (q.satz_typ === "aufwaerm") return Math.min(voll, Math.max(30, Math.round(voll / 2)));
  return Math.min(voll, PAUSE_MAX_S);
}

export function anpassePause(restS: number, deltaS: number): number {
  return Math.min(PAUSE_MAX_S, Math.max(0, Math.round(restS + deltaS)));
}
