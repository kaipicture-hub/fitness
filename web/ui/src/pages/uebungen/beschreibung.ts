// Beschreibung: Kern sichtbar (Kurzbeschreibung, Ausgangsposition, Schritte, Sicherheit), Rest aufklappbar.
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import type { Beschreibung, Beschreibungen } from "../../lib/inhalt.ts";

export function beschreibungAbschnitt(b: Beschreibung | undefined, texte: Beschreibungen): HTMLElement {
  const sek = h("section", { class: "karte abschnitt beschreibung", "data-abschnitt": "beschreibung" }, h("h2", { class: "h-abschnitt" }, t("beschreibung.titel")));
  if (!b) {
    sek.append(h("p", { class: "leer-text" }, t("beschreibung.fehlt")));
    return sek;
  }
  sek.append(h("p", { class: "beschreibung-kurz" }, b.kurz));
  if (b.ausgangsposition) sek.append(h("h3", {}, t("beschreibung.ausgang")), h("p", {}, b.ausgangsposition));
  if (b.schritte?.length) sek.append(h("h3", {}, t("beschreibung.schritte")), h("ol", { class: "schritte" }, ...b.schritte.map((s) => h("li", {}, s.text))));
  const sicher = b.sicherheit ? texte.sicherheitTexte[b.sicherheit] : undefined;
  if (sicher) sek.append(h("p", { class: "sicherheit caption" }, h("strong", {}, t("beschreibung.sicherheit") + " "), sicher));

  const mehr: HTMLElement[] = [];
  if (b.cues?.length) mehr.push(h("h3", {}, t("beschreibung.cues")), h("ul", {}, ...b.cues.map((c) => h("li", {}, c))));
  if (b.fehler?.length) mehr.push(h("h3", {}, t("beschreibung.fehler")), h("ul", { class: "fehler-liste" }, ...b.fehler.map((f) => h("li", {}, h("strong", {}, f.titel), " – ", f.korrektur))));
  if (b.atmung || b.tempo?.text) mehr.push(h("h3", {}, t("beschreibung.atmungTempo")), h("p", {}, [b.atmung, b.tempo?.text].filter(Boolean).join(" ")));
  const e = b.tipps?.["einsteiger"], p = b.tipps?.["profi"];
  if (e) mehr.push(h("h3", {}, t("beschreibung.einsteiger")), h("p", {}, e.text));
  if (p) mehr.push(h("h3", {}, t("beschreibung.profi")), h("p", {}, p.text));
  if (mehr.length) {
    const d = h("details", { class: "mehr", "data-aktion": "beschreibung-mehr" }, h("summary", {}, t("beschreibung.mehr")), h("div", { class: "mehr-inhalt" }, ...mehr));
    sek.append(d);
  }
  return sek;
}
