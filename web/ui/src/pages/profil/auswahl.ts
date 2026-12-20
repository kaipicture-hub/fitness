// Einfachwahl als große Antwortknöpfe (Rückfragen, Seite, Level): radiogroup, Roving-Tabindex, Pfeiltasten, Tippfläche ≥ 52 px.
import { h, neueId } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";

export interface AuswahlOption {
  id: string;
  text: string;
  /** zweite Zeile (z. B. Erklärung) */
  hinweis?: string;
  /** „Weiß ich nicht“ – optisch abgesetzt */
  unklar?: boolean;
  /** zusätzliche Elemente unter dem Text (z. B. Status-Chips) */
  extra?: HTMLElement[];
}

export function auswahlGruppe(o: { legende: string; hilfe?: string; optionen: AuswahlOption[]; wert: string | null; spalten?: 1 | 2; schluessel?: string; /** Legende nur für Screenreader (wenn eine Überschrift dasselbe sagt) */ legendeVersteckt?: boolean; onWaehl: (id: string) => void }): HTMLElement {
  const gid = neueId("ag");
  const legende = h("legend", { class: `ag-legende${o.legendeVersteckt ? " sr-only" : ""}`, id: `${gid}-l` }, o.legende);
  const hilfeEl = o.hilfe ? h("p", { class: "caption ag-hilfe", id: `${gid}-h` }, o.hilfe) : null;
  const liste = h("div", { class: `ag-liste${o.spalten === 2 ? " ag-2" : ""}`, role: "radiogroup", "aria-labelledby": `${gid}-l`, "aria-describedby": hilfeEl ? `${gid}-h` : null });
  const knoepfe: HTMLButtonElement[] = [];
  const hatWahl = o.wert !== null && o.optionen.some((x) => x.id === o.wert);
  o.optionen.forEach((opt, i) => {
    const an = opt.id === o.wert;
    const b = h(
      "button",
      { type: "button", class: `ag-opt${an ? " ag-an" : ""}${opt.unklar ? " ag-unklar" : ""}`, role: "radio", "aria-checked": String(an), tabindex: an || (!hatWahl && i === 0) ? 0 : -1, "data-opt": opt.id, "data-fokus": o.schluessel ? `${o.schluessel}:${opt.id}` : null },
      h("span", { class: "ag-punkt", "aria-hidden": "true" }, an ? icon("haken", 16) : null),
      h("span", { class: "ag-text" }, opt.text, opt.hinweis ? h("span", { class: "caption ag-zusatz" }, opt.hinweis) : null, ...(opt.extra ? [h("span", { class: "reihe ag-extra" }, ...opt.extra)] : [])),
    );
    b.addEventListener("click", () => o.onWaehl(opt.id));
    b.addEventListener("keydown", (e) => {
      const n = o.optionen.length;
      const s = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
      if (!s) return;
      e.preventDefault();
      knoepfe[(i + s + n) % n]?.focus();
    });
    knoepfe.push(b);
    liste.append(b);
  });
  return h("fieldset", { class: "ag" }, legende, hilfeEl, liste);
}

/** `replaceChildren` mit auslassbaren Kindern (null/false = nichts). */
export function ersetzeKinder(el: HTMLElement, ...kinder: (Node | string | null | undefined | false)[]): void {
  el.replaceChildren(...(kinder.filter((k) => k !== null && k !== undefined && k !== false) as (Node | string)[]));
}
