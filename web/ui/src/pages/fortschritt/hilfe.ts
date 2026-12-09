import { tagNummer, zahlDe, type GewichtsEinheit } from "@fitness/core";
import { t } from "../../lib/texte.ts";
import type { SatzAnzeige } from "@fitness/core";
import { einstellung, heuteDatum } from "../training/logik.ts";

export const heute = heuteDatum;
export const einheit = (): GewichtsEinheit => (einstellung<string>("einheit") === "lb" ? "lb" : "kg");
/** 2026-12-02 → 02.12.26 (Achsenbeschriftung) */
export const datumKurz = (d: string): string => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}`;
/** 2026-12-02 → 02.12. */
export const datumTM = (d: string): string => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
export const datumLang = (d: string): string => new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));
export const tagX = (d: string): number => tagNummer(d);
export const dezi = (v: number, stellen = 1): string => zahlDe(v, stellen);
/** Ganze Zahl ohne, sonst mit einer Nachkommastelle. */
export const kurzZahl = (v: number): string => (Number.isInteger(v) ? String(v) : zahlDe(v, 1));
export function grenzeVor(datum: string, tage: number): string {
  const n = tagNummer(datum) - tage;
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}
export const deckel = (): HTMLElement => document.createElement("div");

/** Satztext mit Hinweiswort (je Hand / inkl. Stange …) und Gesamtwert, wie im Training. */
export function satzText(a: SatzAnzeige): string {
  const wort = a.hinweis
    ? ({ je_hand: t("training.hinweis.jeHand"), je_seite: t("training.hinweis.jeSeite"), inkl_stange: t("training.hinweis.inklStange"), scheiben_einseitig: t("training.hinweis.nurScheiben") } as Record<string, string>)[a.hinweis.art]
    : undefined;
  return `${a.text}${wort ? ` ${wort}` : ""}${a.hinweis?.wert ? ` (${a.hinweis.wert})` : ""}`;
}

/** Achsenzahl: bei Teilschritten alle Beschriftungen mit einer Nachkommastelle, sonst ganze Zahlen. */
export const achsenZahl = (v: number, schritt: number): string => (schritt < 1 ? zahlDe(v, 1) : String(Math.round(v)));
