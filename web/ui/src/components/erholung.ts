// Erholung je Muskel (Entscheidung 8A, IA F2/F6): Core `erholungJeMuskel`, Orange-Skala (recovery-0…4, nie Rot/Blau/Grün) mit Prozentzahl und Wort.
// Kein Medizinclaim – grobes Modell nur als Trainingshinweis.
import { erholungJeMuskel, type ErholungsSatz, type MuskelErholung } from "@fitness/core";
import { h } from "../lib/dom.ts";
import { t } from "../lib/texte.ts";
import { appStore } from "../lib/app.ts";
import type { Inhalt } from "../lib/inhalt.ts";
import { parseKartenSvg } from "./muskelkarte.ts";

type Zeile = Record<string, any>;
export interface ErholungsZeile { id: string; name: string; prozent: number; stufe: MuskelErholung["stufe"]; rest_h: number }

/** Muskeln mit unvollständiger Erholung (aufsteigend nach Prozent), berechnet aus Trainings der letzten 8 Tage. */
export function erholungDaten(inh: Inhalt, jetzt: number = Date.now()): ErholungsZeile[] {
  const s = appStore();
  const seit = jetzt - 8 * 86_400_000;
  const saetze: ErholungsSatz[] = [];
  for (const w of s.alle("workouts", { sichtbar: true }) as Zeile[]) {
    if (w["status"] === "verworfen" || (w["gestartet_am"] as number) < seit) continue;
    for (const wu of s.alleMit("workout_uebungen", "workout_id", w["id"]) as Zeile[]) {
      for (const z of s.alleMit("saetze", "workout_uebung_id", wu["id"]) as Zeile[]) {
        if (z["erledigt"] !== true) continue;
        saetze.push({ uebung_id: wu["uebung_id"], workout_id: w["id"], erledigt_am: z["erledigt_am"], satz_typ: z["satz_typ"], erledigt: true, tracking: z["tracking"] });
      }
    }
  }
  const e = erholungJeMuskel(saetze, (id) => inh.basis.muskeln[id] ?? inh.byId.get(id)?.muscles_hint, jetzt);
  const namen = inh.basis.muskelNamen;
  return Object.entries(e).filter(([, v]) => v.prozent < 100).map(([id, v]) => ({ id, name: namen[id]?.kurz ?? namen[id]?.name ?? id, prozent: v.prozent, stufe: v.stufe, rest_h: v.rest_h })).sort((a, b) => a.prozent - b.prozent || a.name.localeCompare(b.name, "de"));
}
/** Stufe der Orange-Skala 0…4 (0 = erholt/grau, 4 = dunkel = müde). */
export const erholungSkala = (prozent: number): 0 | 1 | 2 | 3 | 4 => (prozent >= 100 ? 0 : prozent >= 85 ? 1 : prozent >= 70 ? 2 : prozent >= 50 ? 3 : 4);

/** Kleine Zusammenfassung (Heute): die müdesten Muskeln als Chips mit Prozent, sonst „alles erholt“. */
export function erholungKlein(inh: Inhalt): HTMLElement {
  const zeilen = erholungDaten(inh);
  const kopf = h("h2", { class: "h-abschnitt" }, t("erh.titel"));
  const karte = h("section", { class: "karte heute-erholung", "data-karte": "erholung" }, kopf);
  if (zeilen.length === 0) { karte.append(h("p", { class: "caption", "data-leer": "1" }, t("erh.allesErholt"))); return karte; }
  karte.append(h("ul", { class: "erh-chips" }, ...zeilen.slice(0, 4).map((z) => h("li", { class: `erh-chip erh-s${erholungSkala(z.prozent)}`, "data-muskel": z.id }, h("span", { class: "erh-punkt", "aria-hidden": "true" }), `${z.name} ${z.prozent} %`, h("span", { class: "sr-only" }, ` ${t(`erh.stufe.${z.stufe}`)}`)))));
  return karte;
}

/** Große Karte (Fortschritt → Übersicht): Körperbild in Orange-Skala + Liste. */
export function erholungKarte(inh: Inhalt): HTMLElement {
  const zeilen = erholungDaten(inh);
  const karte = h("section", { class: "karte abschnitt", "data-karte": "erholung" }, h("h2", { class: "h-abschnitt" }, t("erh.titel")), h("p", { class: "caption" }, t("erh.info")));
  if (zeilen.length === 0) { karte.append(h("p", { class: "leer-text", "data-leer": "1" }, t("erh.allesErholt"))); return karte; }
  const svg = parseKartenSvg(inh.basis.muskelKarteSvg);
  svg.setAttribute("class", "erh-svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const z of zeilen) svg.querySelectorAll(`[data-m="${z.id}"]`).forEach((el) => { (el as SVGElement).style.fill = `var(--color-recovery-${erholungSkala(z.prozent)})`; (el as SVGElement).style.opacity = "1"; });
  const liste = h("ul", { class: "mv-liste erh-liste", "data-liste": "erholung" }, ...zeilen.slice(0, 10).map((z) => h("li", { class: "mv-zeile erh-zeile", "data-muskel": z.id, "data-prozent": String(z.prozent) },
    h("span", { class: "mv-name" }, h("span", { class: `erh-punkt erh-s${erholungSkala(z.prozent)}`, "aria-hidden": "true" }), z.name),
    h("span", { class: "mv-wert" }, `${z.prozent} % · ${t(`erh.stufe.${z.stufe}`)}`))));
  karte.append(
    h("figure", { class: "erh-karte-bild", role: "img", "aria-label": t("erh.karteLabel", { liste: zeilen.slice(0, 8).map((z) => `${z.name} ${z.prozent} %`).join(", ") }) },
      h("div", { class: "muskel-bild" }, svg), h("div", { class: "muskel-seiten", "aria-hidden": "true" }, h("span", {}, t("muskel.vorne")), h("span", {}, t("muskel.hinten")))),
    liste);
  return karte;
}
