// Übungsdetail: Kopf, Beschwerden-Hinweis, Clip-Bühne (WP9), Beschreibung, Equipment, Ersatz, Verlauf/PRs.
import { inhaltsBasis, ladePose, muskelnVon, type Pose } from "@fitness/render";
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { beiAenderung, beschwerdenSicht, habeVon, aktuellerOrt, uebungsEinst } from "../../lib/app.ts";
import { ladeBeschreibungen, ladeInhalt, type Beschreibungen, type Inhalt, type UiUebung } from "../../lib/inhalt.ts";
import { leerZustand } from "../../components/leer.ts";
import { button } from "../../components/button.ts";
import { uebungsClipDetail } from "../../components/clipstage.ts";
import { steigerungErlaubt, suche } from "@fitness/core";
import { profilZeilen } from "../profil/logik.ts";
import { untertitel } from "./anzeige.ts";
import { hinweisBereich } from "./hinweis.ts";
import { beschreibungAbschnitt } from "./beschreibung.ts";
import { ersatzAbschnitt } from "./ersatz.ts";
import { verlaufAbschnitt } from "./verlauf.ts";
import { filter } from "./filter.ts";
import { frageLoeschen, oeffneEigenForm } from "./eigenform.ts";
import { zumTrainingHinzufuegen } from "../training/hinzufuegen.ts";

let umleitungen: Promise<Record<string, string>> | null = null;
function ladeUmleitungen(): Promise<Record<string, string>> {
  umleitungen ??= fetch(`${inhaltsBasis()}id_umleitungen.json`)
    .then((r) => r.json() as Promise<{ umleitungen: Record<string, string> }>)
    .then((j) => j.umleitungen, () => ({}));
  return umleitungen;
}

export function seiteUebungDetail(params: Record<string, string>): HTMLElement {
  const wurzel = h("div", { class: "seite seite-detail", "data-seite": "uebung-detail" });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  const id0 = params["id"] ?? "";
  Promise.all([ladeInhalt(), ladeBeschreibungen()]).then(
    async ([inh, texte]) => {
      let id = id0;
      if (!inh.byId.has(id)) id = (await ladeUmleitungen())[id] ?? id;
      const x = inh.byId.get(id);
      if (!x || x.entfernt) {
        wurzel.replaceChildren(rueck(), leerZustand({ icon: "suche", text: t("detail.unbekannt"), aktion: t("detail.zurListe"), onAktion: () => navigiere("/uebungen") }));
        wurzel.setAttribute("data-bereit", "1");
        return;
      }
      const pose = await ladePose(x.id).catch(() => null);
      baue(wurzel, inh, texte, x, pose);
      wurzel.setAttribute("data-bereit", "1");
    },
    (err: unknown) => {
      wurzel.replaceChildren(rueck(), fehlerBlock(err));
      wurzel.setAttribute("data-bereit", "fehler");
    },
  );
  return wurzel;
}

function rueck(): HTMLElement {
  const b = h("a", { class: "zurueck", href: "#/uebungen", "data-aktion": "zurueck" }, icon("zurueck", 20), t("detail.zurListe"));
  b.addEventListener("click", (e) => {
    // Browser-/Android-Back behält Filter und Scrollposition; der sichtbare Link verhält sich gleich.
    if (history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });
  return b;
}

function equipmentAbschnitt(inh: Inhalt, x: UiUebung): HTMLElement {
  const sek = h("section", { class: "karte abschnitt", "data-abschnitt": "equipment" }, h("h2", { class: "h-abschnitt" }, t("equipment.titel")));
  const { expand } = suche.equipmentLogik(inh.equipment);
  const have = expand(habeVon(inh, aktuellerOrt(filter.ort)));
  const liste = h("ul", { class: "equipment-liste" });
  for (const g of x.equipment) {
    const da = g.some((q) => have.has(q));
    const namen = g.map((q) => inh.eqById.get(q)?.name ?? q).join(` ${t("equipment.oder")} `);
    liste.append(h("li", { class: da ? "eq-da" : "eq-fehlt", "data-eq": da ? "da" : "fehlt" }, icon(da ? "haken" : "verboten", 18), h("span", {}, namen), h("span", { class: "caption" }, da ? t("equipment.da") : t("equipment.fehlt"))));
  }
  if (x.equipment.length === 0) liste.append(h("li", {}, t("equipment.keins")));
  sek.append(liste);
  const opt = x.equipment_optional.map((q) => inh.eqById.get(q)?.name ?? q);
  if (opt.length) sek.append(h("p", { class: "caption" }, t("equipment.optional", { liste: opt.join(", ") })));
  return sek;
}

function progression(inh: Inhalt, x: UiUebung): HTMLElement | null {
  const mk = (ids: string[], key: TextKey): HTMLElement | null => {
    const l = ids.map((i) => inh.byId.get(i)).filter((y): y is UiUebung => !!y && !y.entfernt);
    if (!l.length) return null;
    return h("div", { class: "prog" }, h("h3", {}, t(key)), h("div", { class: "reihe" }, ...l.map((y) => h("a", { class: "chip prog-chip", href: `#/uebungen/${encodeURIComponent(y.id)}` }, y.kurzname || y.name))));
  };
  // L1: bei Long Covid mit PEM ≠ „nein“ keine Steigerungsvorschläge (schwerere Varianten) – nur leichtere
  const erlaubt = steigerungErlaubt(profilZeilen());
  const l = mk(x.progression.vorher, "detail.leichter"), s = erlaubt ? mk(x.progression.nachher, "detail.schwerer") : null;
  if (!l && !s) return null;
  return h("section", { class: "karte abschnitt", "data-abschnitt": "progression" }, h("h2", { class: "h-abschnitt" }, t("detail.progression")), l, s, erlaubt ? null : h("p", { class: "caption", "data-info": "steigerung-aus" }, t("detail.steigerungAus")));
}

/** Eigene Übung: Notiz, Bearbeiten, Löschen (statt Beschreibung). */
function eigenAbschnitt(inh: Inhalt, x: UiUebung): HTMLElement {
  const bearbeiten = button({ label: t("eigene.bearbeiten"), art: "sekundaer", onClick: () => oeffneEigenForm(inh, x.id, () => undefined) });
  bearbeiten.setAttribute("data-aktion", "eigene-bearbeiten");
  const loeschen = button({ label: t("eigene.loeschen"), art: "ghost", onClick: () => frageLoeschen(x, () => navigiere("/uebungen")) });
  loeschen.setAttribute("data-aktion", "eigene-loeschen");
  return h("section", { class: "karte abschnitt", "data-abschnitt": "eigene" }, h("h2", { class: "h-abschnitt" }, t("eigene.notiz")),
    h("p", { class: x.notiz ? "eigene-notiz" : "leer-text" }, x.notiz || t("eigene.keineNotiz")), h("div", { class: "reihe" }, bearbeiten, loeschen));
}

function baue(wurzel: HTMLElement, inh: Inhalt, texte: Beschreibungen, x: UiUebung, pose: Pose | null): void {
  const kopf = h("header", { class: "detail-kopf" }, h("h2", { class: "detail-name" }, x.name), h("p", { class: "caption" }, x.eigen ? `${untertitel(inh, x)} · ${t("eigene.kennung")} · ${t(`typ.${x.typ}` as TextKey)}` : `${untertitel(inh, x)} · ${t(`level.${x.level}` as TextKey)}`));
  const hinweisPlatz = h("div", {});
  const clipPlatz = h("div", { class: "detail-clip" });
  const beschrPlatz = h("div", {});
  const ersatzPlatz = h("div", {});
  const verlaufPlatz = h("div", {});
  const eqPlatz = h("div", {});

  const zeichneHinweis = (): void => {
    hinweisPlatz.replaceChildren(hinweisBereich(inh, beschwerdenSicht(inh), x, () => { zeichneHinweis(); zeichneClip(); zeichneErsatz(); }));
  };
  const zeichneClip = (): void => {
    const sicht = beschwerdenSicht(inh);
    const einst = uebungsEinst(x.id);
    // „Anpassung nutzen“: Bühne zeigt die gewählte Anpassung, falls die Animation sie kennt
    const anfang = einst.anpassung_nutzen && pose?.anpassungen.some((a) => a.id === einst.anpassung_nutzen) && sicht.aktiv ? { art: "anpassung" as const, id: einst.anpassung_nutzen } : null;
    clipPlatz.replaceChildren(uebungsClipDetail({ id: x.id, name: x.name, pose, muskeln: muskelnVon(inh.basis, x.id), namen: inh.basis.muskelNamen, kartenSvg: inh.basis.muskelKarteSvg, anfang }));
  };
  const zeichneErsatz = (): void => {
    ersatzPlatz.replaceChildren(ersatzAbschnitt(inh, beschwerdenSicht(inh), x, zeichneErsatz));
  };
  const zeichneVerlauf = (): void => {
    verlaufPlatz.replaceChildren(verlaufAbschnitt(x));
  };
  zeichneHinweis();
  zeichneClip();
  beschrPlatz.append(x.eigen ? eigenAbschnitt(inh, x) : beschreibungAbschnitt(texte.nachId.get(x.id), texte));
  eqPlatz.append(equipmentAbschnitt(inh, x));
  if (!x.eigen) zeichneErsatz();
  zeichneVerlauf();
  const zumTraining = button({ label: t("detail.zumTraining"), art: "primaer", voll: true, onClick: () => zumTrainingHinzufuegen(inh, x.id) });
  zumTraining.setAttribute("data-aktion", "zum-training");

  const prog = progression(inh, x);
  if (x.eigen) ersatzPlatz.hidden = true;
  wurzel.replaceChildren(rueck(), kopf, hinweisPlatz, clipPlatz, beschrPlatz, eqPlatz, ersatzPlatz, verlaufPlatz, ...(prog ? [prog] : []), zumTraining);

  const ab = beiAenderung(() => {
    if (!wurzel.isConnected) { ab(); return; }
    // Eigene Übung geändert oder gelöscht (auch durch Sync): Seite neu aufbauen
    const jetzt = inh.byId.get(x.id);
    if (x.eigen && jetzt !== x) {
      ab();
      if (jetzt && !jetzt.entfernt) baue(wurzel, inh, texte, jetzt, null);
      else wurzel.replaceChildren(rueck(), leerZustand({ icon: "suche", text: t("detail.unbekannt"), aktion: t("detail.zurListe"), onAktion: () => navigiere("/uebungen") }));
      return;
    }
    zeichneHinweis();
    if (!x.eigen) zeichneErsatz();
    zeichneVerlauf();
    eqPlatz.replaceChildren(equipmentAbschnitt(inh, x));
  });
}
