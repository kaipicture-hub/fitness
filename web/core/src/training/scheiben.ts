/**
 * Plate-Calculator. Welche Scheiben pro Seite auf die Stange müssen, damit das Zielgewicht erreicht wird.
 * Läuft automatisch bei Übungen mit `gewicht_eingabe` = stange+scheiben (Eingabe = Gesamtgewicht inkl. Stange, Scheiben zu
 * gleichen Teilen auf beide Seiten) oder scheiben-einseitig (Eingabe = nur die Scheiben, alle auf einem Stangenende, z. B. Landmine).
 *
 * Verfügbare Scheiben sind konfigurierbar (`Scheibenkonfig`): Größen in kg, optional Anzahl Paare je Größe (Standard 8; bei
 * scheiben-einseitig zählt ein „Paar“ als zwei Scheiben, die auf dem einen Ende liegen dürfen).
 * Lösung: exakte Suche (beschränktes Rucksackproblem auf 0,01-kg-Raster), kein Greedy – damit auch ungewöhnliche
 * Scheibensätze (z. B. nur 2,5 / 2 / 1) die beste Annäherung liefern. Auswahl: kleinste Abweichung zum Ziel, dann
 * wenigste Scheiben, dann wenigste verschiedene Größen (gleiche Scheiben je Seite), dann lieber darunter als darüber.
 */
import type { GewichtModus } from "../model/types.ts";
import { istZahl, runde } from "./typen.ts";
import type { UebungsProfil } from "./typen.ts";

export type Scheibe = number | { kg: number; paare?: number };
export interface Scheibenkonfig {
  /** Stange in kg (Standard 20). Wird von Übung/Einstellung überschrieben, siehe `stangengewicht`. */
  stange_kg?: number;
  scheiben?: readonly Scheibe[];
}
export const STANDARD_STANGE_KG = 20;
export const STANDARD_SCHEIBEN_KG: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25];
export const STANDARD_PAARE = 8;
const MAX_ZIEL_KG = 1500;

export type PlatteFehler = "unter_stange" | "ziel_ungueltig" | "zu_gross" | "keine_scheiben";
export interface PlatteErgebnis {
  ok: boolean;
  fehler?: PlatteFehler;
  modus: "stange+scheiben" | "scheiben-einseitig";
  /** 2 = Scheiben je Seite gleich, 1 = alles auf einem Ende. */
  seiten: 1 | 2;
  stange_kg: number;
  ziel_kg: number;
  /** Tatsächlich ladbares Gesamtgewicht (bei scheiben-einseitig nur Scheiben). */
  erreicht_kg: number;
  /** erreicht − ziel (negativ = darunter). */
  differenz_kg: number;
  exakt: boolean;
  /** Scheiben je Seite (bzw. auf dem einen Ende), größte zuerst. */
  pro_seite: { kg: number; anzahl: number }[];
}

export function istScheibenUebung(profil: Pick<UebungsProfil, "gewicht_eingabe">, modus?: GewichtModus | null): boolean {
  const m = modus ?? profil.gewicht_eingabe;
  return m === "stange+scheiben" || m === "scheiben-einseitig";
}

/** Stange: Übungs-Einstellung > Übung > Konfiguration > 20 kg. */
export function stangengewicht(profil: Pick<UebungsProfil, "stangengewicht_kg">, einstellung?: { stangengewicht_kg?: number | null } | null, cfg?: Scheibenkonfig): number {
  for (const v of [einstellung?.stangengewicht_kg, profil.stangengewicht_kg, cfg?.stange_kg]) if (istZahl(v) && v > 0) return v;
  return STANDARD_STANGE_KG;
}

const E = 100; // Raster 0,01 kg
const KOSTE_SCHEIBE = 1000;
const einheiten = (kg: number): number => Math.round(kg * E);

function normalisiere(cfg: Scheibenkonfig | undefined, faktorPaar: number): { u: number; max: number }[] {
  const roh = cfg?.scheiben ?? STANDARD_SCHEIBEN_KG;
  const m = new Map<number, number>();
  for (const s of roh) {
    const kg = typeof s === "number" ? s : s.kg;
    const paare = typeof s === "number" ? STANDARD_PAARE : s.paare ?? STANDARD_PAARE;
    if (!istZahl(kg) || kg <= 0 || !istZahl(paare) || paare <= 0) continue;
    m.set(einheiten(kg), (m.get(einheiten(kg)) ?? 0) + Math.floor(paare) * faktorPaar);
  }
  return [...m.entries()].map(([u, max]) => ({ u, max })).sort((a, b) => b.u - a.u);
}

/** Beste Scheibenkombination für eine Seite/ein Ende mit Zielsumme `ziel_u` (Einheiten 0,01 kg). */
function besteKombination(ziel_u: number, plat: { u: number; max: number }[]): { summe: number; anzahl: number[] } {
  const grenze = Math.ceil(ziel_u) + (plat[0]?.u ?? 0);
  const n = plat.length;
  const INF = 1e9;
  let dp = new Float64Array(grenze + 1).fill(INF);
  dp[0] = 0;
  const wahl: Uint8Array[] = [];
  for (let i = 0; i < n; i++) {
    const p = plat[i]!;
    const nd = new Float64Array(grenze + 1).fill(INF);
    const w = new Uint8Array(grenze + 1);
    const maxC = Math.min(p.max, 255);
    for (let s = 0; s <= grenze; s++) {
      for (let c = 0; c <= maxC && c * p.u <= s; c++) {
        const v = dp[s - c * p.u]! + c * KOSTE_SCHEIBE + (c > 0 ? 1 : 0); // zuerst wenigste Scheiben, dann wenigste verschiedene Größen
        if (v < nd[s]!) { nd[s] = v; w[s] = c; }
      }
    }
    dp = nd;
    wahl.push(w);
  }
  let best = 0;
  for (let s = 0; s <= grenze; s++) {
    if (dp[s]! >= INF) continue;
    const dA = Math.abs(s - ziel_u), dB = Math.abs(best - ziel_u);
    if (dA < dB || (dA === dB && (dp[s]! < dp[best]! || (dp[s]! === dp[best]! && s < best)))) best = s;
  }
  const anzahl: number[] = new Array(n).fill(0);
  let s = best;
  for (let i = n - 1; i >= 0; i--) {
    const c = wahl[i]![s]!;
    anzahl[i] = c;
    s -= c * plat[i]!.u;
  }
  return { summe: best, anzahl };
}

/**
 * @param ziel_kg Eingabewert des Satzes (`gewicht_kg`), Bedeutung nach `modus`.
 */
export function berechneScheiben(ziel_kg: number, modus: "stange+scheiben" | "scheiben-einseitig", stange_kg: number, cfg?: Scheibenkonfig): PlatteErgebnis {
  const basis = { modus, seiten: (modus === "stange+scheiben" ? 2 : 1) as 1 | 2, stange_kg, ziel_kg, pro_seite: [] as { kg: number; anzahl: number }[] };
  const fail = (fehler: PlatteFehler, erreicht: number): PlatteErgebnis => ({ ...basis, ok: false, fehler, erreicht_kg: erreicht, differenz_kg: runde(erreicht - ziel_kg, 0.01), exakt: false });
  if (!istZahl(ziel_kg) || ziel_kg < 0) return fail("ziel_ungueltig", 0);
  if (ziel_kg > MAX_ZIEL_KG) return fail("zu_gross", 0);
  const plat = normalisiere(cfg, modus === "stange+scheiben" ? 1 : 2);
  if (plat.length === 0) return fail("keine_scheiben", modus === "stange+scheiben" ? stange_kg : 0);
  let zielSeite: number;
  if (modus === "stange+scheiben") {
    if (ziel_kg < stange_kg) return fail("unter_stange", stange_kg);
    zielSeite = (einheiten(ziel_kg) - einheiten(stange_kg)) / 2;
  } else {
    zielSeite = einheiten(ziel_kg);
  }
  const { summe, anzahl } = besteKombination(zielSeite, plat);
  const pro_seite = plat.map((p, i) => ({ kg: p.u / E, anzahl: anzahl[i]! })).filter((x) => x.anzahl > 0);
  const erreicht = modus === "stange+scheiben" ? runde(stange_kg + (2 * summe) / E, 0.01) : runde(summe / E, 0.01);
  const diff = runde(erreicht - ziel_kg, 0.01);
  return { ...basis, ok: true, pro_seite, erreicht_kg: erreicht, differenz_kg: diff, exakt: Math.abs(diff) < 0.005 };
}

/**
 * Automatischer Aufruf aus der Satzeingabe: `null`, wenn die Übung keine Scheiben nutzt (dann keinen Rechner zeigen).
 */
export function scheibenFuerSatz(
  profil: UebungsProfil,
  gewicht_kg: number,
  cfg?: Scheibenkonfig,
  opt: { modus?: GewichtModus | null; einstellung?: { stangengewicht_kg?: number | null } | null } = {},
): PlatteErgebnis | null {
  const modus = opt.modus ?? profil.gewicht_eingabe;
  if (modus !== "stange+scheiben" && modus !== "scheiben-einseitig") return null;
  return berechneScheiben(gewicht_kg, modus, stangengewicht(profil, opt.einstellung, cfg), cfg);
}
