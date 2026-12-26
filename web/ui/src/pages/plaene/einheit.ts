// Einheit bearbeiten (/plaene/:id/:eid): Übungen hinzufügen/tauschen/sortieren/entfernen, Satz- und Wdh-Ziele, Supersatz/Zirkel, Training starten.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { beschwerdenSicht, type Sicht } from "../../lib/app.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { button } from "../../components/button.ts";
import { stepper } from "../../components/stepper.ts";
import { toast } from "../../components/toast.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { statusBadge, untertitel } from "../uebungen/anzeige.ts";
import { startMitPruefung } from "../heute/heute.ts";
import {
  bewerte, benenneEinheit, einheiten, eintraege, entferneEintrag, fuegeEintragHinzu, loeseAusGruppe, minutenSchaetzung, plan, setzeZiele, verbindeMitVorherigem, verschiebeEintrag, zielArt, zielText, zieleVon,
  type EintragInfo, type GruppenTyp, type Ziele,
} from "./logik.ts";
import { gruppenMarke, zurueck } from "./anzeige.ts";
import { frageName } from "./eingabe.ts";
import { oeffnePicker } from "./picker.ts";
import { oeffneErsatz } from "./ersatz.ts";
import { tausche } from "./plan.ts";
import { plaeneSeite } from "./seite.ts";
import type { Plan, PlanEinheit, PlanEintrag } from "@fitness/core";

export function seiteEinheit(params: Record<string, string>): HTMLElement {
  const pid = params["id"] ?? "", eid = params["eid"] ?? "";
  return plaeneSeite("einheit", (wurzel, inh) => {
    const p = plan(pid);
    const e = einheiten(pid).find((q) => q["id"] === eid);
    if (!p || !e) { wurzel.replaceChildren(zurueck("/plaene", t("plaene.zurPlaenen")), h("p", { role: "alert" }, t("plaene.einheitNichtGefunden"))); return; }
    wurzel.replaceChildren(...baue(inh, p, e));
  });
}

function baue(inh: Inhalt, p: Plan, e: PlanEinheit): HTMLElement[] {
  const sicht = beschwerdenSicht(inh);
  const liste = eintraege(e["id"]);
  const infos = bewerte(inh, sicht, liste);
  const kopf = h("section", { class: "karte plan-kopf" },
    h("h2", { class: "plan-name", "data-feld": "einheit-name" }, e["name"]),
    h("p", { class: "caption" }, liste.length ? t("plaene.einheitInfo", { n: liste.length, min: minutenSchaetzung(liste) }) : t("plaene.einheitLeer")),
    h("div", { class: "reihe" },
      (() => { const b = button({ label: t("plaene.trainingStarten"), art: "akzent", icon: "play", deaktiviert: liste.length === 0, hinweis: t("plaene.startLeer"), onClick: () => startMitPruefung(inh, { plan: p, einheit: e, eintraege: liste }) }); (b.matches("button") ? b : b.querySelector("button")!).setAttribute("data-aktion", "einheit-starten"); return b; })(),
      button({ label: t("plaene.umbenennen"), art: "ghost", onClick: () => frageName({ titel: t("plaene.einheitUmbenennen", { name: e["name"] }), label: t("plaene.einheitNameLabel"), wert: e["name"], speichern: t("aktion.speichern"), onOk: (n) => benenneEinheit(e["id"], n) }) })));
  const ul = h("ol", { class: "eintraege-liste", "aria-label": t("plaene.uebungen") });
  infos.forEach((i, k) => ul.append(zeile(inh, sicht, p, e, liste, i, k)));
  const hinzu = button({ label: t("plaene.uebungHinzu"), art: "sekundaer", icon: "plus", voll: true, onClick: () => oeffnePicker(inh, { titel: t("plaene.uebungHinzu"), beiWahl: (x) => {
    if (liste.some((q) => q["uebung_id"] === x.id)) { toast({ text: t("plaene.schonDrin", { name: x.kurzname || x.name }) }); return; }
    if (fuegeEintragHinzu(inh, e["id"], x.id)) toast({ text: t("plaene.hinzugefuegt", { name: x.kurzname || x.name }) });
  } }) });
  hinzu.setAttribute("data-aktion", "uebung-hinzu");
  return [zurueck(`/plaene/${encodeURIComponent(p["id"])}`, p["name"]), kopf, liste.length ? ul : h("p", { class: "leer-text" }, t("plaene.einheitLeerText")), hinzu];
}

function zeile(inh: Inhalt, sicht: Sicht, p: Plan, e: PlanEinheit, liste: PlanEintrag[], i: EintragInfo, k: number): HTMLElement {
  const en = i.eintrag;
  const x = i.x;
  const b = en["block"] as { typ: string; gruppe: string } | undefined;
  const vorher = liste[k - 1]?.["block"] as { gruppe: string } | undefined;
  const nachher = liste[k + 1]?.["block"] as { gruppe: string } | undefined;
  const klasse = ["eintrag", "karte"];
  if (b) { klasse.push("in-gruppe"); if (vorher?.gruppe !== b.gruppe) klasse.push("gruppe-anfang"); if (nachher?.gruppe !== b.gruppe) klasse.push("gruppe-ende"); }
  const name = x?.kurzname || x?.name || en["uebung_id"];
  const li = h("li", { class: klasse.join(" "), "data-eintrag": en["id"], "data-uebung": en["uebung_id"], "data-gruppe": b?.gruppe ?? null });
  const hoch = h("button", { type: "button", class: "icon-knopf", "aria-label": t("plaene.hoch", { name }), "data-aktion": "hoch" }, icon("hoch", 22));
  const runter = h("button", { type: "button", class: "icon-knopf", "aria-label": t("plaene.runter", { name }), "data-aktion": "runter" }, icon("runter", 22));
  if (k === 0) hoch.setAttribute("aria-disabled", "true");
  if (k === liste.length - 1) runter.setAttribute("aria-disabled", "true");
  hoch.addEventListener("click", () => { if (k > 0) verschiebeEintrag(e["id"], en["id"], -1); });
  runter.addEventListener("click", () => { if (k < liste.length - 1) verschiebeEintrag(e["id"], en["id"], 1); });
  const entf = h("button", { type: "button", class: "icon-knopf", "aria-label": t("plaene.entfernen", { name }), "data-aktion": "entfernen" }, icon("papierkorb", 22));
  entf.addEventListener("click", () => { entferneEintrag(en["id"]); toast({ text: t("plaene.entfernt", { name }) }); });

  const z = zieleVon(en);
  const zielKnopf = h("button", { type: "button", class: "ziel-knopf", "data-aktion": "ziele", "aria-label": t("plaene.zieleAendern", { name, ziel: zielText(z) }) }, zielText(z), icon("vor", 16));
  zielKnopf.addEventListener("click", () => oeffneZiele(inh, en, name));

  li.append(
    h("div", { class: "eintrag-kopf" },
      h("div", { class: "eintrag-titel" }, gruppenMarke(en), h("a", { class: "eintrag-name", href: `#/uebungen/${encodeURIComponent(en["uebung_id"])}` }, name), x ? h("span", { class: "caption" }, untertitel(inh, x)) : null),
      h("div", { class: "eintrag-sort" }, hoch, runter)),
    h("div", { class: "reihe eintrag-status" }, zielKnopf, statusBadge(i.status, sicht), i.fehltGeraet ? h("span", { class: "badge badge-caution", "data-status": "geraet" }, icon("info", 16), t("plaene.geraetFehlt")) : null));
  if (i.grund && (i.status === "vorsicht" || i.status === "ausblenden")) li.append(h("p", { class: "caption" }, t("liste.grund", { grund: i.grund })));
  const aktionen = h("div", { class: "reihe eintrag-aktionen" });
  const tausch = button({ label: t("plaene.tauschen"), art: "sekundaer", icon: "tausch", ariaLabel: t("plaene.tauschenAriaVon", { name }), onClick: () => x && oeffneErsatz(inh, sicht, x, (y) => tausche(inh, i, y.id)) });
  tausch.setAttribute("data-aktion", "tauschen");
  const gruppe = button({ label: b ? t("plaene.gruppeLoesen") : t("plaene.gruppe"), art: "sekundaer", ariaLabel: b ? t("plaene.gruppeLoesenAria", { name }) : t("plaene.gruppeAria", { name }), onClick: () => oeffneGruppe(e, en, k, name) });
  gruppe.setAttribute("data-aktion", "gruppe");
  aktionen.append(tausch, gruppe, entf);
  if (i.ersatz && i.status !== "ok") {
    const schnell = button({ label: t("plaene.ersatzUebernehmen", { name: i.ersatz.name }), art: "primaer", onClick: () => tausche(inh, i, i.ersatz!.id) });
    schnell.setAttribute("data-aktion", "ersatz-uebernehmen");
    li.append(h("p", { class: "bz-ersatz" }, h("span", { class: "caption" }, t("plaene.ersatzVorschlag")), " ", h("strong", {}, i.ersatz.name)), schnell);
  }
  li.append(aktionen);
  return li;
}

function oeffneGruppe(e: PlanEinheit, en: PlanEintrag, k: number, name: string): void {
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const inhalt: HTMLElement[] = [];
  const b = en["block"] as { typ: string } | undefined;
  if (b) {
    inhalt.push(h("p", {}, t("plaene.gruppeLoesenText", { name })), button({ label: t("plaene.gruppeLoesen"), art: "primaer", voll: true, onClick: () => { sh?.schliessen(); loeseAusGruppe(e["id"], en["id"]); } }));
  } else if (k === 0) {
    inhalt.push(h("p", {}, t("plaene.gruppeErste")));
  } else {
    inhalt.push(h("p", {}, t("plaene.gruppeText")));
    const wahl = (typ: GruppenTyp, label: TextKey, info: TextKey, aktion: string): void => {
      const btn = button({ label: t(label), art: "primaer", voll: true, onClick: () => { sh?.schliessen(); verbindeMitVorherigem(e["id"], en["id"], typ); } });
      btn.setAttribute("data-aktion", aktion);
      inhalt.push(btn, h("p", { class: "caption" }, t(info)));
    };
    wahl("superset", "plaene.alsSupersatz", "plaene.supersatzInfo", "gruppe-supersatz");
    wahl("zirkel", "plaene.alsZirkel", "plaene.zirkelInfo", "gruppe-zirkel");
  }
  sh = oeffneSheet({ titel: t("plaene.gruppeTitel", { name }), inhalt });
}

function oeffneZiele(inh: Inhalt, en: PlanEintrag, name: string): void {
  const x = inh.byId.get(en["uebung_id"]);
  if (!x) return;
  const art = zielArt(x.tracking);
  const z: Ziele = { ...zieleVon(en) };
  if (art === "wdh") { z.wdh_min ??= 8; z.wdh_max ??= 12; } else if (art === "zeit") z.zeit_s ??= 30; else z.distanz_m ??= 1000;
  const fehler = h("p", { class: "feld-fehler", role: "alert", hidden: true });
  const zirkel = (en["block"] as { typ: string } | undefined)?.typ === "zirkel";
  const felder: HTMLElement[] = [stepper({ label: zirkel ? t("plaene.runden") : t("plaene.saetze"), wert: z.saetze || 3, einheit: "", min: 1, max: 12, dezimalen: 0, onChange: (v) => { z.saetze = v; } })];
  if (art === "wdh") {
    felder.push(stepper({ label: t("plaene.wdhVon"), wert: z.wdh_min!, einheit: t("einheit.wdh"), min: 1, max: 100, dezimalen: 0, onChange: (v) => { z.wdh_min = v; if (z.wdh_max! < v) z.wdh_max = v; } }),
      stepper({ label: t("plaene.wdhBis"), wert: z.wdh_max!, einheit: t("einheit.wdh"), min: 1, max: 100, dezimalen: 0, onChange: (v) => { z.wdh_max = v; if (z.wdh_min! > v) z.wdh_min = v; } }));
  } else if (art === "zeit") felder.push(stepper({ label: t("plaene.dauer"), wert: z.zeit_s!, einheit: "s", min: 5, max: 3600, schritt: 5, dezimalen: 0, onChange: (v) => { z.zeit_s = v; } }));
  else felder.push(stepper({ label: t("plaene.distanz"), wert: z.distanz_m!, einheit: "m", min: 100, max: 100000, schritt: 100, dezimalen: 0, onChange: (v) => { z.distanz_m = v; } }));
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const speichern = button({ label: t("aktion.speichern"), art: "primaer", voll: true, onClick: () => {
    const r = setzeZiele(inh, en["id"], z);
    if (!r.ok) { fehler.hidden = false; fehler.textContent = t("plaene.zielFehler", { felder: r.fehler.join(", ") }); return; }
    sh?.schliessen();
  } });
  speichern.setAttribute("data-aktion", "ziele-speichern");
  sh = oeffneSheet({ titel: t("plaene.zieleTitel", { name }), inhalt: [...felder.map((f) => h("div", { class: "ziel-feld" }, f)), fehler, speichern] });
}
void navigiere;
