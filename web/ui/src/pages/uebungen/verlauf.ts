// Verlauf und Bestwerte einer Übung aus den Sätzen im Store (leer, solange kein Training erfasst ist: sauberer Leerzustand).
import { modusFaktor, berechneRekorde, prSaetze, anzeigeSatz, gewichtText, dauerText, distanzText, paceText, type RekordSatz, type UebungsProfil, type PrArt, type Rekorde } from "@fitness/core";
import { appStore } from "../../lib/app.ts";
import type { UiUebung } from "../../lib/inhalt.ts";
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";

export interface VerlaufSatz extends RekordSatz { workout_id: string; position: string }
export interface Einheit { workoutId: string; datum: string; saetze: VerlaufSatz[] }
export interface Verlauf { einheiten: Einheit[]; rekorde: Rekorde; prs: Map<string, PrArt[]>; saetzeGesamt: number }

export const profilVon = (x: UiUebung): UebungsProfil => ({
  tracking: x.tracking as UebungsProfil["tracking"], gewicht_eingabe: x.gewicht_eingabe as UebungsProfil["gewicht_eingabe"], koerpergewicht_anteil: x.koerpergewicht_anteil,
  stangengewicht_kg: x.stangengewicht_kg, unilateral: x.unilateral, gewicht_schritt_kg: x.gewicht_schritt_kg,
});

/** Erledigte Sätze der Übung (ohne Aufwärmen, ohne verworfene Trainings), neueste Einheit zuerst. */
export function ladeVerlauf(x: UiUebung): Verlauf {
  const s = appStore();
  const wus = new Set(s.alle("workout_uebungen", { sichtbar: true }).filter((w) => w.uebung_id === x.id).map((w) => w.id));
  const workouts = new Map(s.alle("workouts", { sichtbar: true }).filter((w) => w.status !== "verworfen").map((w) => [w.id, w]));
  const saetze: VerlaufSatz[] = [];
  for (const z of s.alle("saetze", { sichtbar: true })) {
    if (!wus.has(z.workout_uebung_id) || z.erledigt !== true || z.satz_typ === "aufwaerm") continue;
    const w = workouts.get(z.workout_id);
    if (!w) continue;
    saetze.push({ ...(z as object), id: z.id, datum: w.datum, erledigt_am: z.erledigt_am, koerpergewicht_kg: w.koerpergewicht_kg, workout_id: z.workout_id, position: z.position } as VerlaufSatz);
  }
  const profil = profilVon(x);
  const rekorde = berechneRekorde(profil, saetze);
  const prs = prSaetze(profil, saetze);
  const nachWorkout = new Map<string, Einheit>();
  for (const z of saetze) {
    const e = nachWorkout.get(z.workout_id) ?? { workoutId: z.workout_id, datum: z.datum, saetze: [] };
    e.saetze.push(z);
    nachWorkout.set(z.workout_id, e);
  }
  const einheiten = [...nachWorkout.values()].sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0));
  for (const e of einheiten) e.saetze.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
  return { einheiten, rekorde, prs, saetzeGesamt: saetze.length };
}

export const datumDe = (d: string): string => {
  const [j, m, t2] = d.split("-");
  return `${t2}.${m}.${j}`;
};

export function rekordText(art: PrArt, wert: number): string {
  switch (art) {
    case "max_gewicht": case "max_e1rm": return gewichtText(wert, "kg");
    case "max_satzvolumen": return `${Math.round(wert).toLocaleString("de-DE")} kg`;
    case "max_zeit": return dauerText(wert);
    case "max_distanz": return distanzText(wert);
    case "beste_pace": return paceText(wert);
    case "min_hilfe": return gewichtText(wert, "kg");
    case "max_wdh_je_gewicht": return String(wert);
  }
}

export const REIHENFOLGE: Exclude<PrArt, "max_wdh_je_gewicht">[] = ["max_gewicht", "max_e1rm", "max_satzvolumen", "max_zeit", "max_distanz", "beste_pace", "min_hilfe"];

/** Abschnitt „Verlauf“: Bestwerte (PR), letzte Einheiten; ohne Daten ein Satz Erklärung. */
export function verlaufAbschnitt(x: UiUebung): HTMLElement {
  const v = ladeVerlauf(x);
  const profil = profilVon(x);
  const sek = h("section", { class: "karte abschnitt verlauf", "data-abschnitt": "verlauf" }, h("h2", { class: "h-abschnitt" }, t("verlauf.titel")));
  if (v.einheiten.length === 0) {
    sek.setAttribute("data-leer", "1");
    sek.append(h("p", { class: "leer-text" }, t("verlauf.leer")));
    return sek;
  }
  const best = h("dl", { class: "bestwerte" });
  for (const art of REIHENFOLGE) {
    const r = v.rekorde[art];
    if (!r) continue;
    best.append(h("div", { class: "bestwert" }, h("dt", {}, t(`verlauf.art.${art}` as TextKey)), h("dd", {}, rekordText(art, r.wert), h("span", { class: "caption" }, ` · ${datumDe(r.datum)}`))));
  }
  sek.append(h("h3", {}, t("verlauf.bestwerte")), best);
  if (modusFaktor(profil.gewicht_eingabe) === 2) sek.append(h("p", { class: "caption" }, t("verlauf.beideHanteln")));
  sek.append(h("h3", {}, t("verlauf.letzte")));
  const liste = h("ul", { class: "einheiten" });
  for (const e of v.einheiten.slice(0, 5)) {
    const zeilen = h("ul", { class: "satz-liste" });
    for (const z of e.saetze) {
      const a = anzeigeSatz(profil, z, { koerpergewicht_kg: z.koerpergewicht_kg });
      const pr = v.prs.has(z.id);
      zeilen.append(h("li", { class: "satz-eintrag" }, a.text + (a.hinweis?.wert ? ` (${a.hinweis.wert})` : ""), pr ? h("span", { class: "pr-chip" }, icon("pokal", 14), t("verlauf.pr")) : null));
    }
    liste.append(h("li", { class: "einheit" }, h("strong", {}, datumDe(e.datum)), zeilen));
  }
  sek.append(liste);
  const e1 = v.rekorde.max_e1rm;
  if (e1) sek.append(h("p", { class: "caption" }, t("verlauf.e1rmHinweis")));
  return sek;
}
