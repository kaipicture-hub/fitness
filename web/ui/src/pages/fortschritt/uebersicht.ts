// Fortschritt · Übersicht: Wochenvolumen, Trainings/Woche, Serie, letzte Rekorde, Muskelvolumen mit Muskelkarte.
import { anzeigeSatz, addiereTage, volumenStufe, ZIELBAND_SAETZE_WOCHE, wochenStart } from "@fitness/core";
import { fitfig, type MuskelNamen } from "@fitness/render";
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { parseKartenSvg } from "../../components/muskelkarte.ts";
import { erholungKarte } from "../../components/erholung.ts";
import { streakDaten } from "../training/logik.ts";
import { datumDe, REIHENFOLGE } from "../uebungen/verlauf.ts";
import { profilVon } from "../uebungen/verlauf.ts";
import { balkendiagramm, zielBalken } from "./diagramm.ts";
import { index, letztePrs, muskelWoche, wochen, type MuskelWoche } from "./daten.ts";
import { datumTM, dezi, heute, kurzZahl, satzText } from "./hilfe.ts";

const WOCHEN = 12;
let muskelOffset = 0; // 0 = laufende Woche, −1 = vorherige …
let alleMuskeln = false;

export function uebersicht(inh: Inhalt, zuKraft: (uebungId: string | null) => void): HTMLElement {
  const wurzel = h("div", { class: "fp-bereich", "data-bereich": "uebersicht" });
  const ws = wochen(inh, heute(), WOCHEN);
  const { streak } = streakDaten();
  const ziel = streak.diese_woche.ziel;
  const schnitt = ws.reduce((a, w) => a + w.trainings, 0) / WOCHEN;
  const jetzt = ws[ws.length - 1]!;
  // Ø erst ab 4 Wochen Daten (UX Nr. 30): bei einem neuen Konto wirkt „Ø 0,1 pro Woche“ nur entmutigend
  const ersteWoche = ws.findIndex((w) => w.trainings > 0);
  const schnittText = ersteWoche >= 0 && ws.length - ersteWoche >= 4 ? t("fp.ue.dieseSchnitt", { n: dezi(schnitt) }) : "";

  const kachel = (cls: string, titel: string, wert: string, unter: string): HTMLElement =>
    h("div", { class: `fp-kachel ${cls}` }, h("dt", {}, titel), h("dd", { class: "fp-kachel-wert" }, wert), h("dd", { class: "caption" }, unter));
  wurzel.append(
    h(
      "section",
      { class: "karte abschnitt", "data-karte": "kennzahlen" },
      h("h2", { class: "h-abschnitt" }, t("fp.ue.diese")),
      h(
        "dl",
        { class: "fp-kacheln" },
        kachel("fp-k-trainings", t("fp.ue.trainings"), t("fp.ue.dieseWert", { n: streak.diese_woche.anzahl, ziel }), schnittText),
        kachel("fp-k-serie", t("fp.ue.serie"), streak.aktuell > 0 ? t("fp.ue.serieWert", { n: streak.aktuell }) : t("fp.ue.serieNull"), t("fp.ue.serieLang", { n: streak.laengste })),
        kachel("fp-k-volumen", t("fp.ue.volumen"), t("fp.ue.volumenWert", { n: jetzt.saetze }), t("fp.ue.volumenKg", { n: Math.round(jetzt.volumenKg).toLocaleString("de-DE") })),
      ),
    ),
  );

  // Sätze je Woche (12 Wochen)
  const max = Math.max(...ws.map((w) => w.saetze));
  wurzel.append(
    h(
      "section",
      { class: "karte abschnitt", "data-karte": "wochen" },
      h("h2", { class: "h-abschnitt" }, t("fp.ue.wochenTitel")),
      balkendiagramm({
        titel: t("fp.ue.wochenTitel"),
        beschreibung: t("fp.ue.wochenBeschr"),
        kurz: t("fp.ue.wochenKurz", { n: max }),
        werte: ws.map((w, i) => ({ label: w.start, kurz: datumTM(w.start), wert: w.saetze, text: String(w.saetze), hervor: i === ws.length - 1 })),
        tabelle: {
          beschriftung: t("fp.ue.wochenTab"),
          spalten: [t("fp.ue.spalteWoche"), t("fp.ue.spalteSaetze"), t("fp.ue.spalteTrainings"), t("fp.ue.spalteVolumen")],
          zeilen: [...ws].reverse().map((w) => [datumDe(w.start), String(w.saetze), String(w.trainings), Math.round(w.volumenKg).toLocaleString("de-DE")]),
        },
      }),
    ),
  );

  // Letzte Rekorde
  const prs = letztePrs(inh, heute(), 5);
  const liste = h("ul", { class: "fp-liste", "data-liste": "prs" });
  for (const p of prs) {
    const x = inh.byId.get(p.uebungId);
    if (!x) continue;
    const a = anzeigeSatz(profilVon(x), p.satz, { koerpergewicht_kg: p.satz.koerpergewicht_kg });
    const art = REIHENFOLGE.find((k) => p.arten.includes(k)) ?? p.arten[0]!;
    const artText = t(`verlauf.art.${art}`);
    liste.append(
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: "fp-zeile", "data-uebung": x.id },
          h("span", { class: "fp-zeile-text" }, h("strong", {}, x.kurzname || x.name), h("span", { class: "caption" }, artText)),
          h("span", { class: "fp-zeile-wert" }, h("span", { class: "pr-chip" }, icon("pokal", 14), t("verlauf.pr")), satzText(a), h("span", { class: "caption" }, p.satz.datum === heute() ? t("fp.ue.prDatumHeute") : datumTM(p.satz.datum))),
        ),
      ),
    );
    liste.lastElementChild!.querySelector("button")!.addEventListener("click", () => zuKraft(x.id));
  }
  const prKarte = h("section", { class: "karte abschnitt", "data-karte": "prs" }, h("h2", { class: "h-abschnitt" }, t("fp.ue.prTitel")));
  if (prs.length === 0) prKarte.append(h("p", { class: "leer-text" }, t("fp.ue.prLeer")));
  else prKarte.append(liste);
  if (index().nachUebung.size > 0) {
    const alle = h("button", { type: "button", class: "text-knopf fp-link" }, t("fp.ue.prAlle"));
    alle.addEventListener("click", () => zuKraft(null));
    prKarte.append(alle);
  }

  wurzel.append(erholungKarte(inh), muskelKarte(inh), prKarte);
  return wurzel;
}

// ------------------------------------------------------------------ Muskelvolumen
const OPA_MIN = 0.3;
function karteSvg(inh: Inhalt, mw: MuskelWoche): { svg: SVGSVGElement; haupt: string[]; neben: string[] } {
  const haupt = Object.keys(mw.gesamt).filter((id) => (mw.haupt[id] ?? 0) > 0 && mw.gesamt[id]! > 0);
  const neben = Object.keys(mw.gesamt).filter((id) => !haupt.includes(id) && mw.gesamt[id]! > 0);
  const svg = parseKartenSvg(inh.basis.muskelKarteSvg);
  svg.setAttribute("class", "muskel-svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  // Rollenfarbe (Haupt rot / Neben blau) wie WP8/WP9 über FitFig; Intensität = Deckkraft je Fläche
  fitfig().colorMap(svg, { primary: haupt, secondary: neben });
  for (const id of [...haupt, ...neben]) {
    const o = OPA_MIN + (1 - OPA_MIN) * Math.min(1, mw.gesamt[id]! / ZIELBAND_SAETZE_WOCHE.max);
    svg.querySelectorAll(`[data-m="${id}"]`).forEach((el) => ((el as SVGElement).style.opacity = o.toFixed(2)));
  }
  return { svg, haupt, neben };
}

function muskelKarte(inh: Inhalt): HTMLElement {
  const karte = h("section", { class: "karte abschnitt", "data-karte": "muskel" }, h("h2", { class: "h-abschnitt" }, t("fp.mv.titel")));
  const kopf = h("div", { class: "fp-wochenwahl" });
  const koerper = h("div", { class: "fp-muskel-koerper" });
  const namen: MuskelNamen = inh.basis.muskelNamen;
  const name = (id: string): string => namen[id]?.kurz ?? namen[id]?.name ?? id;

  const zeichne = (): void => {
    const start = addiereTage(wochenStart(heute()), 7 * muskelOffset);
    const mw = muskelWoche(inh, start);
    const wtext = muskelOffset === 0 ? t("fp.mv.wocheAktuell", { d: datumTM(start) }) : t("fp.mv.woche", { d: datumTM(start) });
    const zu = h("button", { type: "button", class: "fp-icon-knopf", "aria-label": t("fp.mv.zurueck"), "data-aktion": "woche-zurueck" }, icon("zurueck", 24));
    const vor = h("button", { type: "button", class: "fp-icon-knopf", "aria-label": t("fp.mv.vor"), "data-aktion": "woche-vor" }, icon("vor", 24));
    if (muskelOffset >= 0) vor.setAttribute("aria-disabled", "true");
    zu.addEventListener("click", () => ((muskelOffset -= 1), zeichne()));
    vor.addEventListener("click", () => {
      if (muskelOffset >= 0) return;
      muskelOffset += 1;
      zeichne();
    });
    kopf.replaceChildren(zu, h("span", { class: "fp-wochenwahl-text", "aria-live": "polite", "data-woche": start }, wtext), vor);

    const ids = Object.keys(mw.gesamt).filter((id) => mw.gesamt[id]! > 0).sort((a, b) => mw.gesamt[b]! - mw.gesamt[a]! || name(a).localeCompare(name(b), "de"));
    if (ids.length === 0) {
      koerper.replaceChildren(h("p", { class: "leer-text", "data-leer": "1" }, t("fp.mv.leer")));
      return;
    }
    const { svg, haupt } = karteSvg(inh, mw);
    const liste = h("ul", { class: "mv-liste", "data-liste": "muskeln" });
    const sichtbar = alleMuskeln ? ids : ids.slice(0, 8);
    for (const id of sichtbar) {
      const v = mw.gesamt[id]!;
      const istHaupt = haupt.includes(id);
      const stufe = t(`fp.mv.stufe.${volumenStufe(v)}`);
      liste.append(
        h(
          "li",
          { class: "mv-zeile", "data-muskel": id, "data-rolle": istHaupt ? "haupt" : "neben" },
          h("span", { class: "mv-name" }, h("span", { class: `mv-punkt mv-punkt-${istHaupt ? "haupt" : "neben"}`, "aria-hidden": "true" }), name(id), h("span", { class: "caption mv-rolle" }, t(istHaupt ? "fp.mv.hauptKurz" : "fp.mv.nebenKurz"))),
          h("span", { class: "mv-wert" }, t("fp.mv.zeile", { wert: kurzZahl(Math.round(v * 10) / 10), stufe })),
          zielBalken(v, Math.max(ZIELBAND_SAETZE_WOCHE.max, ...ids.map((i) => mw.gesamt[i]!)), ZIELBAND_SAETZE_WOCHE, istHaupt ? "zb-haupt" : "zb-neben"),
        ),
      );
    }
    const karteEl = h(
      "figure",
      { class: "fp-karte-bild", role: "img", "aria-label": t("fp.mv.karteLabel", { liste: ids.slice(0, 8).map((i) => `${name(i)} ${kurzZahl(Math.round(mw.gesamt[i]! * 10) / 10)}`).join(", ") }) },
      h("div", { class: "muskel-bild" }, svg),
      h("div", { class: "muskel-seiten", "aria-hidden": "true" }, h("span", {}, t("muskel.vorne")), h("span", {}, t("muskel.hinten"))),
    );
    const schluessel = h(
      "p",
      { class: "caption muskel-schluessel" },
      h("span", { class: "muskel-punkt", style: "background:var(--color-muscle-main)", "aria-hidden": "true" }),
      t("fp.mv.haupt"),
      h("span", { class: "muskel-punkt", style: "background:var(--color-muscle-sec)", "aria-hidden": "true" }),
      t("fp.mv.neben"),
    );
    const kinder: HTMLElement[] = [karteEl, schluessel, h("p", { class: "caption" }, t("fp.mv.deckkraft", { max: ZIELBAND_SAETZE_WOCHE.max })), liste];
    if (ids.length > 8) {
      const knopf = h("button", { type: "button", class: "text-knopf fp-link", "data-aktion": "muskeln-mehr" }, alleMuskeln ? t("fp.mv.weniger") : t("fp.mv.mehr", { n: ids.length }));
      knopf.addEventListener("click", () => ((alleMuskeln = !alleMuskeln), zeichne()));
      kinder.push(knopf);
    }
    koerper.replaceChildren(...kinder);
  };
  zeichne();
  karte.append(h("p", { class: "caption" }, t("fp.mv.info", { min: ZIELBAND_SAETZE_WOCHE.min, max: ZIELBAND_SAETZE_WOCHE.max })), kopf, koerper);
  return karte;
}
