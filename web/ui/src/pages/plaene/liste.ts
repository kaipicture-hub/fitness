// Tab „Pläne“: aktiver Plan, weitere Pläne, Neu (Vorlage / leerer Plan), Freies Training.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { beschwerdenSicht } from "../../lib/app.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { button } from "../../components/button.ts";
import { toast } from "../../components/toast.ts";
import { startMitPruefung } from "../heute/heute.ts";
import { aktiviere, bewerte, einheiten, eintraege, istAktiv, minutenSchaetzung, neuerPlan, plaene } from "./logik.ts";
import { badgesVon, zaehle } from "./anzeige.ts";
import { frageName } from "./eingabe.ts";
import { plaeneSeite } from "./seite.ts";
import type { Plan } from "@fitness/core";

export function seitePlaene(): HTMLElement {
  return plaeneSeite("plaene", zeichne);
}

function planKarte(inh: Inhalt, p: Plan): HTMLElement {
  const sicht = beschwerdenSicht(inh);
  const ein = einheiten(p["id"]);
  const alle = ein.flatMap((e) => eintraege(e["id"]));
  const minuten = ein.length ? Math.round(ein.reduce((a, e) => a + minutenSchaetzung(eintraege(e["id"])), 0) / ein.length) : 0;
  const aktiv = istAktiv(p);
  const karte = h("section", { class: `karte plan-karte${aktiv ? " plan-aktiv" : ""}`, "data-plan": p["id"], "aria-label": p["name"] });
  const kopf = h("div", { class: "plan-karte-kopf" },
    aktiv ? h("span", { class: "badge badge-ok", "data-marke": "aktiv" }, icon("haken", 16), t("plaene.aktiv")) : null,
    h("h2", { class: "plan-name" }, h("a", { href: `#/plaene/${encodeURIComponent(p["id"])}`, "data-aktion": "plan-oeffnen" }, p["name"])),
    h("p", { class: "caption" }, ein.length ? t("plaene.planInfo", { n: ein.length, e: alle.length, min: minuten }) : t("plaene.planLeer")));
  karte.append(kopf);
  if (alle.length) karte.append(h("div", { class: "reihe" }, ...badgesVon(zaehle(bewerte(inh, sicht, alle, false)), sicht.aktiv)));
  const aktionen = h("div", { class: "reihe" });
  if (!aktiv) {
    const b = button({ label: t("plaene.alsAktiv"), art: "sekundaer", onClick: () => { aktiviere(p["id"]); toast({ text: t("plaene.aktivToast", { name: p["name"] }) }); } });
    b.setAttribute("data-aktion", "aktivieren");
    aktionen.append(b);
  }
  aktionen.append(button({ label: t("plaene.oeffnen"), art: aktiv ? "primaer" : "ghost", onClick: () => navigiere(`/plaene/${encodeURIComponent(p["id"])}`) }));
  karte.append(aktionen);
  return karte;
}

function zeichne(wurzel: HTMLElement, inh: Inhalt): void {
  const alle = plaene();
  const teile: Node[] = [];
  const aktiv = alle.filter(istAktiv);
  const rest = alle.filter((p) => !istAktiv(p));
  if (alle.length === 0) teile.push(h("section", { class: "karte leer", "data-karte": "keine-plaene" }, h("div", { class: "leer-icon" }, icon("plaene", 24)), h("p", {}, t("plaene.keine"))));
  for (const p of aktiv) teile.push(planKarte(inh, p));
  if (rest.length) teile.push(h("section", { class: "abschnitt" }, h("h2", { class: "h-abschnitt" }, t("plaene.weitere")), ...rest.map((p) => planKarte(inh, p))));
  const vorl = h("a", { class: "karte plan-neu", href: "#/plaene/vorlagen", "data-aktion": "vorlagen" }, icon("plaene", 24), h("span", { class: "plan-neu-text" }, h("strong", {}, t("plaene.vorlageWaehlen")), h("span", { class: "caption" }, t("plaene.vorlageInfo"))), icon("vor", 20));
  const leer = h("button", { type: "button", class: "karte plan-neu", "data-aktion": "plan-neu" }, icon("plus", 24), h("span", { class: "plan-neu-text" }, h("strong", {}, t("plaene.leerAnlegen")), h("span", { class: "caption" }, t("plaene.leerInfo"))), icon("vor", 20));
  leer.addEventListener("click", () => frageName({
    titel: t("plaene.neuTitel"), label: t("plaene.nameLabel"), wert: "", speichern: t("plaene.anlegen"),
    onOk: (name) => { const id = neuerPlan(name); if (aktiverId() === null) aktiviere(id); navigiere(`/plaene/${encodeURIComponent(id)}`); },
  }));
  teile.push(h("section", { class: "abschnitt" }, h("h2", { class: "h-abschnitt" }, t("plaene.neu")), vorl, leer));
  const frei = button({ label: t("heute.frei"), art: "sekundaer", icon: "plus", voll: true, onClick: () => startMitPruefung(inh, null, "/uebungen") });
  frei.setAttribute("data-aktion", "freies-training");
  teile.push(frei);
  wurzel.replaceChildren(...teile as HTMLElement[]);
}
const aktiverId = (): string | null => plaene().find(istAktiv)?.["id"] ?? null;
