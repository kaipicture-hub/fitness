/**
 * Fasten: Tagestyp-Auflösung, Ausnahmen-Prüfung, Fasttag-Ziel (FACHGRUNDLAGEN.md §4/§5, data/nutrition/SCHEMA.md §5).
 * Reine Funktionen auf Datums-Strings (YYYY-MM-DD, Kalendertage ohne Zeitzone). Gemeinsame Tabellenfälle mit der
 * Python-Seite (Add-on): `tests/fixtures/training_golden.json`.
 *
 * `tagestyp(datum)`, Reihenfolge:
 *  1. Gate `gesperrt` oder Plan pausiert (`gate.pausiert_seit` ≤ Datum) → immer `esstag` (auch gegen Ausnahmen).
 *  2. Ausnahme für den Tag (`essen` / `fasten`) gewinnt.
 *  3. Plan `kein`, `tre`, `custom` → `esstag` (TRE ändert den Tagestyp nicht). Außerhalb `gueltig_ab`…`gueltig_bis` → `esstag`.
 *  4. `adf`: Tage seit `start_datum` = n ≥ 0; Fasttag, wenn (n + v) mod rhythmus = 0, v = 1 bei `startet_mit: "essen"`, sonst 0.
 *     `rhythmus` Standard 2, mindestens 2 (jeden Tag fasten ist nie zulässig); vor dem Start `esstag`.
 *     (Entspricht `planned_type()` des Add-ons v0.3: `adf_startet_mit` = fasttag/essen.)
 *  5. `fiveTwo`: Fasttag, wenn der ISO-Wochentag (1 = Montag) in `wochentage` steht.
 * Sicherheitsregel: nie zwei Fasttage hintereinander; Ausnahmen, die das erzeugen, lehnt `pruefeAusnahme` ab.
 */
import { addiereTage, isoWochentag, tagNummer } from "./streak.ts";

export type Tagestyp = "esstag" | "fasttag";
export type AusnahmeTyp = "essen" | "fasten";
export interface FastenAusnahmeEin { datum: string; typ: AusnahmeTyp }
export interface FastenPlanEin {
  typ: "kein" | "adf" | "fiveTwo" | "tre" | "custom";
  gueltig_ab?: string | null;
  gueltig_bis?: string | null;
  adf?: { start_datum: string; rhythmus?: number | null; startet_mit?: "fasttag" | "essen" | null } | null;
  fiveTwo?: { wochentage: readonly number[] } | null;
  gate?: { ergebnis?: "frei" | "gesperrt" | "aerztlich" | null; pausiert_seit?: string | null } | null;
}

export const FASTEN_MIN_KCAL = 400;
export const FASTEN_MAX_KCAL_FIX = 800;
export const FASTEN_STANDARD_KCAL = 500;
export const FASTEN_PROZENT = { min: 15, max: 35, standard: 25 } as const;

function plangeschuetzt(datum: string, plan: FastenPlanEin | null | undefined): boolean {
  const g = plan?.gate;
  if (!g) return false;
  return g.ergebnis === "gesperrt" || (!!g.pausiert_seit && g.pausiert_seit <= datum);
}

export function tagestyp(datum: string, plan: FastenPlanEin | null | undefined, ausnahmen: readonly FastenAusnahmeEin[] = []): Tagestyp {
  tagNummer(datum); // validiert
  if (!plan || plangeschuetzt(datum, plan)) return "esstag";
  const a = ausnahmen.find((x) => x.datum === datum);
  if (a) return a.typ === "fasten" ? "fasttag" : "esstag";
  if (plan.gueltig_ab && datum < plan.gueltig_ab) return "esstag";
  if (plan.gueltig_bis && datum > plan.gueltig_bis) return "esstag";
  if (plan.typ === "adf" && plan.adf?.start_datum) {
    const n = tagNummer(datum) - tagNummer(plan.adf.start_datum);
    if (n < 0) return "esstag";
    const r = Math.max(2, Math.floor(plan.adf.rhythmus ?? 2));
    const v = plan.adf.startet_mit === "essen" ? 1 : 0;
    return (n + v) % r === 0 ? "fasttag" : "esstag";
  }
  if (plan.typ === "fiveTwo" && plan.fiveTwo) return plan.fiveTwo.wochentage.includes(isoWochentag(datum)) ? "fasttag" : "esstag";
  return "esstag";
}

export type AusnahmeFehler = "gesperrt" | "kein_fastenplan" | "aufeinanderfolgende_fasttage" | "datum_ungueltig";
export interface AusnahmePruefung { ok: boolean; fehler?: AusnahmeFehler; /** Der Nachbartag, mit dem es kollidiert. */ konflikt_datum?: string }

/** Darf diese Ausnahme neu gesetzt/geändert werden? (`essen` ist immer zulässig, außer das Gate sperrt gar nicht – dann ist es wirkungslos, aber harmlos.) */
export function pruefeAusnahme(plan: FastenPlanEin | null | undefined, ausnahmen: readonly FastenAusnahmeEin[], neu: FastenAusnahmeEin): AusnahmePruefung {
  try { tagNummer(neu.datum); } catch { return { ok: false, fehler: "datum_ungueltig" }; }
  if (neu.typ === "essen") return { ok: true };
  if (!plan || plan.typ === "kein" || plan.typ === "tre") return { ok: false, fehler: "kein_fastenplan" };
  if (plangeschuetzt(neu.datum, plan)) return { ok: false, fehler: "gesperrt" };
  const liste = [...ausnahmen.filter((x) => x.datum !== neu.datum), neu];
  for (const nachbar of [addiereTage(neu.datum, -1), addiereTage(neu.datum, 1)]) {
    if (tagestyp(nachbar, plan, liste) === "fasttag") return { ok: false, fehler: "aufeinanderfolgende_fasttage", konflikt_datum: nachbar };
  }
  return { ok: true };
}

/** Tage d (von…bis), an denen d und d+1 beide Fasttage sind – z. B. nach Sync-Konflikten zweier Geräte; die UI warnt. */
export function fastenKonflikte(plan: FastenPlanEin | null | undefined, ausnahmen: readonly FastenAusnahmeEin[], von: string, bis: string): string[] {
  const out: string[] = [];
  for (let d = tagNummer(von); d <= tagNummer(bis); d++) {
    const a = addiereTage("1970-01-01", d);
    if (tagestyp(a, plan, ausnahmen) === "fasttag" && tagestyp(addiereTage(a, 1), plan, ausnahmen) === "fasttag") out.push(a);
  }
  return out;
}

// ---- Fasttag-Ziel ------------------------------------------------------------------------------------------

export interface FasttagZielEin {
  modus: "fix" | "prozent";
  /** Modus fix: gewünschte kcal (Regler 400–800, Standard 500). */
  kcal?: number;
  /** Modus prozent: Anteil am Bedarf (Spanne 15–35, Standard 25). */
  prozent?: number;
  bedarf_kcal: number;
  esstag_kcal: number;
}
export interface FasttagZiel {
  ok: boolean;
  fehler?: "eingabe_ungueltig" | "fasttag_nicht_unter_esstag";
  kcal: number;
  /** Auf den Mindestwert 400 kcal angehoben (UI zeigt Hinweis). */
  angehoben: boolean;
  /** Eingabe lag außerhalb von Regler-/Prozentspanne und wurde begrenzt. */
  begrenzt: boolean;
}

/** Fasttag-kcal: Mindestwert 400 ist hart (nie darunter), fix höchstens 800, Fasttag-Ziel muss unter dem Esstag-Ziel liegen. */
export function fasttagZiel(e: FasttagZielEin): FasttagZiel {
  const bad = (fehler: FasttagZiel["fehler"]): FasttagZiel => ({ ok: false, fehler, kcal: FASTEN_MIN_KCAL, angehoben: false, begrenzt: false });
  if (!(e.bedarf_kcal > 0) || !(e.esstag_kcal > 0)) return bad("eingabe_ungueltig");
  let roh: number, begrenzt = false;
  if (e.modus === "fix") {
    roh = e.kcal ?? FASTEN_STANDARD_KCAL;
    if (!Number.isFinite(roh)) return bad("eingabe_ungueltig");
    if (roh > FASTEN_MAX_KCAL_FIX) { roh = FASTEN_MAX_KCAL_FIX; begrenzt = true; }
  } else {
    let p = e.prozent ?? FASTEN_PROZENT.standard;
    if (!Number.isFinite(p)) return bad("eingabe_ungueltig");
    if (p < FASTEN_PROZENT.min) { p = FASTEN_PROZENT.min; begrenzt = true; }
    if (p > FASTEN_PROZENT.max) { p = FASTEN_PROZENT.max; begrenzt = true; }
    roh = Math.round((e.bedarf_kcal * p) / 100);
  }
  const angehoben = roh < FASTEN_MIN_KCAL;
  const kcal = Math.round(angehoben ? FASTEN_MIN_KCAL : roh);
  if (kcal >= e.esstag_kcal) return { ok: false, fehler: "fasttag_nicht_unter_esstag", kcal, angehoben, begrenzt };
  return { ok: true, kcal, angehoben, begrenzt };
}

/** Protein-Ziel (kein Deckel) am Fasttag: min(Esstag-Protein, 40 % der Fasttag-kcal / 4 kcal je g), ganze Gramm. */
export function fasttagProteinZiel(esstag_protein_g: number, fasttag_kcal: number): number {
  return Math.round(Math.min(esstag_protein_g, (0.4 * fasttag_kcal) / 4));
}

/** Wochen-Ø kcal je Tag (Anzeige): ADF Rhythmus r = 1 Fasttag je r Tage, 5:2 nach Anzahl `wochentage`, sonst Esstag. */
export function durchschnittKcal(plan: FastenPlanEin | null | undefined, esstag_kcal: number, fasttag_kcal: number): number {
  let anteil = 0;
  if (plan?.typ === "adf") anteil = 1 / Math.max(2, Math.floor(plan.adf?.rhythmus ?? 2));
  else if (plan?.typ === "fiveTwo") anteil = new Set(plan.fiveTwo?.wochentage ?? []).size / 7;
  return Math.round(esstag_kcal * (1 - anteil) + fasttag_kcal * anteil);
}

/**
 * Serie geschaffter Fasttage am Stück, rückwärts ab `heute` (wie `fasting_streak()` des Add-ons v0.3, dort 120 Tage):
 * Esstage werden übersprungen, ein heute noch offener Fasttag zählt nicht und bricht nicht, ein nicht geschaffter bricht.
 */
export function fastenSerie(plan: FastenPlanEin | null | undefined, ausnahmen: readonly FastenAusnahmeEin[], tage: readonly { datum: string; geschafft?: boolean | null }[], heute: string, fensterTage = 120): number {
  const map = new Map(tage.map((t) => [t.datum, t.geschafft]));
  let n = 0;
  for (let i = 0; i <= fensterTage; i++) {
    const d = addiereTage(heute, -i);
    if (tagestyp(d, plan, ausnahmen) !== "fasttag") continue;
    const g = map.get(d);
    if (g === true) n++;
    else if (d === heute && (g === null || g === undefined)) continue;
    else break;
  }
  return n;
}
