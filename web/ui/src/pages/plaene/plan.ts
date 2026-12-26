// Plan-Seite (/plaene/:id): Kopf, Beschwerden-Zusammenfassung, Einheiten (anlegen, umbenennen, sortieren, starten).
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { appStore, beschwerdenSicht, type Sicht } from "../../lib/app.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { banner } from "../../components/banner.ts";
import { button } from "../../components/button.ts";
import { toast } from "../../components/toast.ts";
import { statusBadge } from "../uebungen/anzeige.ts";
import { startMitPruefung } from "../heute/heute.ts";
import {
  aktiviere, benennePlan, bewerte, deaktiviere, einheiten, eintraege, ersetzeEintrag, istAktiv, loeschePlan, minutenSchaetzung, neueEinheit, plan, verschiebeEinheit, loescheEinheit, benenneEinheit,
  type EintragInfo,
} from "./logik.ts";
import { badgesVon, zaehle, zurueck } from "./anzeige.ts";
import { bestaetige, frageName } from "./eingabe.ts";
import { plaeneSeite } from "./seite.ts";
import type { Plan, PlanEinheit } from "@fitness/core";

export function seitePlan(params: Record<string, string>): HTMLElement {
  const pid = params["id"] ?? "";
  return plaeneSeite("plan", (wurzel, inh) => {
    const p = plan(pid);
    if (!p) { wurzel.replaceChildren(zurueck("/plaene", t("plaene.zurPlaenen")), h("p", { role: "alert" }, t("plaene.planNichtGefunden"))); return; }
    wurzel.replaceChildren(...baue(inh, p));
  });
}

function baue(inh: Inhalt, p: Plan): HTMLElement[] {
  const sicht = beschwerdenSicht(inh);
  const ein = einheiten(p["id"]);
  const alle = ein.flatMap((e) => eintraege(e["id"]).map((en) => ({ e, en })));
  const infos = bewerte(inh, sicht, alle.map((a) => a.en));
  const aktiv = istAktiv(p);

  const menue = h("div", { class: "reihe plan-menue" },
    aktiv ? button({ label: t("plaene.nichtMehrAktiv"), art: "sekundaer", onClick: () => deaktiviere(p["id"]) }) : (() => { const b = button({ label: t("plaene.alsAktiv"), art: "primaer", onClick: () => { aktiviere(p["id"]); toast({ text: t("plaene.aktivToast", { name: p["name"] }) }); } }); b.setAttribute("data-aktion", "aktivieren"); return b; })(),
    button({ label: t("plaene.umbenennen"), art: "ghost", onClick: () => frageName({ titel: t("plaene.umbenennen"), label: t("plaene.nameLabel"), wert: p["name"], speichern: t("aktion.speichern"), onOk: (n) => benennePlan(p["id"], n) }) }),
    button({ label: t("plaene.loeschen"), art: "ghost", onClick: () => bestaetige({ titel: t("plaene.loeschenTitel", { name: p["name"] }), text: t("plaene.loeschenText"), label: t("plaene.loeschen"), onOk: () => { loeschePlan(p["id"]); navigiere("/plaene"); toast({ text: t("plaene.geloescht") }); } }) }));
  const kopf = h("section", { class: "karte plan-kopf" },
    aktiv ? h("span", { class: "badge badge-ok", "data-marke": "aktiv" }, icon("haken", 16), t("plaene.aktiv")) : null,
    h("h2", { class: "plan-name", "data-feld": "plan-name" }, p["name"]),
    h("p", { class: "caption" }, ein.length ? t("plaene.planInfo", { n: ein.length, e: alle.length, min: Math.round(ein.reduce((a, e) => a + minutenSchaetzung(eintraege(e["id"])), 0) / ein.length) }) : t("plaene.planLeer")),
    menue);

  const teile: HTMLElement[] = [zurueck("/plaene", t("plaene.zurPlaenen")), kopf, zusammenfassung(inh, sicht, ein, infos, alle.map((a) => a.e))];

  const liste = h("ol", { class: "einheiten-liste", "aria-label": t("plaene.einheiten") });
  ein.forEach((e, i) => {
    const eInfos = infos.filter((_, k) => alle[k]!.e["id"] === e["id"]);
    const n = eInfos.length;
    const hoch = h("button", { type: "button", class: "icon-knopf", "aria-label": t("plaene.einheitHoch", { name: e["name"] }), "data-aktion": "einheit-hoch" }, icon("hoch", 22));
    const runter = h("button", { type: "button", class: "icon-knopf", "aria-label": t("plaene.einheitRunter", { name: e["name"] }), "data-aktion": "einheit-runter" }, icon("runter", 22));
    if (i === 0) hoch.setAttribute("aria-disabled", "true");
    if (i === ein.length - 1) runter.setAttribute("aria-disabled", "true");
    hoch.addEventListener("click", () => { if (i > 0) verschiebeEinheit(p["id"], e["id"], -1); });
    runter.addEventListener("click", () => { if (i < ein.length - 1) verschiebeEinheit(p["id"], e["id"], 1); });
    const start = button({ label: t("plaene.starten"), art: "akzent", icon: "play", onClick: () => startMitPruefung(inh, { plan: p, einheit: e, eintraege: eintraege(e["id"]) }) });
    start.setAttribute("data-aktion", "einheit-starten");
    if (n === 0) { start.setAttribute("aria-disabled", "true"); start.setAttribute("tabindex", "0"); }
    liste.append(h("li", { class: "karte einheit-karte", "data-einheit": e["id"] },
      h("div", { class: "einheit-kopf" },
        h("h3", { class: "einheit-name" }, h("a", { href: `#/plaene/${encodeURIComponent(p["id"])}/${encodeURIComponent(e["id"])}`, "data-aktion": "einheit-oeffnen" }, e["name"])),
        h("div", { class: "reihe einheit-sort" }, hoch, runter)),
      h("p", { class: "caption" }, n ? t("plaene.einheitInfo", { n, min: minutenSchaetzung(eintraege(e["id"])) }) : t("plaene.einheitLeer")),
      n ? h("div", { class: "reihe" }, ...badgesVon(zaehle(eInfos), sicht.aktiv)) : null,
      h("div", { class: "reihe" }, n ? start : null, button({ label: t("plaene.bearbeiten"), art: "sekundaer", onClick: () => navigiere(`/plaene/${encodeURIComponent(p["id"])}/${encodeURIComponent(e["id"])}`) }),
        button({ label: t("plaene.umbenennen"), art: "ghost", ariaLabel: t("plaene.einheitUmbenennen", { name: e["name"] }), onClick: () => frageName({ titel: t("plaene.einheitUmbenennen", { name: e["name"] }), label: t("plaene.einheitNameLabel"), wert: e["name"], speichern: t("aktion.speichern"), onOk: (nn) => benenneEinheit(e["id"], nn) }) }),
        button({ label: t("plaene.loeschen"), art: "ghost", ariaLabel: t("plaene.einheitLoeschen", { name: e["name"] }), onClick: () => bestaetige({ titel: t("plaene.einheitLoeschen", { name: e["name"] }), text: t("plaene.einheitLoeschenText"), label: t("plaene.loeschen"), onOk: () => loescheEinheit(e["id"]) }) }))));
  });
  const neu = button({ label: t("plaene.einheitNeu"), art: "sekundaer", icon: "plus", voll: true, onClick: () => frageName({
    titel: t("plaene.einheitNeu"), label: t("plaene.einheitNameLabel"), wert: t("plaene.einheitStandard", { n: ein.length + 1 }), speichern: t("plaene.anlegen"),
    onOk: (name) => { const id = neueEinheit(p["id"], name); navigiere(`/plaene/${encodeURIComponent(p["id"])}/${encodeURIComponent(id)}`); },
  }) });
  neu.setAttribute("data-aktion", "einheit-neu");
  teile.push(h("section", { class: "abschnitt" }, h("h2", { class: "h-abschnitt" }, t("plaene.einheiten")), ein.length ? liste : h("p", { class: "leer-text" }, t("plaene.keineEinheiten")), neu));
  return teile;
}

/** Beschwerden-Zusammenfassung (F2): Übungen mit Vorsicht / nicht empfohlen je Einheit, mit erstem Ersatzvorschlag und „Tauschen“. */
function zusammenfassung(inh: Inhalt, sicht: Sicht, ein: PlanEinheit[], infos: EintragInfo[], eVon: PlanEinheit[]): HTMLElement {
  const sek = h("section", { class: "karte abschnitt", "data-abschnitt": "beschwerden" }, h("h2", { class: "h-abschnitt" }, t("plaene.beschwerdenTitel")));
  if (inh.db === null) { sek.append(banner({ art: "caution", text: t("liste.engineFehlt") })); return sek; }
  if (!sicht.aktiv) { sek.append(h("p", { class: "leer-text" }, t("plaene.keineBeschwerden"))); return sek; }
  if (sicht.unbekannte.length > 0) sek.append(banner({ art: "caution", text: t("liste.unbekannteBeschwerde"), aktionen: [{ label: t("liste.beschwerdenPruefen"), onClick: () => navigiere("/profil/beschwerden") }] }));
  const betroffen = infos.map((i, k) => ({ i, e: eVon[k]! })).filter(({ i }) => i.status !== "ok");
  if (betroffen.length === 0) { sek.append(h("p", { class: "plan-ok", role: "status" }, icon("haken", 18), t("plaene.beschwerdenOk"))); return sek; }
  const z = zaehle(infos);
  sek.append(h("p", { role: "status", class: "plan-zahlen" }, t("plaene.beschwerdenZahl", { v: z.vorsicht, n: z.nicht })), h("p", { class: "caption" }, t("plaene.beschwerdenHinweis")));
  for (const e of ein) {
    const zeilen = betroffen.filter((b) => b.e["id"] === e["id"]);
    if (!zeilen.length) continue;
    const ul = h("ul", { class: "bz-liste" });
    for (const { i } of zeilen) {
      const x = i.x;
      const li = h("li", { class: "bz-eintrag", "data-uebung": i.eintrag["uebung_id"], "data-status": i.status },
        h("div", { class: "bz-kopf" }, h("a", { class: "bz-name", href: `#/uebungen/${encodeURIComponent(i.eintrag["uebung_id"])}` }, x?.kurzname || x?.name || i.eintrag["uebung_id"]), statusBadge(i.status, sicht)),
        i.grund ? h("p", { class: "caption" }, t("liste.grund", { grund: i.grund })) : null);
      if (i.ersatz) {
        const tausch = button({ label: t("plaene.tauschen"), art: "sekundaer", ariaLabel: t("plaene.tauschenMit", { name: i.ersatz.name }), onClick: () => tausche(inh, i, i.ersatz!.id) });
        tausch.setAttribute("data-aktion", "zusammenfassung-tauschen");
        li.append(h("p", { class: "bz-ersatz" }, h("span", { class: "caption" }, t("plaene.ersatzVorschlag")), " ", h("strong", {}, i.ersatz.name), " ", statusBadge(i.ersatz.status, sicht)), tausch);
      } else li.append(h("p", { class: "caption" }, t("ersatz.keine")));
      ul.append(li);
    }
    sek.append(h("h3", { class: "bz-einheit" }, e["name"]), ul);
  }
  return sek;
}

export function tausche(inh: Inhalt, i: EintragInfo, neueId: string): void {
  const alt = { uebung_id: i.eintrag["uebung_id"], saetze: i.eintrag["saetze"] };
  if (!ersetzeEintrag(inh, i.eintrag["id"], neueId)) { toast({ text: t("plaene.tauschFehler") }); return; }
  const neuName = inh.byId.get(neueId);
  toast({ text: t("plaene.getauscht", { alt: i.x?.kurzname || i.x?.name || "", neu: neuName?.kurzname || neuName?.name || "" }),
    aktion: { label: t("plaene.rueckgaengig"), onClick: () => appStore().aendere("plan_eintraege", i.eintrag["id"], alt as never) } });
}
