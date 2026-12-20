/**
 * Fasten: Tagestyp-Auflösung, Ausnahmen-Prüfung, Fasttag-Ziel (FACHGRUNDLAGEN.md §4/§5, data/nutrition/SCHEMA.md §5).
 * Reine Funktionen auf Datums-Strings (YYYY-MM-DD, Kalendertage ohne Zeitzone). Gemeinsame Tabellenfälle mit der
 * Python-Seite (Add-on): `tests/fixtures/training_golden.json`.
 *
 * `tagestyp(datum)`, Reihenfolge:
 *  1. Gate nicht erfüllt (A6.1: fehlt/leer, `gesperrt`, `aerztlich` ohne Bestätigung, pausiert, nach `naechste_pruefung`) → immer `esstag` (auch gegen Ausnahmen).
 *  2. Ausnahme für den Tag (`essen` / `fasten`) gewinnt.
 *  3. Plan `kein`, `tre`, `custom` → `esstag` (TRE ändert den Tagestyp nicht). Außerhalb `gueltig_ab`…`gueltig_bis` → `esstag`.
 *  4. `adf`: Tage seit `start_datum` = n ≥ 0; Fasttag, wenn (n + v) mod rhythmus = 0, v = 1 bei `startet_mit: "essen"`, sonst 0.
 *     `rhythmus` Standard 2, mindestens 2 (jeden Tag fasten ist nie zulässig); vor dem Start `esstag`.
 *     (Entspricht `planned_type()` des Add-ons v0.3: `adf_startet_mit` = fasttag/essen.)
 *  5. `fiveTwo`: Fasttag, wenn der ISO-Wochentag (1 = Montag) in `wochentage` steht.
 * Sicherheitsregel: nie zwei Fasttage hintereinander; Ausnahmen, die das erzeugen, lehnt `pruefeAusnahme` ab.
 */
import { addiereTage, isoWochentag, tagNummer } from "./streak.ts";
import { gateFreigabe } from "./fastengate.ts";

export type Tagestyp = "esstag" | "fasttag";
export type AusnahmeTyp = "essen" | "fasten";
export interface FastenAusnahmeEin { datum: string; typ: AusnahmeTyp }
export interface FastenPlanEin {
  typ: "kein" | "adf" | "fiveTwo" | "tre" | "custom";
  gueltig_ab?: string | null;
  gueltig_bis?: string | null;
  adf?: { start_datum: string; rhythmus?: number | null; startet_mit?: "fasttag" | "essen" | null } | null;
  fiveTwo?: { wochentage: readonly number[] } | null;
  gate?: { ergebnis?: "frei" | "gesperrt" | "aerztlich" | null; bestaetigt_am?: string | null; pausiert_seit?: string | null; naechste_pruefung?: string | null } | null;
}

export const FASTEN_MIN_KCAL = 400;
export const FASTEN_MAX_KCAL_FIX = 800;
export const FASTEN_STANDARD_KCAL = 500;
export const FASTEN_PROZENT = { min: 15, max: 35, standard: 25 } as const;

/** A6.1: Fasttage nur mit erfülltem Gate (`frei`, oder `aerztlich` mit Bestätigung). Ohne Gate/leeres Ergebnis/pausiert/abgelaufen: Esstag. */
function plangeschuetzt(datum: string, plan: FastenPlanEin | null | undefined): boolean {
  if (!plan) return false;
  const f = gateFreigabe(plan.gate, datum);
  return f !== "frei" && f !== "aerztlich_bestaetigt";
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

export type AusnahmeFehler = "gesperrt" | "gate_offen" | "kein_fastenplan" | "aufeinanderfolgende_fasttage" | "datum_ungueltig";
export interface AusnahmePruefung { ok: boolean; fehler?: AusnahmeFehler; /** Der Nachbartag, mit dem es kollidiert. */ konflikt_datum?: string }

/** Darf diese Ausnahme neu gesetzt/geändert werden? (`essen` ist immer zulässig, außer das Gate sperrt gar nicht – dann ist es wirkungslos, aber harmlos.) */
export function pruefeAusnahme(plan: FastenPlanEin | null | undefined, ausnahmen: readonly FastenAusnahmeEin[], neu: FastenAusnahmeEin): AusnahmePruefung {
  try { tagNummer(neu.datum); } catch { return { ok: false, fehler: "datum_ungueltig" }; }
  if (neu.typ === "essen") return { ok: true };
  if (!plan || plan.typ === "kein" || plan.typ === "tre") return { ok: false, fehler: "kein_fastenplan" };
  if (plangeschuetzt(neu.datum, plan)) {
    const f = gateFreigabe(plan.gate, neu.datum);
    return { ok: false, fehler: f === "gesperrt" || f === "pausiert" ? "gesperrt" : "gate_offen" };
  }
  const liste = [...ausnahmen.filter((x) => x.datum !== neu.datum), neu];
  for (const nachbar of [addiereTage(neu.datum, -1), addiereTage(neu.datum, 1)]) {
    if (tagestyp(nachbar, plan, liste) === "fasttag") return { ok: false, fehler: "aufeinanderfolgende_fasttage", konflikt_datum: nachbar };
  }
  return { ok: true };
}

/**
 * Darf die Ausnahme für `datum` entfernt werden? Entfernen kann ebenfalls zwei Fasttage hintereinander erzeugen
 * (z. B. ADF: `essen`-Ausnahme am Plan-Fasttag entfernt, während am Folgetag eine `fasten`-Ausnahme steht).
 */
export function pruefeAusnahmeEntfernen(plan: FastenPlanEin | null | undefined, ausnahmen: readonly FastenAusnahmeEin[], datum: string): AusnahmePruefung {
  try { tagNummer(datum); } catch { return { ok: false, fehler: "datum_ungueltig" }; }
  const rest = ausnahmen.filter((x) => x.datum !== datum);
  if (tagestyp(datum, plan, rest) !== "fasttag") return { ok: true };
  for (const nachbar of [addiereTage(datum, -1), addiereTage(datum, 1)]) {
    if (tagestyp(nachbar, plan, rest) === "fasttag") return { ok: false, fehler: "aufeinanderfolgende_fasttage", konflikt_datum: nachbar };
  }
  return { ok: true };
}

export type PlanFehler = "rhythmus_ungueltig" | "wochentage_ungueltig" | "wochentage_benachbart" | "start_fehlt";
export interface PlanPruefung { ok: boolean; fehler: PlanFehler[]; /** Tage d mit d und d+1 Fasttag im Prüfzeitraum (mit den Ausnahmen). */ konflikte: string[] }

/**
 * Prüft einen Fastenplan vor dem Speichern (neu oder geändert): ADF-Rhythmus ganzzahlig ≥ 2, 5:2-Wochentage 1–7, ohne
 * Doppelte, nicht benachbart (auch So→Mo), und keine zwei Fasttage hintereinander zusammen mit den bestehenden Ausnahmen
 * im Zeitraum `von` + `tage` (Standard ein Jahr). Speichern nur bei `ok`.
 */
export function pruefeFastenPlan(plan: FastenPlanEin, ausnahmen: readonly FastenAusnahmeEin[], von: string, tage = 366): PlanPruefung {
  const fehler: PlanFehler[] = [];
  if (plan.typ === "adf") {
    if (!plan.adf?.start_datum) fehler.push("start_fehlt");
    const r = plan.adf?.rhythmus;
    if (r !== undefined && r !== null && (!Number.isInteger(r) || r < 2)) fehler.push("rhythmus_ungueltig");
  }
  if (plan.typ === "fiveTwo") {
    const w = plan.fiveTwo?.wochentage ?? [];
    if (w.length === 0 || w.some((x) => !Number.isInteger(x) || x < 1 || x > 7) || new Set(w).size !== w.length) fehler.push("wochentage_ungueltig");
    else if (w.some((x) => w.includes((x % 7) + 1))) fehler.push("wochentage_benachbart");
  }
  const konflikte = fehler.length ? [] : fastenKonflikte(plan, ausnahmen, von, addiereTage(von, tage));
  return { ok: fehler.length === 0 && konflikte.length === 0, fehler, konflikte };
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

// ---- Esstag-Ziel (Opus-Review Ernährung B6, SCHEMA §4, FACHGRUNDLAGEN §4) ------------------------------------

export type ZielModus = "halten" | "abnehmen" | "aufbauen";
/** Spannen der Anpassung in % vom Bedarf. ADF: Esstag Standard „halten“, bis +25 % wählbar, „abnehmen“ höchstens −10 %. */
export const ESSTAG_SPANNE = {
  allgemein: { abnehmen: { min: -25, max: -10, standard: -15 }, aufbauen: { min: 5, max: 15, standard: 10 } },
  adf: { abnehmen: { min: -10, max: -1, standard: -10 }, aufbauen: { min: 1, max: 25, standard: 25 } },
} as const;

export interface EsstagZielEin {
  bedarf_kcal: number;
  modus: ZielModus;
  /** Anpassung in % (negativ = Defizit); fehlt → Standard des Modus. */
  prozent?: number | null;
  /** Typ des aktiven Fastenplans (ADF hat eigene Spannen). */
  plan_typ?: FastenPlanEin["typ"] | null;
  /** „Abnehmen“ gesperrt (BMI < 18,5, Alter < 18, Gate wegen Schwangerschaft/Essstörung) – entscheidet der Aufrufer. */
  abnehmen_gesperrt?: boolean;
}
export interface EsstagZiel {
  ok: boolean;
  fehler?: "eingabe_ungueltig" | "abnehmen_gesperrt";
  kcal: number;
  /** Tatsächlich angewendete Anpassung in %. */
  prozent: number;
  /** Eingabe lag außerhalb der Spanne und wurde begrenzt (UI zeigt Hinweis). */
  begrenzt: boolean;
}

export function esstagZiel(e: EsstagZielEin): EsstagZiel {
  if (!(Number.isFinite(e.bedarf_kcal) && e.bedarf_kcal > 0)) return { ok: false, fehler: "eingabe_ungueltig", kcal: 0, prozent: 0, begrenzt: false };
  if (e.modus === "abnehmen" && e.abnehmen_gesperrt) return { ok: false, fehler: "abnehmen_gesperrt", kcal: Math.round(e.bedarf_kcal), prozent: 0, begrenzt: false };
  if (e.modus === "halten") return { ok: true, kcal: Math.round(e.bedarf_kcal), prozent: 0, begrenzt: false };
  const sp = (e.plan_typ === "adf" ? ESSTAG_SPANNE.adf : ESSTAG_SPANNE.allgemein)[e.modus];
  let p = e.prozent ?? sp.standard;
  if (!Number.isFinite(p)) return { ok: false, fehler: "eingabe_ungueltig", kcal: 0, prozent: 0, begrenzt: false };
  let begrenzt = false;
  if (p < sp.min) { p = sp.min; begrenzt = true; }
  if (p > sp.max) { p = sp.max; begrenzt = true; }
  return { ok: true, kcal: Math.round(e.bedarf_kcal * (1 + p / 100)), prozent: p, begrenzt };
}

export interface WochenHinweise {
  /** Ø kcal je Tag (wie `durchschnittKcal`). */
  durchschnitt_kcal: number;
  /** Wochen-Ø unter dem Grundumsatz → neutraler Hinweis (B6). */
  unter_grundumsatz: boolean;
  /** Esstag unter 1,0 × GU oder unter 1 200 kcal (w) / 1 500 kcal (m, k. A.) → Hinweis „Sprich mit Ärztin/Arzt …“. */
  esstag_unter_schwelle: boolean;
}

export function wochenHinweise(plan: FastenPlanEin | null | undefined, esstag_kcal: number, fasttag_kcal: number, grundumsatz_kcal: number, geschlecht: "m" | "w" | "k.A." | null | undefined): WochenHinweise {
  const d = durchschnittKcal(plan, esstag_kcal, fasttag_kcal);
  const schwelle = geschlecht === "w" ? 1200 : 1500;
  return { durchschnitt_kcal: d, unter_grundumsatz: d < grundumsatz_kcal, esstag_unter_schwelle: esstag_kcal < grundumsatz_kcal || esstag_kcal < schwelle };
}
