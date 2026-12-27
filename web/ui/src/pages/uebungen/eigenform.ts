// Eigene Übung anlegen, bearbeiten, löschen (Sheet). Schreibt nur `eigene_uebungen`; der Katalog folgt über lib/eigene.ts.
import { TRACKING_TYPEN, UEBUNGS_TYPEN, type EigeneUebung } from "@fitness/core";
import { h, neueId } from "../../lib/dom.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { appStore } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { button } from "../../components/button.ts";
import { chip } from "../../components/chip.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { KATEGORIEN } from "./filter.ts";

type Art = "zuhause" | "gym" | "unterwegs";
const ARTEN: readonly Art[] = ["zuhause", "gym", "unterwegs"];

function auswahl(label: string, feld: string, werte: readonly string[], wert: string, name: (w: string) => string): { el: HTMLElement; s: HTMLSelectElement } {
  const id = neueId("eigen");
  const s = h("select", { class: "feld-auswahl", id, "data-feld": feld }, ...werte.map((w) => h("option", { value: w }, name(w))));
  s.value = wert;
  return { el: h("div", { class: "eigen-feld" }, h("label", { class: "feld-label", for: id }, label), s), s };
}

function mehrfach(label: string, feld: string, werte: readonly [string, string][], menge: Set<string>, beiWahl?: (id: string, an: boolean) => void): { el: HTMLElement; chips: Map<string, HTMLButtonElement> } {
  const chips = new Map<string, HTMLButtonElement>();
  for (const [id, name] of werte) {
    const c = chip({ label: name, ausgewaehlt: menge.has(id), onChange: (an) => { if (an) menge.add(id); else menge.delete(id); beiWahl?.(id, an); } });
    c.dataset["wert"] = id;
    chips.set(id, c);
  }
  return { el: h("div", { class: "eigen-feld", "data-feld": feld }, h("span", { class: "feld-label" }, label), h("div", { class: "reihe", role: "group", "aria-label": label }, ...chips.values())), chips };
}

/** `id` null = neu. */
export function oeffneEigenForm(inh: Inhalt, id: string | null, fertig: (id: string) => void): void {
  const alt = id ? (appStore().hole("eigene_uebungen", id) as (Partial<EigeneUebung> & { id: string }) | undefined) : undefined;
  const x = id ? inh.byId.get(id) : undefined;
  const nameId = neueId("eigen");
  const name = h("input", { type: "text", class: "feld-text", id: nameId, maxlength: 80, autocomplete: "off", "data-feld": "eigen-name", value: alt?.name ?? "" });
  const kategorie = auswahl(t("eigene.kategorie"), "eigen-kategorie", KATEGORIEN, x?.category ?? "ganzkoerper", (k) => t(`kat.${k}` as TextKey));
  const typ = auswahl(t("eigene.typ"), "eigen-typ", UEBUNGS_TYPEN, alt?.typ ?? "kraft", (k) => t(`typ.${k}` as TextKey));
  const tracking = auswahl(t("eigene.tracking"), "eigen-tracking", TRACKING_TYPEN, alt?.tracking ?? "gewicht_wdh", (k) => t(`eigene.art.${k}` as TextKey));

  const haupt = new Set(x?.muscles_hint.primary ?? []), neben = new Set(x?.muscles_hint.secondary ?? []);
  const muskeln = Object.entries(inh.basis.muskelNamen).map(([m, n]) => [m, n.kurz ?? n.name ?? m] as [string, string]);
  // Ein Muskel ist Haupt- oder Nebenmuskel, nie beides: die andere Wahl wird zurückgenommen
  const abwaehlen = (menge: Set<string>, chips: Map<string, HTMLButtonElement>, m: string): void => { if (menge.has(m)) chips.get(m)?.click(); };
  const hauptFeld = mehrfach(t("eigene.haupt"), "eigen-haupt", muskeln, haupt, (m, an) => { if (an) abwaehlen(neben, nebenFeld.chips, m); });
  const nebenFeld = mehrfach(t("eigene.neben"), "eigen-neben", muskeln, neben, (m, an) => { if (an) abwaehlen(haupt, hauptFeld.chips, m); });

  const equipmentAlt = x?.equipment ?? [];
  const geraete = new Set(equipmentAlt.flat());
  const vorher = [...geraete].sort().join();
  const equipment = mehrfach(t("eigene.equipment"), "eigen-equipment", inh.equipment.map((e) => [e.id, e.kurzname ?? e.name] as [string, string]), geraete);
  equipment.el.append(h("p", { class: "caption" }, t("eigene.equipmentHinweis")));

  const orte = new Set<string>(alt?.orte ?? ARTEN);
  const ort = mehrfach(t("eigene.ort"), "eigen-ort", [["zuhause", t("ort.zuhause")], ["gym", t("ort.gym")], ["unterwegs", t("eigene.ortUnterwegs")]], orte);
  ort.el.append(h("p", { class: "caption" }, t("eigene.ortHinweis")));
  const notizId = neueId("eigen");
  const notiz = h("textarea", { class: "feld-text", id: notizId, maxlength: 2000, "data-feld": "eigen-notiz" });
  notiz.value = alt?.notiz ?? "";
  const fehler = h("p", { class: "feld-fehler", role: "alert", hidden: true });
  name.addEventListener("input", () => { fehler.hidden = true; });

  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const speichern = button({ label: t("aktion.speichern"), art: "primaer", voll: true, onClick: () => {
    const n = name.value.trim();
    if (!n) { fehler.hidden = false; fehler.textContent = t("eigene.nameFehlt"); name.focus(); return; }
    const jetzt = [...geraete].sort().join();
    const felder = {
      name: n, typ: typ.s.value, tracking: tracking.s.value, kategorie: kategorie.s.value,
      muscles: { primary: [...haupt], secondary: [...neben] },
      // Unverändert gelassen: ODER-Gruppen (aus Altdaten/anderen Geräten) erhalten
      equipment: id && jetzt === vorher ? (alt?.equipment ?? []) : [...geraete].map((g) => [g]),
      // keiner = überall
      orte: orte.size === 0 ? [...ARTEN] : ARTEN.filter((a) => orte.has(a)),
      notiz: notiz.value,
    } as never;
    try {
      let neu = id;
      if (neu) appStore().aendere("eigene_uebungen", neu, felder);
      else {
        neu = `own-${appStore().neueId()}`;
        appStore().einfuegen("eigene_uebungen", felder, neu);
      }
      sh?.schliessen();
      fertig(neu);
    } catch {
      fehler.hidden = false;
      fehler.textContent = t("eigene.fehler");
    }
  } });
  speichern.setAttribute("data-aktion", "eigene-speichern");

  sh = oeffneSheet({
    titel: t(id ? "eigene.titelBearbeiten" : "eigene.titelNeu"),
    inhalt: [h("div", { class: "eigen-form" },
      h("div", { class: "eigen-feld" }, h("label", { class: "feld-label", for: nameId }, t("eigene.name")), name),
      kategorie.el, typ.el, tracking.el, hauptFeld.el, nebenFeld.el, equipment.el, ort.el,
      h("div", { class: "eigen-feld" }, h("label", { class: "feld-label", for: notizId }, t("eigene.notiz")), notiz),
      fehler, speichern)],
  });
  sh.element.classList.add("sheet-hoch");
}

export function frageLoeschen(x: UiUebung, geloescht: () => void): void {
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const ja = button({ label: t("eigene.loeschen"), art: "primaer", voll: true, onClick: () => { sh?.schliessen(); geloescht(); appStore().loesche("eigene_uebungen", x.id); } });
  ja.setAttribute("data-aktion", "eigene-loeschen-ja");
  sh = oeffneSheet({ titel: t("eigene.loeschenTitel", { name: x.name }), inhalt: [h("p", {}, t("eigene.loeschenText")), ja] });
}
