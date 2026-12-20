// Kleine Fasten-Karte auf „Heute“ (Entscheidung 1A, IA F2): Tagestyp nach A6.1 (nur bei freigegebenem Gate „Fasttag“), Mengenangabe, Link.
import { gateFreigabe } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { button } from "../../components/button.ts";
import { aktuellerFastenPlan, alsPlan, FASTTAG_KCAL, heutigerTyp } from "../einstellungen/fastenlogik.ts";
import { heuteDatum } from "../training/logik.ts";

/** Ohne Fastenplan: keine Karte. */
export function fastenHeuteKarte(): HTMLElement | null {
  const planZ = aktuellerFastenPlan();
  if (!planZ) return null;
  const heute = heuteDatum();
  const frei = gateFreigabe(alsPlan(planZ)?.gate, heute);
  const typ = heutigerTyp(heute);
  const karte = h("section", { class: "karte heute-fasten", "data-karte": "fasten", "data-gate": frei, "data-typ": typ ?? "" });
  karte.append(h("h2", { class: "h-abschnitt" }, t("heute.fastenTitel")));
  if (frei === "frei" || frei === "aerztlich_bestaetigt") {
    karte.append(h("p", { class: "heute-fasten-typ", "data-info": "fasten-heute" }, `${t("einst.fasten.heute")}: `, h("b", {}, typ === "fasttag" ? t("einst.fasten.fasttag") : t("einst.fasten.esstag"))));
    if (typ === "fasttag") karte.append(h("p", { class: "caption", "data-info": "fasttag-menge" }, t("einst.fasten.fasttagMenge", { kcal: FASTTAG_KCAL.standard, min: FASTTAG_KCAL.minimum })), h("p", { class: "caption" }, t("einst.fasten.hinweisFasttag")));
  } else {
    karte.append(h("p", { class: "caption", "data-info": "fasten-pause" }, t(frei === "pausiert" ? "heute.fastenPausiert" : frei === "gesperrt" ? "heute.fastenGesperrt" : "heute.fastenPruefen")));
  }
  karte.append(button({ label: t("heute.fastenOeffnen"), art: "sekundaer", onClick: () => navigiere("/einstellungen") }));
  return karte;
}
