/**
 * Effektive Last je Satz (datenmodell.md §4). Ergebnis in kg, `null` = keine Last bestimmbar.
 *
 * - gewicht_wdh / zeit_gewicht / distanz_gewicht: Wert × Faktor des `gewicht_modus`:
 *   gesamt 1 · pro-hand 2 · pro-seite 2 · stange+scheiben 1 (Wert enthält die Stange) · scheiben-einseitig 1 (Wert = Scheiben, ohne Stange).
 *   Gilt auch für einseitige (`unilateral`) Übungen (Opus-Abnahme 08.12.2026, datenmodell.md §4 bestätigt): Der Inhalt kodiert
 *   eine Hantel als `gesamt` (z. B. Einarm-Rudern) und zwei Hanteln als `pro-hand` (Split Squat, Step-up, Bulgarian Split
 *   Squat, B-Stance-RDL mit je einer Hantel pro Hand) – dort trägt das Arbeitsbein beide Hanteln, Faktor 2.
 * - wdh: Körpergewicht × Anteil + Zusatz, nur wenn Anteil vorhanden; ohne Anteil nur ein Zusatz > 0.
 * - koerpergewicht_plus: Körpergewicht × Anteil (fehlt der Anteil: 1,0) + Zusatz.
 * - assistiert: Körpergewicht × Anteil (fehlt: 1,0) − Hilfe, nie unter 0. Fortschritt = weniger Hilfe.
 * - zeit, zeit_cardio, distanz_zeit: keine Last.
 */
import type { GewichtModus } from "../model/types.ts";
import { istZahl, runde } from "./typen.ts";
import type { SatzWerte, UebungsProfil, Zahl } from "./typen.ts";

export type LastGrund = "keine_last" | "koerpergewicht_fehlt" | "wert_fehlt";
export interface Last {
  last_kg: number | null;
  /** Nur gesetzt, wenn `last_kg` null ist. */
  grund?: LastGrund;
  /** Faktor des Gewichtsmodus, der angewendet wurde (nur Gewichts-Typen). */
  faktor?: number;
  /** Körpergewichtsanteil der Last (nur KG-Typen). */
  koerper_kg?: number;
}

export function modusFaktor(modus: GewichtModus | null | undefined): number {
  return modus === "pro-hand" || modus === "pro-seite" ? 2 : 1;
}

const KEINE = (grund: LastGrund): Last => ({ last_kg: null, grund });

export function effektiveLast(profil: UebungsProfil, satz: SatzWerte, koerpergewicht_kg?: Zahl, modusSnapshot?: GewichtModus | null): Last {
  const kg = istZahl(koerpergewicht_kg) && koerpergewicht_kg > 0 ? koerpergewicht_kg : null;
  const zusatz = istZahl(satz.zusatz_kg) ? satz.zusatz_kg : 0;
  const anteil = istZahl(profil.koerpergewicht_anteil) && profil.koerpergewicht_anteil > 0 ? profil.koerpergewicht_anteil : null;
  switch (profil.tracking) {
    case "gewicht_wdh":
    case "zeit_gewicht":
    case "distanz_gewicht": {
      if (!istZahl(satz.gewicht_kg)) return KEINE("wert_fehlt");
      const faktor = modusFaktor(modusSnapshot ?? satz.gewicht_modus ?? profil.gewicht_eingabe);
      return { last_kg: runde(satz.gewicht_kg * faktor, 0.001), faktor };
    }
    case "wdh": {
      if (anteil === null) return zusatz > 0 ? { last_kg: zusatz } : KEINE("keine_last");
      if (kg === null) return KEINE("koerpergewicht_fehlt");
      return { last_kg: runde(kg * anteil + zusatz, 0.001), koerper_kg: runde(kg * anteil, 0.001) };
    }
    case "koerpergewicht_plus": {
      if (kg === null) return KEINE("koerpergewicht_fehlt");
      const k = kg * (anteil ?? 1);
      return { last_kg: runde(k + zusatz, 0.001), koerper_kg: runde(k, 0.001) };
    }
    case "assistiert": {
      if (kg === null) return KEINE("koerpergewicht_fehlt");
      if (!istZahl(satz.hilfe_kg)) return KEINE("wert_fehlt");
      const k = kg * (anteil ?? 1);
      return { last_kg: Math.max(0, runde(k - satz.hilfe_kg, 0.001)), koerper_kg: runde(k, 0.001) };
    }
    default:
      return KEINE("keine_last");
  }
}

/**
 * Satzvolumen in kg (Last × Wdh) für wiederholungsbasierte Typen; zeit_gewicht: Last × Sekunden (kg·s);
 * distanz_gewicht: Last × Meter (kg·m); sonst null. Je Übung nur untereinander vergleichbar.
 */
export function satzVolumen(profil: UebungsProfil, satz: SatzWerte, koerpergewicht_kg?: Zahl, modusSnapshot?: GewichtModus | null): number | null {
  const l = effektiveLast(profil, satz, koerpergewicht_kg, modusSnapshot).last_kg;
  if (l === null || l <= 0) return null;
  switch (profil.tracking) {
    case "gewicht_wdh":
    case "wdh":
    case "koerpergewicht_plus":
    case "assistiert":
      return istZahl(satz.wdh) ? runde(l * satz.wdh, 0.001) : null;
    case "zeit_gewicht":
      return istZahl(satz.zeit_s) ? runde(l * satz.zeit_s, 0.001) : null;
    case "distanz_gewicht":
      return istZahl(satz.distanz_m) ? runde(l * satz.distanz_m, 0.001) : null;
    default:
      return null;
  }
}
