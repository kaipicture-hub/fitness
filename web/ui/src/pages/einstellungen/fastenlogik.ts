// Fasten: Daten, Verlaufsprüfung (A6.2) und Konflikte – ohne Oberfläche, damit sie nach jeder Änderung laufen können, nicht nur beim
// Öffnen der Einstellungen (UX-Abnahme Nr. 3/4). Alle Regeln kommen aus dem Core (training/fasten.ts, fastengate.ts).
import {
  FASTEN_MIN_KCAL, FASTEN_PROZENT, FASTEN_STANDARD_KCAL, addiereTage, bmiVon, fastenKonflikte, gateFreigabe, pruefeGateImVerlauf, sperreAusProfil, tagestyp,
  type FastenAusnahmeEin, type FastenPlanEin, type GateEin,
} from "@fitness/core";
import { appStore } from "../../lib/app.ts";
import { einstellung } from "../profil/einstellungen.ts";
import { profilZeilen } from "../profil/logik.ts";
import { heuteDatum } from "../training/logik.ts";

type Zeile = Record<string, any>;

export const planZeilen = (): Zeile[] => (appStore().alle("fasten_plaene", { sichtbar: true }) as Zeile[]).filter((p) => p["typ"] === "adf").sort((a, b) => (a["gueltig_ab"] < b["gueltig_ab"] ? 1 : -1));
export const aktuellerFastenPlan = (): Zeile | undefined => planZeilen()[0];
export const ausnahmen = (): FastenAusnahmeEin[] => (appStore().alle("fasten_ausnahmen", { sichtbar: true }) as Zeile[]).map((a) => ({ datum: a["datum"], typ: a["typ"] }));
export const alsPlan = (p: Zeile | undefined): FastenPlanEin | null => (p ? ({ typ: p["typ"], gueltig_ab: p["gueltig_ab"], gueltig_bis: p["gueltig_bis"] ?? null, adf: p["adf"] ?? null, gate: p["gate"] ?? null } as FastenPlanEin) : null);

export function letztesGewicht(): number | null {
  const l = (appStore().alle("koerperwerte", { sichtbar: true }) as Zeile[]).filter((k) => typeof k["gewicht_kg"] === "number").sort((a, b) => (a["datum"] < b["datum"] ? 1 : -1))[0];
  return l ? l["gewicht_kg"] : null;
}
export function profilWerte(heute: string): { alter: number | null; bmi: number | null; beschwerden: string[] } {
  const gj = einstellung<number | null>("geburtsjahr");
  const gr = einstellung<number | null>("koerpergroesse_cm");
  const kg = letztesGewicht();
  const alter = typeof gj === "number" ? Number(heute.slice(0, 4)) - gj : null;
  const bmi = typeof gr === "number" && typeof kg === "number" ? bmiVon(kg, gr) : null;
  return { alter, bmi, beschwerden: profilZeilen().filter((z) => z.aktiv !== false).map((z) => z.condition_id) };
}

/**
 * Verlaufsprüfung (FACHGRUNDLAGEN §5): bei jedem Gewichtseintrag, jeder Profil-/Beschwerdeänderung und nach dem Sync-Eingang.
 * Neue harte Sperre (Alter, BMI, Schwangerschaft) → Plan pausieren (`pausiert_seit`), neutrale Meldung. Idempotent.
 * Gibt zurück, ob jetzt pausiert wurde.
 */
export function pruefeFastenVerlauf(heute: string = heuteDatum()): boolean {
  const planZ = aktuellerFastenPlan();
  if (!planZ) return false;
  const gate = planZ["gate"] as GateEin | undefined;
  const v = pruefeGateImVerlauf(gate, { ...profilWerte(heute), heute });
  if (!v.pausieren || !gate) return false;
  appStore().aendere("fasten_plaene", planZ["id"], { gate: { ...gate, pausiert_seit: heute } } as never);
  return true;
}
/** Pausiert, weil die Profilwerte jetzt eine harte Sperre ergeben (dann kein „Fortsetzen“, solange das gilt). */
export const sperreAktuell = (heute: string = heuteDatum()): boolean => { const p = profilWerte(heute); return sperreAusProfil(p.alter, p.bmi) || p.beschwerden.includes("schwangerschaft"); };

/** Wacht über Änderungen (Gewicht, Profil, Beschwerden, Sync/Import) und prüft danach. `beiPause` zeigt die neutrale Meldung. */
export function starteFastenWaechter(store: { abonniere: (f: (e: { quelle: string; geaendert: { tbl: string; id: string }[] }) => void) => () => void }, beiPause: () => void): void {
  let laeuft = false;
  const lauf = (): void => {
    if (laeuft) return;
    laeuft = true;
    try { if (pruefeFastenVerlauf()) beiPause(); } finally { laeuft = false; }
  };
  store.abonniere((e) => {
    if (e.quelle === "lokal" && !e.geaendert.some((g) => g.tbl === "koerperwerte" || g.tbl === "beschwerden" || g.tbl === "fasten_plaene" || (g.tbl === "settings" && (g.id === "geburtsjahr" || g.id === "koerpergroesse_cm")))) return;
    if (e.quelle !== "lokal" && !e.geaendert.some((g) => ["koerperwerte", "beschwerden", "fasten_plaene", "settings", "fasten_ausnahmen"].includes(g.tbl))) return;
    lauf();
  });
  lauf();
}

// ------------------------------------------------------------------ Konflikte (A6.2: zwei Fasttage in Folge nach Sync)
export interface FastenKonflikt { datum: string; folgetag: string; /** Ausnahme, die einen der beiden Tage zum Fasttag macht (entfernbar) */ ausnahme: string | null }
/** Tage in den nächsten `tage` Tagen, an denen Tag und Folgetag Fasttage sind (z. B. nach Sync zweier Geräte). */
export function fastenKonfliktListe(heute: string = heuteDatum(), tage = 28): FastenKonflikt[] {
  const plan = alsPlan(aktuellerFastenPlan());
  if (!plan) return [];
  const aus = ausnahmen();
  return fastenKonflikte(plan, aus, heute, addiereTage(heute, tage)).map((d) => {
    const n = addiereTage(d, 1);
    const eigene = aus.find((a) => a.typ === "fasten" && (a.datum === d || a.datum === n));
    return { datum: d, folgetag: n, ausnahme: eigene?.datum ?? null };
  });
}
/** Entfernt die auslösende Ausnahme eines Konflikts (Zeile über das Datum gesucht, da synchronisierte IDs abweichen können). */
export function entferneKonfliktAusnahme(k: FastenKonflikt): boolean {
  if (!k.ausnahme) return false;
  const z = (appStore().alle("fasten_ausnahmen", { sichtbar: true }) as Zeile[]).find((a) => a["datum"] === k.ausnahme && a["typ"] === "fasten");
  if (!z) return false;
  appStore().loesche("fasten_ausnahmen", z["id"]);
  return true;
}

// ------------------------------------------------------------------ Tageswerte für Anzeige
export const heutigerTyp = (heute: string = heuteDatum()): "fasttag" | "esstag" | null => {
  const plan = alsPlan(aktuellerFastenPlan());
  if (!plan) return null;
  return tagestyp(heute, plan, ausnahmen());
};
/** Gate erlaubt Fasten gerade (nur dann „Fasttag“ anzeigen; A6.1: sonst Esstag). */
export const fastenFreigegeben = (heute: string = heuteDatum()): boolean => { const p = alsPlan(aktuellerFastenPlan()); const f = gateFreigabe(p?.gate, heute); return f === "frei" || f === "aerztlich_bestaetigt"; };
export const FASTTAG_KCAL = { standard: FASTEN_STANDARD_KCAL, minimum: FASTEN_MIN_KCAL, prozent: FASTEN_PROZENT.standard } as const;
