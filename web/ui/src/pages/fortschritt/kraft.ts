// Fortschritt · Kraft: Übungen mit Verlauf; je Übung e1RM-Verlauf (Core), Bestwerte und Rekord-Sätze, pro-Hand-Hinweis wie in WP10a.
import { anzeigeSatz, dauerText, distanzText, kgZuAnzeige, zahlDe } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { segment } from "../../components/segment.ts";
import { leerZustand } from "../../components/leer.ts";
import { profilVon, datumDe, rekordText, REIHENFOLGE } from "../uebungen/verlauf.ts";
import { liniendiagramm, verdichte, type Punkt } from "./diagramm.ts";
import { beideHanteln, index, rekorde, serie, trainierteUebungen, type Serie } from "./daten.ts";
import { achsenZahl, datumKurz, einheit, satzText, grenzeVor, heute, tagX } from "./hilfe.ts";

type Zeitraum = "z3" | "z12" | "zAlle";
let zeitraum: Zeitraum = "z12";
let suchtext = "";
let anzahlListe = 30;

export function kraft(inh: Inhalt, gewaehlt: string | null, waehle: (id: string | null) => void): HTMLElement {
  const wurzel = h("div", { class: "fp-bereich", "data-bereich": "kraft" });
  if (index().nachUebung.size === 0) {
    wurzel.append(leerZustand({ icon: "uebungen", text: t("fp.leer.text"), aktion: t("fp.leer.aktion"), onAktion: () => (location.hash = "#/heute") }));
    return wurzel;
  }
  const x = gewaehlt ? inh.byId.get(gewaehlt) : undefined;
  if (x && index().nachUebung.has(x.id)) wurzel.append(detail(x, () => waehle(null)));
  else wurzel.append(liste(inh, waehle));
  return wurzel;
}

function liste(inh: Inhalt, waehle: (id: string) => void): HTMLElement {
  const alle = trainierteUebungen(inh);
  const sek = h("section", { class: "karte abschnitt", "data-karte": "kraft-liste" }, h("h2", { class: "h-abschnitt" }, t("fp.kr.listeTitel")));
  const suche = h("input", { type: "search", class: "fp-suche", "aria-label": t("fp.kr.suche"), placeholder: t("fp.kr.suche"), maxlength: 80, autocomplete: "off", value: suchtext });
  const ul = h("ul", { class: "fp-liste", "data-liste": "kraft" });
  const mehr = h("button", { type: "button", class: "text-knopf fp-link" }, "");
  const zeichne = (): void => {
    const q = suchtext.trim().toLocaleLowerCase("de");
    const treffer = q ? alle.filter((a) => a.x.name.toLocaleLowerCase("de").includes(q) || (a.x.kurzname ?? "").toLocaleLowerCase("de").includes(q)) : alle;
    ul.replaceChildren();
    if (treffer.length === 0) ul.append(h("li", { class: "leer-text" }, t("fp.kr.leerSuche")));
    for (const a of treffer.slice(0, anzahlListe)) {
      const b = h(
        "button",
        { type: "button", class: "fp-zeile", "data-uebung": a.x.id },
        h("span", { class: "fp-zeile-text" }, h("strong", {}, a.x.kurzname || a.x.name), h("span", { class: "caption" }, t("fp.kr.zeile", { n: a.saetze, t: a.trainings, d: datumDe(a.letztes) }))),
        icon("vor", 20),
      );
      b.addEventListener("click", () => waehle(a.x.id));
      ul.append(h("li", {}, b));
    }
    mehr.hidden = treffer.length <= anzahlListe;
    mehr.textContent = t("fp.kr.mehrListe", { n: Math.max(0, treffer.length - anzahlListe) });
  };
  suche.addEventListener("input", () => {
    suchtext = suche.value;
    anzahlListe = 30;
    zeichne();
  });
  mehr.addEventListener("click", () => ((anzahlListe += 30), zeichne()));
  zeichne();
  sek.append(suche, ul, mehr);
  return sek;
}

function wertText(art: Serie["art"], v: number, e: "kg" | "lb"): string {
  switch (art) {
    case "e1rm": case "gewicht": return `${zahlDe(kgZuAnzeige(v, e), 1)} ${e}`;
    case "zeit": return dauerText(v);
    case "distanz": return distanzText(v);
    case "wdh": return `${v} Wdh`;
  }
}

function detail(x: UiUebung, zurueck: () => void): HTMLElement {
  const e = einheit();
  const wurzel = h("div", { class: "fp-detail", "data-uebung": x.id });
  const back = h("button", { type: "button", class: "zurueck fp-zurueck", "data-aktion": "zurueck" }, icon("zurueck", 20), t("fp.kr.zurueck"));
  back.addEventListener("click", zurueck);
  const kopf = h("div", { class: "fp-detail-kopf" }, h("h2", { class: "h-abschnitt" }, x.name), h("a", { class: "text-knopf fp-link", href: `#/uebungen/${encodeURIComponent(x.id)}` }, t("fp.kr.zurUebung")));
  const verlauf = h("section", { class: "karte abschnitt", "data-karte": "kraft-verlauf" });
  const grafik = h("div", { class: "fp-grafik" });
  const s = serie(x);
  verlauf.append(h("h3", {}, t(`fp.kr.chart.${s.art}`)));

  const zeichne = (): void => {
    const grenze = zeitraum === "z3" ? grenzeVor(heute(), 92) : zeitraum === "z12" ? grenzeVor(heute(), 366) : "";
    const sicht = s.punkte.filter((p) => p.datum >= grenze);
    if (sicht.length === 0) {
      grafik.replaceChildren(h("p", { class: "leer-text", "data-leer": "1" }, t("fp.kr.leerZeitraum")));
      return;
    }
    const roh: Punkt[] = sicht.map((p) => ({ x: tagX(p.datum), y: s.art === "e1rm" || s.art === "gewicht" ? kgZuAnzeige(p.wert, e) : p.wert, xText: datumKurz(p.datum), yText: wertText(s.art, p.wert, e), marke: p.pr }));
    const punkte = verdichte(roh, 60, "max");
    const letzt = sicht[sicht.length - 1]!;
    const hoechst = sicht.reduce((a, p) => (p.wert > a.wert ? p : a), sicht[0]!);
    const yFormat = (v: number, schritt: number): string => {
      if (s.art === "zeit") return dauerText(Math.round(v));
      if (s.art === "distanz") return distanzText(Math.round(v));
      return achsenZahl(v, schritt);
    };
    grafik.replaceChildren(
      liniendiagramm({
        titel: `${x.kurzname || x.name}: ${t(`fp.kr.chart.${s.art}`)}`,
        beschreibung: t("fp.kr.beschr", { n: punkte.length, von: datumDe(sicht[0]!.datum), bis: datumDe(letzt.datum) }),
        kurz: t("fp.kr.kurz", { letzt: wertText(s.art, letzt.wert, e), max: wertText(s.art, hoechst.wert, e) }),
        markeText: t("fp.kr.marke"),
        punkte,
        yFormat,
        tabelle: {
          beschriftung: t("fp.kr.tabBeschr"),
          spalten: [t("fp.kr.spalteDatum"), t("fp.kr.spalteWert"), t("fp.kr.spalteRekord")],
          zeilen: [...sicht].reverse().map((p) => [datumDe(p.datum), wertText(s.art, p.wert, e), p.pr ? t("fp.kr.ja") : ""]),
        },
      }),
    );
  };
  const seg = segment<Zeitraum>({
    label: t("fp.kr.zeitraum"),
    optionen: [{ wert: "z3", label: t("fp.kr.z3") }, { wert: "z12", label: t("fp.kr.z12") }, { wert: "zAlle", label: t("fp.kr.zAlle") }],
    wert: zeitraum,
    onChange: (w) => ((zeitraum = w), zeichne()),
  });
  seg.classList.add("fp-segment-klein");
  verlauf.append(seg, grafik);
  if (s.art === "e1rm") verlauf.append(h("p", { class: "caption" }, t("fp.kr.formel")));
  if (beideHanteln(x)) verlauf.append(h("p", { class: "caption", "data-hinweis": "je-hand-chart" }, t("fp.kr.jeHandChart")));
  zeichne();

  // Bestwerte + Rekord-Sätze
  const r = rekorde(x);
  const profil = profilVon(x);
  const best = h("dl", { class: "bestwerte" });
  for (const art of REIHENFOLGE) {
    const v = r.rekorde[art];
    if (!v) continue;
    best.append(h("div", { class: "bestwert" }, h("dt", {}, t(`verlauf.art.${art}`)), h("dd", {}, rekordText(art, v.wert), h("span", { class: "caption" }, ` · ${datumDe(v.datum)}`))));
  }
  const pr = h("section", { class: "karte abschnitt", "data-karte": "kraft-pr" }, h("h3", {}, t("fp.kr.bestwerte")), best);
  if (beideHanteln(x)) pr.append(h("p", { class: "caption", "data-hinweis": "je-hand" }, t("verlauf.beideHanteln")));
  pr.append(h("h3", {}, t("fp.kr.prListe")));
  const saetze = (index().nachUebung.get(x.id) ?? []).filter((z) => r.prs.has(z.id));
  saetze.sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : (b.erledigt_am ?? 0) - (a.erledigt_am ?? 0)));
  const ul = h("ul", { class: "satz-liste fp-prs", "data-liste": "pr-saetze" });
  let n = 8;
  const mehr = h("button", { type: "button", class: "text-knopf fp-link" }, t("fp.kr.mehrPr"));
  const fuelle = (): void => {
    ul.replaceChildren();
    for (const z of saetze.slice(0, n)) {
      const a = anzeigeSatz(profil, z, { koerpergewicht_kg: z.koerpergewicht_kg });
      const arten = (r.prs.get(z.id) ?? []).map((k) => t(`verlauf.art.${k}`)).join(", ");
      ul.append(h("li", { class: "satz-eintrag fp-pr-zeile" }, h("span", {}, h("strong", {}, datumDe(z.datum)), ` · ${satzText(a)}`), h("span", { class: "pr-chip" }, icon("pokal", 14), t("verlauf.pr")), h("span", { class: "caption fp-pr-arten" }, arten)));
    }
    mehr.hidden = saetze.length <= n;
  };
  mehr.addEventListener("click", () => ((n += 12), fuelle()));
  fuelle();
  if (saetze.length === 0) pr.append(h("p", { class: "leer-text" }, t("fp.kr.prLeer")));
  else pr.append(ul, mehr);
  wurzel.append(back, kopf, verlauf, pr);
  return wurzel;
}
