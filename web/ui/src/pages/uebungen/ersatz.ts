// Ersatzübungen mit Begründung (Core `ersatzuebungen`, inkl. bevorzugte Übung A5.1) und „Als Ersatz merken“.
import { suche } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { aktuellerOrt, habeVon, setzeUebungsEinst, uebungsEinst, type Sicht } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { toast } from "../../components/toast.ts";
import { filter, istHotel } from "./filter.ts";
import { statusBadge, untertitel } from "./anzeige.ts";

export function ersatzAbschnitt(inh: Inhalt, sicht: Sicht, x: UiUebung, neuZeichnen: () => void): HTMLElement {
  const sek = h("section", { class: "karte abschnitt ersatz", id: "ersatz", "data-abschnitt": "ersatz" }, h("h2", { class: "h-abschnitt" }, t("ersatz.titel")));
  const einst = uebungsEinst(x.id);
  const ort = aktuellerOrt(filter.ort);
  const status = sicht.aktiv ? sicht.statusKarte : undefined;
  const r = suche.ersatzuebungen(inh.katalog, inh.equipment, x.id, {
    have: habeVon(inh, ort), status, ort: filter.ort ?? undefined, hotel: istHotel(filter), n: 5, bevorzugt: einst.ersatz_bevorzugt ?? undefined,
  });
  sek.append(h("p", { class: "caption" }, r.treffer.length > 0 ? t("ersatz.anzahl", { n: r.treffer.length, m: r.anzahl }) : ""));
  if (einst.ersatz_bevorzugt && r.bevorzugt && !r.bevorzugt.verwendet && r.bevorzugt.grund) {
    const name = inh.byId.get(einst.ersatz_bevorzugt)?.name ?? einst.ersatz_bevorzugt;
    const weg = h("button", { type: "button", class: "text-knopf" }, t("ersatz.bevorzugtEntfernen"));
    weg.addEventListener("click", () => { setzeUebungsEinst(x.id, { ersatz_bevorzugt: null }); neuZeichnen(); });
    sek.append(h("p", { class: "ersatz-grund", role: "note", "data-grund": r.bevorzugt.grund }, icon("info", 16), t("ersatz.bevorzugtNicht", { name }), " ", t(`ersatz.grund.${r.bevorzugt.grund}` as TextKey), " ", weg));
  }
  if (r.treffer.length === 0) {
    sek.append(h("p", { class: "leer-text" }, t("ersatz.keine")));
    return sek;
  }
  const liste = h("ul", { class: "ersatz-liste" });
  for (const tr of r.treffer) {
    const y = inh.byId.get(tr.id);
    if (!y) continue;
    const bevorzugt = tr.gruende.includes("bevorzugt");
    const gemerkt = einst.ersatz_bevorzugt === y.id;
    const gruende = suche.begruendungText(tr.gruende, inh.basis.muskeln[y.id]?.primary ?? y.muscles_hint.primary, inh.basis.muskelNamen);
    const merken = h("button", { type: "button", class: "btn btn-sekundaer ersatz-merken", "aria-pressed": gemerkt ? "true" : "false", "data-aktion": "ersatz-waehlen" }, gemerkt ? icon("haken", 18) : null, gemerkt ? t("ersatz.gemerkt") : t("ersatz.waehlen"));
    merken.addEventListener("click", () => {
      setzeUebungsEinst(x.id, { ersatz_bevorzugt: gemerkt ? null : y.id });
      if (!gemerkt) toast({ text: t("ersatz.toast", { ersatz: y.kurzname || y.name, original: x.kurzname || x.name }) });
      neuZeichnen();
    });
    const s = sicht.statusSchlecht(y.id);
    const badge = statusBadge(s, sicht);
    liste.append(
      h("li", { class: "ersatz-eintrag" + (bevorzugt ? " ersatz-bevorzugt" : ""), "data-uebung": y.id },
        h("div", { class: "ersatz-kopf" }, h("a", { class: "ersatz-name", href: `#/uebungen/${encodeURIComponent(y.id)}` }, y.kurzname || y.name), badge),
        h("p", { class: "caption" }, untertitel(inh, y)),
        h("p", { class: "ersatz-warum" }, h("span", { class: "nur-sr" }, t("ersatz.warum")), gruende),
        merken),
    );
  }
  sek.append(liste);
  return sek;
}
