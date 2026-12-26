// Filterzustand, Suche + Filter (rein) und das Filter-Sheet der Übungsliste.
import { suche } from "@fitness/core";
import { aktuellerOrt, habeVon, orteVersion, schalteGeraet, type OrtArt, type Sicht, type Status } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { h } from "../../lib/dom.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { chip } from "../../components/chip.ts";
import { segment } from "../../components/segment.ts";
import { oeffneSheet } from "../../components/sheet.ts";

export type Rolle = "haupt" | "neben" | "beide";
export type Schwierigkeit = "alle" | "leicht" | "mittel" | "schwer";

export interface Filter {
  q: string;
  wasIchHabe: boolean;
  ort: OrtArt | null;
  hotel: boolean;
  muskel: string | null;
  rolle: Rolle;
  kategorie: Set<string>;
  level: Set<string>;
  schwierigkeit: Schwierigkeit;
  typ: Set<string>;
  /** Beschwerden-Status, der eingeblendet wird (Passt immer) */
  zeigeVorsicht: boolean;
  zeigeAusgeblendet: boolean;
  nurAnimation: boolean;
  nurEigene: boolean;
  ansicht: "kompakt" | "clips";
}

export const neuerFilter = (): Filter => ({
  q: "", wasIchHabe: true, ort: null, hotel: false, muskel: null, rolle: "beide", kategorie: new Set(), level: new Set(), schwierigkeit: "alle",
  typ: new Set(), zeigeVorsicht: true, zeigeAusgeblendet: false, nurAnimation: false, nurEigene: false, ansicht: "kompakt",
});

/** Zustand überlebt Seitenwechsel (Liste → Detail → zurück). */
export const filter: Filter = neuerFilter();
export const setzeFilterZurueck = (): void => void Object.assign(filter, neuerFilter());

export const KATEGORIEN = ["brust", "ruecken", "schultern", "bizeps", "trizeps", "unterarme", "bauch", "beine", "gesaess", "waden", "ganzkoerper", "cardio", "mobilitaet"] as const;
export const TYPEN = ["kraft", "hiit", "cardio", "dehnen", "mobilitaet", "faszien", "aufwaermen", "reha", "balance"] as const;
export const LEVEL = ["anfaenger", "fortgeschritten", "profi"] as const;
const SCHWER: Record<Exclude<Schwierigkeit, "alle">, [number, number]> = { leicht: [1, 3], mittel: [4, 6], schwer: [7, 10] };

const kat = (k: string): string => t(`kat.${k}` as TextKey);

// ------------------------------------------------------------------ Anwenden
/** Hotelmodus-Regel. Katalog: `hotelTauglich`. Eigene haben keine Angaben zu Platz/Lautstärke: Ort „unterwegs“ und nur Geräte,
 *  die es unterwegs geben kann (dieselbe Ableitung wie die Katalog-`orte`). */
function hotelOk(inh: Inhalt): (x: UiUebung) => boolean {
  const { available } = suche.equipmentLogik(inh.equipment);
  const unterwegs = suche.ortEquipment(inh.equipment, ["unterwegs"])["unterwegs"]!;
  return (x) => (x.eigen ? x.orte.includes("unterwegs") && available(x, unterwegs) : suche.hotelTauglich(x));
}

let moeglichCache: { key: string; set: Set<string> } | null = null;
/** IDs der Übungen, die mit „Was ich habe“ (und Hotelmodus) machbar sind. */
export function moeglich(inh: Inhalt, f: Filter): Set<string> {
  const ort = aktuellerOrt(f.ort);
  const hotel = f.hotel || ort?.hotelmodus === true;
  const key = `${inh.stand}|${orteVersion()}|${ort?.id ?? ""}|${f.ort ?? ""}|${hotel}`;
  if (moeglichCache?.key === key) return moeglichCache.set;
  const set = new Set(suche.uebungenMitEquipment(inh.katalog, inh.equipment, habeVon(inh, ort), undefined, hotel).map((x) => x.id));
  // Eigene Übungen: Geräte wie im Katalog (ohne Angabe: keins nötig); im Hotelmodus gilt für sie `hotelOk`.
  if (hotel) {
    const { expand, available } = suche.equipmentLogik(inh.equipment);
    const have = expand(habeVon(inh, ort));
    const ok = hotelOk(inh);
    for (const x of inh.katalog) if (x.eigen && !x.entfernt && ok(x) && available(x, have)) set.add(x.id);
  }
  moeglichCache = { key, set };
  return set;
}

export const istHotel = (f: Filter): boolean => f.hotel || aktuellerOrt(f.ort)?.hotelmodus === true;

let basis: { inh: Inhalt; stand: number; liste: UiUebung[] } | null = null;
function alleSortiert(inh: Inhalt): UiUebung[] {
  if (basis?.inh === inh && basis.stand === inh.stand) return basis.liste;
  const liste = inh.katalog.filter((x) => !x.entfernt).sort((a, b) => a.prioritaet - b.prioritaet || a.name.localeCompare(b.name, "de"));
  basis = { inh, stand: inh.stand, liste };
  return liste;
}

export function muskelnVon(inh: Inhalt, x: UiUebung): { primary: string[]; secondary: string[] } {
  const m = inh.basis.muskeln[x.id];
  return m ? { primary: m.primary, secondary: m.secondary } : { primary: x.muscles_hint.primary, secondary: x.muscles_hint.secondary };
}

export interface Ergebnis {
  /** sichtbar nach allen Filtern */
  liste: UiUebung[];
  /** nach Suche und allen Filtern außer Beschwerden-Status */
  ohneStatus: number;
  /** davon wegen Beschwerden-Status ausgeblendet */
  ausgeblendet: number;
  gesamt: number;
}

function statusPasst(s: Status, f: Filter): boolean {
  if (s === "ok") return true;
  if (s === "ausblenden") return f.zeigeAusgeblendet;
  return f.zeigeVorsicht; // vorsicht und unbewertet („Vorsicht – noch nicht bewertet“)
}

export function wende(inh: Inhalt, f: Filter, sicht: Sicht, ohneStatusFilter = false): Ergebnis {
  const q = f.q.trim();
  const start = q ? (inh.such.suche(q) as UiUebung[]) : alleSortiert(inh);
  const hab = f.wasIchHabe ? moeglich(inh, f) : null;
  const hotel = istHotel(f);
  const imHotel = hotelOk(inh);
  const [smin, smax] = f.schwierigkeit === "alle" ? [0, 99] : SCHWER[f.schwierigkeit];
  const a = start.filter((x) => {
    if (hab && !hab.has(x.id)) return false;
    if (f.nurEigene && !x.eigen) return false;
    if (!f.wasIchHabe && hotel && !imHotel(x)) return false;
    if (f.ort && !x.orte.includes(f.ort)) return false;
    if (f.kategorie.size && !f.kategorie.has(x.category)) return false;
    if (f.typ.size && !f.typ.has(x.typ)) return false;
    if (f.level.size && !f.level.has(x.level)) return false;
    if (x.schwierigkeit < smin || x.schwierigkeit > smax) return false;
    if (f.nurAnimation && !inh.basis.posenVerfuegbar.has(x.id)) return false;
    if (f.muskel) {
      const m = muskelnVon(inh, x);
      const hit = (f.rolle !== "neben" && m.primary.includes(f.muskel)) || (f.rolle !== "haupt" && m.secondary.includes(f.muskel));
      if (!hit) return false;
    }
    return true;
  });
  const liste = ohneStatusFilter ? a : a.filter((x) => statusPasst(sicht.status(x.id), f));
  return { liste, ohneStatus: a.length, ausgeblendet: a.length - liste.length, gesamt: inh.katalog.filter((x) => !x.entfernt).length };
}

/** Anzahl aktiver Filter (ohne Suche, ohne Ansicht) für die Beschriftung des Filter-Knopfs. */
export function filterAnzahl(f: Filter): number {
  return (
    (f.ort ? 1 : 0) + (f.hotel ? 1 : 0) + (f.muskel ? 1 : 0) + f.kategorie.size + f.level.size + f.typ.size + (f.schwierigkeit !== "alle" ? 1 : 0) +
    (f.nurAnimation ? 1 : 0) + (f.nurEigene ? 1 : 0) + (f.zeigeAusgeblendet ? 1 : 0) + (f.zeigeVorsicht ? 0 : 1)
  );
}

// ------------------------------------------------------------------ Sheet
function mehrfach(label: string, werte: readonly string[], menge: Set<string>, name: (w: string) => string, geaendert: () => void): HTMLElement {
  const reihe = h("div", { class: "reihe", role: "group", "aria-label": label });
  for (const w of werte) {
    reihe.append(chip({ label: name(w), ausgewaehlt: menge.has(w), onChange: (an) => { if (an) menge.add(w); else menge.delete(w); geaendert(); } }));
  }
  return h("section", { class: "abschnitt" }, h("h3", {}, label), reihe);
}

export function oeffneFilter(inh: Inhalt, sicht: Sicht, beiAenderung: () => void): void {
  const zaehler = h("p", { class: "filter-zaehler", "aria-live": "polite" });
  const aktualisiere = (): void => {
    const e = wende(inh, filter, sicht);
    zaehler.textContent = t("filter.ergebnis", { n: e.liste.length });
    beiAenderung();
  };

  const ortSeg = segment<string>({
    label: t("filter.ort"), wert: filter.ort ?? "alle",
    optionen: [{ wert: "alle", label: t("filter.ortAlle") }, { wert: "zuhause", label: t("ort.zuhause") }, { wert: "gym", label: t("ort.gym") }, { wert: "unterwegs", label: t("ort.unterwegs") }],
    onChange: (w) => { filter.ort = w === "alle" ? null : (w as OrtArt); aktualisiere(); },
  });
  ortSeg.classList.add("segment-eng");
  const hotel = chip({ label: t("filter.hotel"), ausgewaehlt: filter.hotel, onChange: (an) => { filter.hotel = an; aktualisiere(); } });
  const habe = chip({ label: t("filter.wasIchHabe"), ausgewaehlt: filter.wasIchHabe, onChange: (an) => { filter.wasIchHabe = an; aktualisiere(); } });
  const equipBtn = h("button", { type: "button", class: "btn btn-sekundaer", "data-aktion": "equipment" }, t("filter.geraete"));
  equipBtn.addEventListener("click", () => oeffneGeraete(inh, aktualisiere));

  // Muskel
  const namen = inh.basis.muskelNamen;
  const muskelReihe = h("div", { class: "reihe", role: "group", "aria-label": t("filter.muskel") });
  const muskelChips: [string, HTMLButtonElement][] = [];
  for (const id of Object.keys(namen)) {
    const c = chip({
      label: namen[id]?.kurz ?? namen[id]?.name ?? id, ausgewaehlt: filter.muskel === id,
      onChange: (an) => {
        filter.muskel = an ? id : null;
        for (const [i, k] of muskelChips) if (i !== id) { k.setAttribute("aria-pressed", "false"); k.querySelector(".icon")?.remove(); }
        aktualisiere();
      },
    });
    muskelChips.push([id, c]);
    muskelReihe.append(c);
  }
  const rolle = segment<Rolle>({
    label: t("filter.rolle"), wert: filter.rolle,
    optionen: [{ wert: "beide", label: t("filter.rolleBeide") }, { wert: "haupt", label: t("filter.rolleHaupt") }, { wert: "neben", label: t("filter.rolleNeben") }],
    onChange: (w) => { filter.rolle = w; aktualisiere(); },
  });
  rolle.classList.add("segment-eng");

  const schwer = segment<Schwierigkeit>({
    label: t("filter.schwierigkeit"), wert: filter.schwierigkeit,
    optionen: [{ wert: "alle", label: t("filter.ortAlle") }, { wert: "leicht", label: t("filter.leicht") }, { wert: "mittel", label: t("filter.mittel") }, { wert: "schwer", label: t("filter.schwer") }],
    onChange: (w) => { filter.schwierigkeit = w; aktualisiere(); },
  });
  schwer.classList.add("segment-eng");

  const status = h(
    "div", { class: "reihe", role: "group", "aria-label": t("filter.beschwerden") },
    chip({ label: t("status.ok"), ausgewaehlt: true, deaktiviert: true }),
    chip({ label: t("status.vorsicht"), ausgewaehlt: filter.zeigeVorsicht, onChange: (an) => { filter.zeigeVorsicht = an; aktualisiere(); } }),
    chip({ label: t("filter.ausgeblendetZeigen"), ausgewaehlt: filter.zeigeAusgeblendet, onChange: (an) => { filter.zeigeAusgeblendet = an; aktualisiere(); } }),
  );
  const anim = chip({ label: t("filter.nurAnimation"), ausgewaehlt: filter.nurAnimation, onChange: (an) => { filter.nurAnimation = an; aktualisiere(); } });
  const zurueck = h("button", { type: "button", class: "btn btn-ghost" }, t("filter.zuruecksetzen"));

  const sh = oeffneSheet({
    titel: t("filter.titel"),
    inhalt: [
      h("section", { class: "abschnitt" }, h("h3", {}, t("filter.equipment")), h("div", { class: "reihe" }, habe, hotel), ortSeg, equipBtn),
      h("section", { class: "abschnitt" }, h("h3", {}, t("filter.beschwerden")), status, sicht.aktiv ? h("p", { class: "caption" }, t("filter.beschwerdenHinweis")) : h("p", { class: "caption" }, t("filter.keineBeschwerden"))),
      h("section", { class: "abschnitt" }, h("h3", {}, t("filter.muskel")), rolle, muskelReihe),
      mehrfach(t("filter.kategorie"), KATEGORIEN, filter.kategorie, kat, aktualisiere),
      mehrfach(t("filter.typ"), TYPEN, filter.typ, (w) => t(`typ.${w}` as TextKey), aktualisiere),
      mehrfach(t("filter.level"), LEVEL, filter.level, (w) => t(`level.${w}` as TextKey), aktualisiere),
      h("section", { class: "abschnitt" }, h("h3", {}, t("filter.schwierigkeit")), schwer),
      h("section", { class: "abschnitt" }, h("h3", {}, t("filter.animation")), h("div", { class: "reihe" }, anim)),
      zaehler,
      zurueck,
    ],
  });
  zurueck.addEventListener("click", () => {
    setzeFilterZurueck();
    sh.schliessen();
    beiAenderung();
    oeffneFilter(inh, sicht, beiAenderung);
  });
  const fertig = h("button", { type: "button", class: "btn btn-primaer btn-voll", "data-aktion": "filter-fertig" }, t("filter.fertig"));
  fertig.addEventListener("click", () => sh.schliessen());
  sh.inhalt.append(fertig);
  aktualisiere();
}

/** Geräte je Ort: Haushaltsstandard einzeln abwählbar, weitere Geräte zuwählbar. Live-Zähler „N von M“. */
/** `ort` Standard: der Ort des Übungsfilters (WP10f nutzt dasselbe Sheet in den Einstellungen für einen bestimmten Ort). */
export function oeffneGeraete(inh: Inhalt, beiAenderung: () => void, ort: OrtArt | null = filter.ort): void {
  const zaehler = h("p", { class: "filter-zaehler", "aria-live": "polite" });
  const aktualisiere = (): void => {
    const set = moeglich(inh, { ...filter, ort });
    zaehler.textContent = t("filter.moeglich", { n: set.size, m: inh.katalog.filter((x) => !x.entfernt).length });
    beiAenderung();
  };
  const habe = habeVon(inh, aktuellerOrt(ort));
  const gruppen = new Map<string, typeof inh.equipment>();
  for (const e of inh.equipment) {
    const g = e.gruppe;
    gruppen.set(g, [...(gruppen.get(g) ?? []), e]);
  }
  const abschnitte: HTMLElement[] = [];
  const haushalt = inh.equipment.filter((e) => e.standard_vorhanden);
  const mk = (liste: typeof inh.equipment): HTMLElement => {
    const r = h("div", { class: "reihe" });
    for (const e of liste) {
      const eq = inh.eqById.get(e.id);
      r.append(chip({ label: eq?.kurzname ?? eq?.name ?? e.id, ausgewaehlt: habe.has(e.id), onChange: (an) => { schalteGeraet(inh, ort, e.id, an); aktualisiere(); } }));
    }
    return r;
  };
  abschnitte.push(h("section", { class: "abschnitt", "data-gruppe": "haushalt" }, h("h3", {}, t("geraete.haushalt")), h("p", { class: "caption" }, t("geraete.haushaltHinweis")), mk(haushalt)));
  for (const [g, liste] of gruppen) {
    const rest = liste.filter((e) => !e.standard_vorhanden);
    if (rest.length) abschnitte.push(h("section", { class: "abschnitt", "data-gruppe": g }, h("h3", {}, t(`geraete.gruppe.${g}` as TextKey)), mk(rest)));
  }
  const sh = oeffneSheet({ titel: t("geraete.titel"), inhalt: [zaehler, ...abschnitte] });
  const fertig = h("button", { type: "button", class: "btn btn-primaer btn-voll" }, t("filter.fertig"));
  fertig.addEventListener("click", () => sh.schliessen());
  sh.inhalt.append(fertig);
  aktualisiere();
}
