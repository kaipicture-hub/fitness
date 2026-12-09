// Zeile B (kompakt): Muskelkarte (beide Seiten) als Vorschaubild, Kurzname, „Muskel · Equipment“, Status rechts.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import type { Sicht } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { muskelKarte } from "../../components/muskelkarte.ts";
import { gruende, statusBadge, untertitel } from "./anzeige.ts";

export function zeileB(inh: Inhalt, sicht: Sicht, x: UiUebung): HTMLElement {
  const s = sicht.status(x.id);
  const mk = muskelKarte({ svgText: inh.basis.muskelKarteSvg, muskeln: inh.basis.muskeln[x.id] ?? { primary: x.muscles_hint.primary, secondary: x.muscles_hint.secondary, art: "kraft" }, namen: inh.basis.muskelNamen, legende: false, seiten: false });
  const bild = h("div", { class: "uz-bild", "aria-hidden": "true" }, mk);
  if (inh.basis.posenVerfuegbar.has(x.id)) bild.append(h("span", { class: "uz-play" }, icon("play", 12)));
  const text = h("div", { class: "uz-text" }, h("span", { class: "uz-name" }, x.kurzname || x.name), h("span", { class: "uz-unter caption" }, untertitel(inh, x)));
  if (s === "ausblenden") {
    const g = gruende(inh, sicht, sicht.bewertung(x.id), 1)[0];
    if (g) text.append(h("span", { class: "uz-grund caption" }, g));
  }
  const badge = statusBadge(s, sicht);
  const a = h("a", { class: `uz uz-${s}`, href: `#/uebungen/${encodeURIComponent(x.id)}`, "data-uebung": x.id, "aria-label": `${x.name}${badge ? ", " + badge.textContent : ""}` }, bild, text);
  if (badge) a.append(badge);
  return a;
}
