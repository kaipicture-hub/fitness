// Übungs-Picker: Suche + Filter der Übungsliste (WP10a: Core-Suche, `wende`) in einem Sheet. Nicht empfohlene Übungen bleiben ausgeblendet.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { beschwerdenSicht } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { chip } from "../../components/chip.ts";
import { button } from "../../components/button.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { KATEGORIEN, neuerFilter, wende } from "../uebungen/filter.ts";
import { statusBadge, untertitel } from "../uebungen/anzeige.ts";

const SEITE = 30;

export function oeffnePicker(inh: Inhalt, o: { titel: string; beiWahl: (x: UiUebung) => void }): void {
  const f = neuerFilter();
  const sicht = beschwerdenSicht(inh);
  const eingabe = h("input", { type: "search", class: "feld-suche", autocomplete: "off", autocapitalize: "none", spellcheck: "false", maxlength: 80, placeholder: t("suche.platzhalter"), "aria-label": t("suche.label"), "data-feld": "picker-suche" });
  const sucheFeld = h("div", { class: "suche" }, icon("suche", 20), eingabe);
  const kat = h("select", { class: "feld-auswahl", "aria-label": t("filter.kategorie"), "data-feld": "picker-kategorie" }, h("option", { value: "" }, t("plaene.alleKategorien")), ...KATEGORIEN.map((k) => h("option", { value: k }, t(`kat.${k}` as TextKey))));
  kat.addEventListener("change", () => { f.kategorie = kat.value ? new Set([kat.value]) : new Set(); n = SEITE; zeichne(); });
  const habe = chip({ label: t("filter.wasIchHabe"), ausgewaehlt: f.wasIchHabe, onChange: (an) => { f.wasIchHabe = an; n = SEITE; zeichne(); } });
  const eigen = chip({ label: t("eigene.filter"), ausgewaehlt: false, onChange: (an) => { f.nurEigene = an; n = SEITE; zeichne(); } });
  const zusammen = h("p", { class: "caption", role: "status", "aria-live": "polite" });
  const ul = h("ul", { class: "picker-liste", "aria-label": t("liste.label") });
  const mehr = button({ label: t("liste.mehr"), art: "sekundaer", voll: true, onClick: () => { n += SEITE; zeichne(); } });
  let n = SEITE;
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  let timer = 0;
  eingabe.addEventListener("input", () => { window.clearTimeout(timer); timer = window.setTimeout(() => { f.q = eingabe.value; n = SEITE; zeichne(); }, 120); });

  function zeichne(): void {
    const e = wende(inh, f, sicht);
    zusammen.replaceChildren(t("liste.anzahl", { n: e.liste.length, m: e.gesamt }));
    if (e.ausgeblendet > 0) zusammen.append(" · ", t("liste.wegenBeschwerden", { n: e.ausgeblendet }));
    ul.replaceChildren();
    for (const x of e.liste.slice(0, n)) {
      const s = sicht.status(x.id);
      const badge = statusBadge(s, sicht);
      const b = h("button", { type: "button", class: "picker-zeile", "data-uebung": x.id, "aria-label": `${x.name}${badge ? ", " + badge.textContent : ""}` },
        h("span", { class: "uz-text" }, h("span", { class: "uz-name" }, x.kurzname || x.name), h("span", { class: "uz-unter caption" }, untertitel(inh, x))), badge);
      b.addEventListener("click", () => { sh?.schliessen(); o.beiWahl(x); });
      ul.append(h("li", {}, b));
    }
    mehr.hidden = e.liste.length <= n;
    if (e.liste.length === 0) ul.append(h("li", { class: "leer-text" }, t("liste.leerFilter")));
  }
  zeichne();
  sh = oeffneSheet({ titel: o.titel, inhalt: [sucheFeld, h("div", { class: "reihe" }, habe, eigen, kat), zusammen, ul, mehr], fokus: () => eingabe });
  sh.element.classList.add("sheet-hoch");
}
