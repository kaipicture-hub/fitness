// Fortschritt · Kalender: Monatsansicht der Trainingstage (Tabelle mit Tag-Schaltflächen), Tagesdetails darunter.
import { dauerText, isoWochentag } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { datumLang, heute } from "./hilfe.ts";
import { index } from "./daten.ts";

const WT: TextKey[] = ["fp.ka.wt.mo", "fp.ka.wt.di", "fp.ka.wt.mi", "fp.ka.wt.do", "fp.ka.wt.fr", "fp.ka.wt.sa", "fp.ka.wt.so"];
let jahr = 0, monat = 0; // 1–12
let gewaehlt = "";

const pad = (n: number): string => String(n).padStart(2, "0");
const monatsName = (j: number, m: number): string => new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" }).format(new Date(j, m - 1, 1));

export function kalender(): HTMLElement {
  const wurzel = h("div", { class: "fp-bereich", "data-bereich": "kalender" });
  const h0 = heute();
  if (jahr === 0) {
    jahr = +h0.slice(0, 4);
    monat = +h0.slice(5, 7);
    gewaehlt = h0;
  }
  const karte = h("section", { class: "karte abschnitt", "data-karte": "kalender" });
  const detail = h("section", { class: "karte abschnitt", "data-karte": "tag", "aria-live": "polite" });
  const zeichne = (): void => {
    const ix = index();
    const ersterWt = isoWochentag(`${jahr}-${pad(monat)}-01`);
    const tage = new Date(jahr, monat, 0).getDate();
    const nav = h("div", { class: "fp-wochenwahl" });
    const zu = h("button", { type: "button", class: "fp-icon-knopf", "aria-label": t("fp.ka.vorher"), "data-aktion": "monat-zurueck" }, icon("zurueck", 24));
    const vor = h("button", { type: "button", class: "fp-icon-knopf", "aria-label": t("fp.ka.naechster"), "data-aktion": "monat-vor" }, icon("vor", 24));
    const istJetzt = jahr === +h0.slice(0, 4) && monat === +h0.slice(5, 7);
    if (istJetzt) vor.setAttribute("aria-disabled", "true");
    zu.addEventListener("click", () => { monat -= 1; if (monat < 1) { monat = 12; jahr -= 1; } zeichne(); });
    vor.addEventListener("click", () => { if (istJetzt) return; monat += 1; if (monat > 12) { monat = 1; jahr += 1; } zeichne(); });
    nav.append(zu, h("h2", { class: "fp-wochenwahl-text h-abschnitt", "data-monat": `${jahr}-${pad(monat)}` }, monatsName(jahr, monat)), vor);

    const tb = h("table", { class: "fp-kalender", "aria-label": t("fp.ka.tabelle", { m: monatsName(jahr, monat) }) });
    tb.append(h("thead", {}, h("tr", {}, ...WT.map((k) => h("th", { scope: "col", abbr: t(k) }, t(k))))));
    const body = h("tbody", {});
    let zeile = h("tr", {});
    let trainings = 0, trainingsTage = 0;
    for (let i = 1; i < ersterWt; i++) zeile.append(h("td", { class: "fp-tag-leer" }));
    for (let d = 1; d <= tage; d++) {
      const datum = `${jahr}-${pad(monat)}-${pad(d)}`;
      const n = ix.proTag.get(datum)?.length ?? 0;
      if (n > 0) { trainings += n; trainingsTage++; }
      const lang = datumLang(datum);
      const b = h(
        "button",
        {
          type: "button",
          class: `fp-tag${n > 0 ? " fp-tag-training" : ""}${datum === h0 ? " fp-tag-heute" : ""}`,
          "data-datum": datum,
          "data-training": n,
          "aria-label": `${n === 0 ? t("fp.ka.tagKein", { d: lang }) : n === 1 ? t("fp.ka.tag", { d: lang, n }) : t("fp.ka.tagMehr", { d: lang, n })}${datum === h0 ? `, ${t("fp.ka.heute")}` : ""}`,
          "aria-pressed": datum === gewaehlt ? "true" : "false",
        },
        h("span", { class: "fp-tag-zahl" }, String(d)),
        n > 0 ? h("span", { class: "fp-tag-punkt", "aria-hidden": "true" }, n > 1 ? String(n) : "") : null,
      );
      b.addEventListener("click", () => {
        gewaehlt = datum;
        tb.querySelectorAll(".fp-tag").forEach((el) => el.setAttribute("aria-pressed", String(el === b)));
        zeigeTag();
      });
      zeile.append(h("td", {}, b));
      if ((ersterWt - 1 + d) % 7 === 0) { body.append(zeile); zeile = h("tr", {}); }
    }
    if (zeile.childElementCount > 0) {
      while (zeile.childElementCount < 7) zeile.append(h("td", { class: "fp-tag-leer" }));
      body.append(zeile);
    }
    tb.append(body);
    karte.replaceChildren(nav, tb, h("p", { class: "caption fp-kal-summe", "data-summe": String(trainings) }, trainings === 0 ? t("fp.ka.keine") : t("fp.ka.zusammen", { n: trainings, t: trainingsTage })), h("p", { class: "caption" }, t("fp.ka.hinweis")));
    zeigeTag();
  };
  const zeigeTag = (): void => {
    const ix = index();
    const ws = ix.proTag.get(gewaehlt) ?? [];
    detail.replaceChildren(h("h3", { class: "h-abschnitt", "data-tag": gewaehlt }, datumLang(gewaehlt)));
    if (ws.length === 0) { detail.append(h("p", { class: "leer-text", "data-leer": "1" }, t("fp.ka.detailKein"))); return; }
    const ul = h("ul", { class: "fp-liste", "data-liste": "tag" });
    for (const w of ws) {
      const dauer = w["beendet_am"] && w["gestartet_am"] ? dauerText(Math.round((w["beendet_am"] - w["gestartet_am"]) / 1000)) : "–";
      ul.append(h("li", { class: "fp-eintrag" }, h("span", { class: "fp-zeile-text" }, h("strong", {}, w["name"] || t("fp.ka.detailFrei")), h("span", { class: "caption" }, t("fp.ka.detailZeile", { dauer, saetze: ix.saetzeJeWorkout.get(w["id"]) ?? 0 })))));
    }
    detail.append(ul);
  };
  zeichne();
  wurzel.append(karte, detail);
  return wurzel;
}
