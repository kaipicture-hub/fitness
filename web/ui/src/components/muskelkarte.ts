import { fitfig, muskelModell, zeichenMuskeln, tiefeMuskeln, alleEintraege, DEHNUNG_SCHRAFFUR_CSS, type Muskeln, type MuskelNamen, type MuskelModell, type MuskelEintrag, type MuskelRolle } from "@fitness/render";
import { h } from "../lib/dom.ts";
import { t } from "../lib/texte.ts";

const tiefCache = new Map<string, Set<string>>();
/** Tiefe Muskeln der Karte (einmal je SVG-Text ermittelt) */
export function tiefeFuer(svgText: string): Set<string> {
  let s = tiefCache.get(svgText);
  if (!s) {
    s = tiefeMuskeln(svgText);
    tiefCache.set(svgText, s);
  }
  return s;
}

/** Basis-SVG aus dem Inhaltspaket (muskelkarte.svg) parsen; Skripte/Fremdobjekte/Ereignis-Attribute werden verworfen. */
const parseCache = new Map<string, SVGSVGElement>();
export function parseKartenSvg(text: string): SVGSVGElement {
  // Einmal parsen und bereinigen, danach nur klonen (Listenzeilen: 50 kB Markup je Zeile wären beim Scrollen zu teuer).
  const vorlage = parseCache.get(text) ?? parseNeu(text);
  parseCache.set(text, vorlage);
  return vorlage.cloneNode(true) as SVGSVGElement;
}

function parseNeu(text: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const wurzel = doc.documentElement;
  if (!wurzel || wurzel.localName !== "svg" || doc.querySelector("parsererror")) throw new Error("muskelkarte.svg ungültig");
  wurzel.querySelectorAll("script, foreignObject, iframe, object, embed").forEach((e) => e.remove());
  wurzel.querySelectorAll("*").forEach((e) => {
    for (const a of Array.from(e.attributes)) {
      if (a.name.toLowerCase().startsWith("on") || (a.name.endsWith("href") && !a.value.startsWith("#"))) e.removeAttribute(a.name);
    }
  });
  return document.importNode(wurzel, true) as unknown as SVGSVGElement;
}

const ROLLEN_TEXT: Record<MuskelRolle, "muskel.haupt" | "muskel.neben" | "muskel.gedehnt" | "muskel.beteiligt"> = {
  haupt: "muskel.haupt",
  neben: "muskel.neben",
  gedehnt: "muskel.gedehnt",
  beteiligt: "muskel.beteiligt",
};

function name(e: MuskelEintrag): string {
  return e.tief ? `${e.name} (${t("muskel.tief")})` : e.name;
}

/** Farbfläche für Legende/Chips. Dehnung ist immer schraffiert (Opus R5: nie nur Farbe). */
export function muskelFarbpunkt(e: MuskelEintrag): HTMLElement {
  const s = h("span", { class: `muskel-punkt${e.schraffur ? " muskel-punkt-schraffur" : ""}`, "aria-hidden": "true" });
  s.style.background = e.schraffur ? DEHNUNG_SCHRAFFUR_CSS : e.farbe;
  s.dataset["rolle"] = e.rolle;
  return s;
}

function gruppenText(m: MuskelModell): string {
  return m.gruppen.map((g) => `${t(ROLLEN_TEXT[g.rolle])}: ${g.eintraege.map(name).join(", ")}.`).join(" ");
}

/** Legende: Gruppen „Haupt-/Nebenmuskeln“ bzw. „Gedehnt/Beteiligt“ mit Farbpunkt (Dehnung schraffiert). */
export function muskelLegende(m: MuskelModell): HTMLElement {
  if (m.leer) return h("p", { class: "caption muskel-leer" }, t("muskel.keine"));
  const liste = h("ul", { class: "muskel-legende" });
  for (const g of m.gruppen) {
    liste.append(h("li", { class: "muskel-gruppe" }, t(ROLLEN_TEXT[g.rolle])));
    for (const e of g.eintraege) liste.append(h("li", { class: "muskel-eintrag", "data-muskel": e.id, "data-rolle": e.rolle }, muskelFarbpunkt(e), name(e)));
  }
  return liste;
}

/** Chips (Kurzform für Listenzeilen/Detailkopf): Farbpunkt + Name, Dehnung schraffiert. Nicht antippbar (reine Anzeige). */
export function muskelChips(m: MuskelModell, max = 6): HTMLElement {
  const wrap = h("ul", { class: "muskel-chips", "aria-label": t("muskel.chips") });
  const alle = alleEintraege(m);
  for (const e of alle.slice(0, max)) {
    wrap.append(h("li", { class: "muskel-chip", "data-rolle": e.rolle }, muskelFarbpunkt(e), h("span", {}, name(e))));
  }
  if (alle.length > max) wrap.append(h("li", { class: "muskel-chip muskel-chip-mehr" }, `+${alle.length - max}`));
  return wrap;
}

export interface MuskelkarteOptionen {
  svgText: string;
  muskeln: Muskeln;
  namen: MuskelNamen;
  /** Legende unter der Karte (Standard: ja) */
  legende?: boolean;
  /** Beschriftung „Vorderseite/Rückseite“ unter der Karte (Standard: ja) */
  seiten?: boolean;
}

/** Muskelkarte: beide Seiten (Vorder-/Rückansicht) + Legende. Einfärbung zur Laufzeit durch FitFig.colorMap. */
export function muskelKarte(o: MuskelkarteOptionen): HTMLElement {
  const modell = muskelModell(o.muskeln, o.namen, tiefeFuer(o.svgText));
  const svg = parseKartenSvg(o.svgText);
  svg.setAttribute("class", "muskel-svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t("muskel.kartenText", { gruppen: modell.leer ? t("muskel.keine") : gruppenText(modell) }));
  fitfig().colorMap(svg, zeichenMuskeln(o.muskeln));
  const fig = h("figure", { class: "muskelkarte" + (modell.dehnung ? " muskelkarte-dehnung" : ""), "data-art": o.muskeln.art ?? "kraft" }, h("div", { class: "muskel-bild" }, svg));
  if (o.seiten !== false) fig.append(h("div", { class: "muskel-seiten", "aria-hidden": "true" }, h("span", {}, t("muskel.vorne")), h("span", {}, t("muskel.hinten"))));
  if (o.legende !== false) {
    fig.append(muskelLegende(modell));
    if (!modell.dehnung && !modell.leer) {
      fig.append(
        h(
          "p",
          { class: "caption muskel-schluessel", "aria-hidden": "true" },
          h("span", { class: "muskel-punkt", style: "background:var(--color-muscle-main)" }),
          t("muskel.schluesselHaupt"),
          h("span", { class: "muskel-punkt", style: "background:var(--color-muscle-sec)" }),
          t("muskel.schluesselNeben"),
        ),
      );
    }
  }
  return fig;
}
