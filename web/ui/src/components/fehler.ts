// Fehlerzustand „Inhalt fehlt“ (UX-Abnahme Nr. 21): Klartext statt Technikmeldung, Knopf zum Wiederholen, Technik nur im Aufklapper.
import { h } from "../lib/dom.ts";
import { t } from "../lib/texte.ts";
import { button } from "./button.ts";

export function fehlerBlock(err: unknown): HTMLElement {
  const neu = button({ label: t("liste.erneut"), art: "primaer", onClick: () => window.location.reload() });
  neu.setAttribute("data-aktion", "erneut-versuchen");
  return h("div", { class: "fehler-block", role: "alert", "data-fehler": "inhalt" },
    h("p", {}, t("liste.fehler")), neu,
    h("details", { class: "fehler-technik" }, h("summary", {}, t("liste.fehlerTechnik")), h("p", { class: "caption" }, String(err))));
}
