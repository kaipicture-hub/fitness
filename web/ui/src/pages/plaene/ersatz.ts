// Ersatz-Sheet für einen Planeintrag: Core `ersatzuebungen` (inkl. bevorzugter Ersatz, A5.1) mit Begründung; „Tauschen“ ersetzt den Eintrag.
import { suche } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { aktuellerOrt, habeVon, uebungsEinst, type Sicht } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { button } from "../../components/button.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { statusBadge, untertitel } from "../uebungen/anzeige.ts";

export function oeffneErsatz(inh: Inhalt, sicht: Sicht, x: UiUebung, beiWahl: (y: UiUebung) => void): void {
  const ort = aktuellerOrt(null);
  // Eigene/gelöschte Übungen haben keine Ersatzregeln (Core wirft bei entfernten)
  const r: ReturnType<typeof suche.ersatzuebungen> = x.eigen || x.entfernt ? { anzahl: 0, treffer: [] } : suche.ersatzuebungen(inh.katalog, inh.equipment, x.id, { have: habeVon(inh, ort), status: sicht.aktiv ? sicht.statusKarte : undefined, ort: ort?.art === "gym" ? "gym" : ort?.art === "zuhause" ? "zuhause" : undefined, n: 5, bevorzugt: uebungsEinst(x.id).ersatz_bevorzugt ?? undefined });
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const liste = h("ul", { class: "ersatz-liste" });
  for (const tr of r.treffer) {
    const y = inh.byId.get(tr.id);
    if (!y) continue;
    const warum = suche.begruendungText(tr.gruende, inh.basis.muskeln[y.id]?.primary ?? y.muscles_hint.primary, inh.basis.muskelNamen);
    const tausch = button({ label: t("plaene.tauschen"), art: "sekundaer", onClick: () => { sh?.schliessen(); beiWahl(y); } });
    tausch.setAttribute("data-aktion", "ersatz-uebernehmen");
    tausch.setAttribute("aria-label", t("plaene.tauschenMit", { name: y.kurzname || y.name }));
    liste.append(h("li", { class: "ersatz-eintrag" + (tr.gruende.includes("bevorzugt") ? " ersatz-bevorzugt" : ""), "data-uebung": y.id },
      h("div", { class: "ersatz-kopf" }, h("span", { class: "ersatz-name" }, y.kurzname || y.name), statusBadge(sicht.statusSchlecht(y.id), sicht)),
      h("p", { class: "caption" }, untertitel(inh, y)), h("p", { class: "ersatz-warum" }, warum), tausch));
  }
  sh = oeffneSheet({
    titel: t("plaene.ersatzTitel", { name: x.kurzname || x.name }),
    inhalt: [r.treffer.length ? h("p", { class: "caption" }, t("ersatz.anzahl", { n: r.treffer.length, m: r.anzahl })) : h("p", { class: "leer-text" }, t("ersatz.keine")), liste],
  });
}
