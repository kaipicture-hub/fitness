/**
 * Satzwerte je Tracking-Typ: Validierung und Anzeige (datenmodell.md §4, ia_flows.md §3).
 * Pflicht-/optionale Felder kommen aus `model/tracking.ts` (WP3); hier kommen Wertebereiche, Einheiten und Text dazu.
 */
import { TRACKING } from "../model/tracking.ts";
import type { TrackingTyp } from "../model/types.ts";
import { dauerText, distanzText, gewichtText, paceSekProKm, paceText, zahlDe } from "./einheiten.ts";
import type { GewichtsEinheit } from "./einheiten.ts";
import { effektiveLast, modusFaktor } from "./last.ts";
import { istZahl } from "./typen.ts";
import type { SatzWerte, UebungsProfil, Zahl } from "./typen.ts";

interface Bereich { min: number; max: number; ganz?: boolean; schritt?: number }

/** Zulässige Wertebereiche (Einheiten: kg, s, m). Für erledigte Pflichtfelder gilt zusätzlich `PFLICHT_MIN`. */
export const BEREICHE: Readonly<Record<string, Bereich>> = {
  gewicht_kg: { min: 0, max: 1000 },
  wdh: { min: 0, max: 1000, ganz: true },
  zusatz_kg: { min: -200, max: 500 },
  hilfe_kg: { min: 0, max: 300 },
  zeit_s: { min: 0, max: 86_400 },
  ziel_s: { min: 1, max: 86_400 },
  distanz_m: { min: 0, max: 1_000_000 },
  kcal: { min: 0, max: 20_000 },
  puls_avg: { min: 30, max: 250 },
  rir: { min: 0, max: 10, ganz: true },
  rpe: { min: 1, max: 10, schritt: 0.5 },
};
/** Ein erledigter Satz braucht Pflichtwerte über diesem Minimum (exklusiv) bzw. ab diesem (inklusiv, `>=`). */
const PFLICHT_POSITIV: ReadonlySet<string> = new Set(["wdh", "zeit_s", "distanz_m"]);

export type FehlerCode = "fehlt" | "keine_zahl" | "zu_klein" | "zu_gross" | "nicht_ganzzahlig" | "falscher_schritt" | "intervall_ungueltig";
export interface WertFehler { feld: string; code: FehlerCode }
export interface WertHinweis { feld: string; code: "nicht_fuer_typ" | "rir_rpe_abweichend" }
export interface Pruefung { ok: boolean; fehler: WertFehler[]; hinweise: WertHinweis[] }

const FELDER_ZAHL = ["gewicht_kg", "wdh", "zusatz_kg", "hilfe_kg", "zeit_s", "ziel_s", "distanz_m", "kcal", "puls_avg"] as const;

function pruefeZahl(feld: string, v: unknown, fehler: WertFehler[]): void {
  const b = BEREICHE[feld];
  if (!b) return;
  if (!istZahl(v)) return void fehler.push({ feld, code: "keine_zahl" });
  if (v < b.min) return void fehler.push({ feld, code: "zu_klein" });
  if (v > b.max) return void fehler.push({ feld, code: "zu_gross" });
  if (b.ganz && !Number.isInteger(v)) return void fehler.push({ feld, code: "nicht_ganzzahlig" });
  if (b.schritt && Math.abs(v / b.schritt - Math.round(v / b.schritt)) > 1e-9) fehler.push({ feld, code: "falscher_schritt" });
}

/**
 * Prüft die Werte eines Satzes. Vorhandene Werte (nicht null/undefined) werden immer auf ihren Bereich geprüft.
 * Ist der Satz erledigt (`satz.erledigt` oder Option `erledigt`), müssen alle Pflichtwerte des Typs da sein;
 * wdh, zeit_s und distanz_m müssen dann > 0 sein. Werte, die nicht zum Typ gehören, ergeben nur einen Hinweis.
 */
export function validiereSatz(tracking: TrackingTyp, satz: SatzWerte, opt: { erledigt?: boolean } = {}): Pruefung {
  const spec = TRACKING[tracking];
  const erledigt = opt.erledigt ?? satz.erledigt === true;
  const fehler: WertFehler[] = [];
  const hinweise: WertHinweis[] = [];
  const erlaubt = new Set<string>([...spec.pflicht, ...spec.optional]);

  for (const f of FELDER_ZAHL) {
    const v = satz[f];
    const da = v !== null && v !== undefined;
    if (da) {
      pruefeZahl(f, v, fehler);
      if (!erlaubt.has(f)) hinweise.push({ feld: f, code: "nicht_fuer_typ" });
    }
  }
  for (const f of ["rir", "rpe"] as const) if (satz[f] !== null && satz[f] !== undefined) pruefeZahl(f, satz[f], fehler);
  if (satz.intervall) {
    const iv = satz.intervall;
    const ok = (x: Zahl, min: number, ganz = false): boolean => x === null || x === undefined || (istZahl(x) && x >= min && x <= 86_400 && (!ganz || Number.isInteger(x)));
    if (!ok(iv.arbeit_s, 1) || !ok(iv.pause_s, 0) || !ok(iv.runden, 1, true)) fehler.push({ feld: "intervall", code: "intervall_ungueltig" });
    if (!erlaubt.has("intervall")) hinweise.push({ feld: "intervall", code: "nicht_fuer_typ" });
  }
  if (istZahl(satz.rir) && istZahl(satz.rpe) && Math.abs(10 - satz.rir - satz.rpe) > 0.5) hinweise.push({ feld: "rpe", code: "rir_rpe_abweichend" });

  if (erledigt) {
    for (const f of spec.pflicht) {
      const v = (satz as Record<string, unknown>)[f];
      if (v === null || v === undefined) fehler.push({ feld: f, code: "fehlt" });
      else if (istZahl(v) && PFLICHT_POSITIV.has(f) && v <= 0) fehler.push({ feld: f, code: "zu_klein" });
    }
  }
  return { ok: fehler.length === 0, fehler, hinweise };
}

// ---- Anzeige ---------------------------------------------------------------------------------------------

export type HinweisArt = "je_hand" | "je_seite" | "inkl_stange" | "scheiben_einseitig" | "effektiv" | "tempo" | "intervall";
export interface SatzAnzeige {
  /** Kurztext für Tabellenzelle/Toast, z. B. `47,5 kg × 10`. Ohne Fließtext; Wörter dazu liefert die UI (`ui/texte.de.json`). */
  text: string;
  /** Zusatzinfo; die UI übersetzt `art` in „je Hand“, „effektiv 57 kg“ usw. `wert` ist fertig formatiert. */
  hinweis?: { art: HinweisArt; wert?: string };
}
export interface AnzeigeOptionen {
  einheit?: GewichtsEinheit;
  koerpergewicht_kg?: Zahl;
  /** Snapshot `satz.gewicht_modus`; sonst Modus der Übung. */
  gewicht_modus?: UebungsProfil["gewicht_eingabe"];
}

const g = (kg: number, e: GewichtsEinheit): string => gewichtText(kg, e);
const vz = (kg: number, e: GewichtsEinheit): string => (kg < 0 ? "−" : "+") + g(Math.abs(kg), e);

export function anzeigeSatz(profil: UebungsProfil, satz: SatzWerte, opt: AnzeigeOptionen = {}): SatzAnzeige {
  const e = opt.einheit ?? "kg";
  const modus = opt.gewicht_modus ?? profil.gewicht_eingabe ?? "gesamt";
  const wdh = istZahl(satz.wdh) ? zahlDe(satz.wdh, 0) : "–";
  const stufe = satz.widerstand ? ` · ${satz.widerstand}` : "";
  const last = (): number | null => effektiveLast(profil, satz, opt.koerpergewicht_kg, modus).last_kg;
  switch (profil.tracking) {
    case "gewicht_wdh": {
      const w = istZahl(satz.gewicht_kg) ? g(satz.gewicht_kg, e) : "–";
      const text = `${w} × ${wdh}${stufe}`;
      if (!istZahl(satz.gewicht_kg)) return { text };
      if (modusFaktor(modus, profil.unilateral) === 2) return { text, hinweis: { art: modus === "pro-seite" ? "je_seite" : "je_hand", wert: g(satz.gewicht_kg * 2, e) } };
      if (modus === "stange+scheiben") return { text, hinweis: { art: "inkl_stange" } };
      if (modus === "scheiben-einseitig") return { text, hinweis: { art: "scheiben_einseitig" } };
      return { text };
    }
    case "wdh": {
      const z = istZahl(satz.zusatz_kg) && satz.zusatz_kg !== 0 ? `${vz(satz.zusatz_kg, e)} × ` : "";
      return { text: z ? `${z}${wdh}${stufe}` : `${wdh} Wdh${stufe}` };
    }
    case "koerpergewicht_plus": {
      const z = istZahl(satz.zusatz_kg) && satz.zusatz_kg !== 0 ? `${vz(satz.zusatz_kg, e)} × ${wdh}` : `${wdh} Wdh`;
      const l = last();
      return l === null ? { text: z } : { text: z, hinweis: { art: "effektiv", wert: g(l, e) } };
    }
    case "assistiert": {
      const h = istZahl(satz.hilfe_kg) ? `−${g(satz.hilfe_kg, e)}` : "–";
      const l = last();
      return l === null ? { text: `${h} × ${wdh}` } : { text: `${h} × ${wdh}`, hinweis: { art: "effektiv", wert: g(l, e) } };
    }
    case "zeit":
      return { text: istZahl(satz.zeit_s) ? dauerText(satz.zeit_s) + (istZahl(satz.ziel_s) ? ` / ${dauerText(satz.ziel_s)}` : "") : "–" };
    case "zeit_gewicht":
      return { text: `${istZahl(satz.gewicht_kg) ? g(satz.gewicht_kg, e) : "–"} · ${istZahl(satz.zeit_s) ? dauerText(satz.zeit_s) : "–"}` };
    case "distanz_zeit": {
      const d = istZahl(satz.distanz_m) ? distanzText(satz.distanz_m) : "–";
      const z = istZahl(satz.zeit_s) ? dauerText(satz.zeit_s) : "–";
      const p = istZahl(satz.distanz_m) && istZahl(satz.zeit_s) ? paceSekProKm(satz.distanz_m, satz.zeit_s) : null;
      return p === null ? { text: `${d} · ${z}` } : { text: `${d} · ${z}`, hinweis: { art: "tempo", wert: paceText(p) } };
    }
    case "distanz_gewicht": {
      const text = `${istZahl(satz.gewicht_kg) ? g(satz.gewicht_kg, e) : "–"} · ${istZahl(satz.distanz_m) ? distanzText(satz.distanz_m) : "–"}`;
      return modusFaktor(modus, profil.unilateral) === 2 && istZahl(satz.gewicht_kg)
        ? { text, hinweis: { art: "je_hand", wert: g(satz.gewicht_kg * 2, e) } }
        : { text };
    }
    case "zeit_cardio": {
      const text = istZahl(satz.zeit_s) ? dauerText(satz.zeit_s) : "–";
      const iv = satz.intervall;
      if (iv && istZahl(iv.arbeit_s)) {
        const r = istZahl(iv.runden) ? `${zahlDe(iv.runden, 0)} × ` : "";
        return { text, hinweis: { art: "intervall", wert: `${r}${dauerText(iv.arbeit_s)}/${dauerText(iv.pause_s ?? 0)}` } };
      }
      return { text };
    }
  }
}

/** Anstrengung als Text je Skala (Einstellung `anstrengung`): RIR bevorzugt, sonst RPE; fehlt der Wert der Skala, wird umgerechnet. */
export function anstrengungText(satz: SatzWerte, skala: "rir" | "rpe" | "aus"): string | null {
  if (skala === "aus") return null;
  if (skala === "rir") {
    if (istZahl(satz.rir)) return `RIR ${zahlDe(satz.rir, 0)}`;
    return istZahl(satz.rpe) ? `RIR ${zahlDe(Math.max(0, Math.round(10 - satz.rpe)), 0)}` : null;
  }
  if (istZahl(satz.rpe)) return `RPE ${zahlDe(satz.rpe, 1)}`;
  return istZahl(satz.rir) ? `RPE ${zahlDe(Math.min(10, Math.max(1, 10 - satz.rir)), 1)}` : null;
}
