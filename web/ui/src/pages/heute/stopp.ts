// Stopp-Hinweise aktiver Beschwerden (UX-Abnahme Nr. 1, Blocker): bleiben nach dem Speichern dauerhaft sichtbar (Banner auf „Heute“)
// und werden vor jedem Trainingsstart bestätigt – ohne Sperre („Trotzdem starten“). Der Text stammt unverändert aus den Inhaltsdaten.
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { banner } from "../../components/banner.ts";
import { button } from "../../components/button.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { aufgeloest, entwurfAusZeile, hinweiseFuer, profilZeilen } from "../profil/logik.ts";

export interface StoppHinweis { beschwerde: string; text: string }

/** Alle Stopp-Hinweise, die für die aktiven Beschwerden gerade gelten (aus den Regeln der Inhaltsdaten, nicht aus dem Gedächtnis). */
export function aktiveStoppHinweise(inh: Inhalt): StoppHinweis[] {
  const db = inh.db;
  if (!db) return [];
  const aus: StoppHinweis[] = [];
  for (const z of profilZeilen()) {
    if (z.aktiv === false) continue;
    const c = db.cond.get(z.condition_id);
    if (!c) continue;
    for (const x of hinweiseFuer(c, aufgeloest(inh, c, entwurfAusZeile(z))).filter((y) => y.stufe === "stopp")) aus.push({ beschwerde: c.name_kurz ?? c.name, text: x.text });
  }
  return aus;
}

/** Dauerhafte Banner (Stufe Stopp) mit Link „Beschwerde ändern“, über der Karte „Heute dran“. */
export function stoppBanner(inh: Inhalt): HTMLElement[] {
  return aktiveStoppHinweise(inh).map((x) => {
    const b = banner({ art: "danger", titel: t("beschw.stopp.wort"), text: `${x.beschwerde}: ${x.text}`, aktionen: [{ label: t("heute.stoppAendern"), onClick: () => navigiere("/profil/beschwerden") }] });
    b.dataset["stufe"] = "stopp";
    b.setAttribute("data-karte", "stopp-hinweis");
    return b;
  });
}

/** Vor jedem Trainingsstart: gibt es Stopp-Hinweise, erst ein Bestätigungs-Sheet (kein Sperren), sonst direkt weiter. */
export function mitStoppPruefung(inh: Inhalt, weiter: () => void): void {
  const hin = aktiveStoppHinweise(inh);
  if (hin.length === 0) { weiter(); return; }
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const los = button({ label: t("heute.stoppTrotzdem"), art: "sekundaer", voll: true, onClick: () => { sh?.schliessen(); weiter(); } });
  los.setAttribute("data-aktion", "stopp-trotzdem");
  const ab = button({ label: t("aktion.abbrechen"), art: "primaer", voll: true, onClick: () => sh?.schliessen() });
  ab.setAttribute("data-aktion", "stopp-abbrechen");
  sh = oeffneSheet({
    titel: t("heute.stoppTitel"),
    inhalt: [...hin.map((x) => { const b = banner({ art: "danger", titel: t("beschw.stopp.wort"), text: `${x.beschwerde}: ${x.text}` }); b.dataset["stufe"] = "stopp"; return b; }), h("p", { class: "caption" }, t("heute.stoppHinweis")), ab, los],
    fokus: () => ab.querySelector("button") ?? ab,
  });
}
