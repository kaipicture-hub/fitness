// Gemeinsame Anzeige der Plan-Seiten: Kopfzeile mit Zurück-Link, Badges für Beschwerden/Equipment, Gruppenmarke.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import { statusWort } from "../uebungen/anzeige.ts";
import { gruppenName, type EintragInfo } from "./logik.ts";
import type { PlanEintrag } from "@fitness/core";

export function zurueck(href: string, label: string): HTMLElement {
  return h("a", { class: "plan-zurueck", href: `#${href}` }, icon("zurueck", 20), label);
}

/** Zusammenfassung je Liste von Einträgen: Zahl der Übungen mit Vorsicht / nicht empfohlen / fehlendem Gerät. */
export function zaehle(infos: EintragInfo<Pick<PlanEintrag, "uebung_id">>[]): { vorsicht: number; nicht: number; fehlt: number } {
  return {
    vorsicht: infos.filter((i) => i.status === "vorsicht" || i.status === "unbewertet").length,
    nicht: infos.filter((i) => i.status === "ausblenden").length,
    fehlt: infos.filter((i) => i.fehltGeraet).length,
  };
}
export function badgesVon(z: { vorsicht: number; nicht: number; fehlt: number }, beschwerdenAktiv: boolean): HTMLElement[] {
  const r: HTMLElement[] = [];
  if (beschwerdenAktiv && z.nicht > 0) r.push(h("span", { class: "badge badge-danger" }, icon("verboten", 16), t("plaene.nNichtEmpfohlen", { n: z.nicht })));
  if (beschwerdenAktiv && z.vorsicht > 0) r.push(h("span", { class: "badge badge-caution" }, icon("vorsicht", 16), t("plaene.nVorsicht", { n: z.vorsicht })));
  if (z.fehlt > 0) r.push(h("span", { class: "badge badge-caution" }, icon("info", 16), t("plaene.nGeraetFehlt", { n: z.fehlt })));
  if (r.length === 0) r.push(h("span", { class: "badge badge-ok" }, icon("haken", 16), t(beschwerdenAktiv ? "plaene.allesPasst" : "plaene.allesDa")));
  return r;
}
export function gruppenMarke(e: Pick<PlanEintrag, "block">): HTMLElement | null {
  const b = e["block"] as { typ: string; gruppe: string } | undefined;
  return b ? h("span", { class: `gruppe-marke gruppe-${b.typ}` }, icon("tausch", 14), gruppenName(b.typ, b.gruppe)) : null;
}
export { statusWort };
