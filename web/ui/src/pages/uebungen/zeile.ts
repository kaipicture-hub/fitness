// Zeile B (kompakt): Muskelkarte (beide Seiten) als Vorschaubild, Kurzname, „Muskel · Equipment“, Status rechts.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import type { Sicht } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { muskelKarte } from "../../components/muskelkarte.ts";
import { grundKurz, statusBadge, untertitel } from "./anzeige.ts";

// Vorschaubilder je Übung einmal bauen und beim Recycling der Listenzeilen nur klonen (Scrollen bleibt flüssig).
const bildCache = new Map<string, HTMLElement>();
function bildFuer(inh: Inhalt, x: UiUebung): HTMLElement {
  const key = x.eigen ? `${x.id}|${inh.stand}` : x.id;
  const vorhanden = bildCache.get(key);
  if (vorhanden) return vorhanden.cloneNode(true) as HTMLElement;
  const mk = muskelKarte({ svgText: inh.basis.muskelKarteSvg, muskeln: inh.basis.muskeln[x.id] ?? { primary: x.muscles_hint.primary, secondary: x.muscles_hint.secondary, art: "kraft" }, namen: inh.basis.muskelNamen, legende: false, seiten: false });
  const bild = h("div", { class: "uz-bild", "aria-hidden": "true" }, mk);
  if (inh.basis.posenVerfuegbar.has(x.id)) bild.append(h("span", { class: "uz-play" }, icon("play", 12)));
  if (bildCache.size > 300) bildCache.clear();
  bildCache.set(key, bild);
  return bild.cloneNode(true) as HTMLElement;
}

export function zeileB(inh: Inhalt, sicht: Sicht, x: UiUebung): HTMLElement {
  const s = sicht.status(x.id);
  const bild = bildFuer(inh, x);
  const text = h("div", { class: "uz-text" }, h("span", { class: "uz-name" }, x.kurzname || x.name), " ");
  // Nicht empfohlene Übungen (einblendbar) nennen den Grund statt der Muskeln – die Zeile bleibt zweizeilig.
  const g = s === "ausblenden" ? grundKurz(inh, sicht.bewertung(x.id)) : null;
  text.append(g ? h("span", { class: "uz-grund caption" }, t("liste.grund", { grund: g })) : h("span", { class: "uz-unter caption" }, untertitel(inh, x)));
  const badge = statusBadge(s, sicht);
  // Kein aria-label: Der Name kommt aus dem sichtbaren Inhalt (axe label-content-name-mismatch); Leerzeichen trennen die Teile.
  const a = h("a", { class: `uz uz-${s}`, href: `#/uebungen/${encodeURIComponent(x.id)}`, "data-uebung": x.id }, bild, text);
  if (badge) a.append(" ", badge);
  // Langname nur für Screenreader, wenn sichtbar der Kurzname steht.
  if (x.kurzname && x.kurzname !== x.name) a.append(" ", h("span", { class: "sr-only" }, x.name));
  return a;
}
