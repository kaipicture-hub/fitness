// Übungen: Suche (mit Tippfehler-Toleranz), Filter, kompakte Liste B (virtualisiert) oder Clip-Karten.
import { ladePose } from "@fitness/render";
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { sage } from "../../lib/announce.ts";
import { beiAenderung, beschwerdenSicht } from "../../lib/app.ts";
import { ladeInhalt, type Inhalt, type UiUebung } from "../../lib/inhalt.ts";
import { banner } from "../../components/banner.ts";
import { button } from "../../components/button.ts";
import { chip } from "../../components/chip.ts";
import { virtualListe, type ListeElement } from "../../components/liste.ts";
import { clipListeB } from "../../components/clipstage.ts";
import { leerZustand } from "../../components/leer.ts";
import { filter, filterAnzahl, oeffneFilter, setzeFilterZurueck, wende } from "./filter.ts";
import { zeileB } from "./zeile.ts";
import { oeffneEigenForm } from "./eigenform.ts";
import { untertitel } from "./anzeige.ts";

let listeScroll = 0;
const CLIP_SEITE = 8;

/** Zeilenhöhe folgt der Schriftgröße (Textzoom bis 200 %), damit nichts abgeschnitten wird. */
function zeilenHoehe(): number {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return Math.round(Math.max(5.5 * rem, 80));
}

export function seiteUebungen(): HTMLElement {
  const wurzel = h("div", { class: "seite seite-liste", "data-seite": "uebungen" });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  ladeInhalt().then(
    (inh) => baue(wurzel, inh),
    (err: unknown) => {
      wurzel.replaceChildren(fehlerBlock(err));
      wurzel.setAttribute("data-bereit", "fehler");
    },
  );
  return wurzel;
}

function baue(wurzel: HTMLElement, inh: Inhalt): void {
  const kopf = h("div", { class: "liste-kopf" });
  const hinweise = h("div", { class: "liste-hinweise" });
  const zusammenfassung = h("p", { class: "caption liste-zusammenfassung", role: "status", "aria-live": "polite" });
  const inhalt = h("div", { class: "liste-inhalt" });
  wurzel.replaceChildren(kopf, hinweise, zusammenfassung, inhalt);

  // ---- Suche
  const eingabe = h("input", {
    type: "search", class: "feld-suche", id: "uebungen-suche", autocomplete: "off", autocapitalize: "none", spellcheck: "false", enterkeyhint: "search",
    maxlength: 80, placeholder: t("suche.platzhalter"), "aria-label": t("suche.label"), value: filter.q,
  });
  const loeschen = h("button", { type: "button", class: "suche-loeschen", "aria-label": t("suche.loeschen") }, icon("schliessen", 20));
  const sucheFeld = h("div", { class: "suche" }, icon("suche", 20), eingabe, loeschen);
  let timer = 0;
  eingabe.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      filter.q = eingabe.value;
      listeScroll = 0;
      zeichne(true);
    }, 120);
    loeschen.hidden = eingabe.value === "";
  });
  loeschen.hidden = filter.q === "";
  loeschen.addEventListener("click", () => {
    eingabe.value = "";
    filter.q = "";
    loeschen.hidden = true;
    listeScroll = 0;
    zeichne(true);
    eingabe.focus();
  });

  // ---- Schnellfilter
  const filterKnopf = h("button", { type: "button", class: "btn btn-sekundaer filter-knopf", "data-aktion": "filter" }, icon("filter", 20));
  filterKnopf.addEventListener("click", () => oeffneFilter(inh, beschwerdenSicht(inh), () => zeichne(true)));
  const habeChip = chip({ label: t("filter.wasIchHabe"), ausgewaehlt: filter.wasIchHabe, onChange: (an) => { filter.wasIchHabe = an; zeichne(true); } });
  const animChip = chip({ label: t("filter.mitAnimation"), ausgewaehlt: filter.nurAnimation, onChange: (an) => { filter.nurAnimation = an; zeichne(true); } });
  const eigenChip = chip({ label: t("eigene.filter"), ausgewaehlt: filter.nurEigene, onChange: (an) => { filter.nurEigene = an; listeScroll = 0; zeichne(true); } });
  eigenChip.setAttribute("data-aktion", "nur-eigene");
  const clipsChip = chip({ label: t("liste.mitClips"), ausgewaehlt: filter.ansicht === "clips", onChange: (an) => { filter.ansicht = an ? "clips" : "kompakt"; listeScroll = 0; zeichne(true); } });
  kopf.append(sucheFeld, h("div", { class: "schnellfilter", role: "group", "aria-label": t("liste.ansicht") }, filterKnopf, habeChip, eigenChip, animChip, clipsChip));

  let liste: ListeElement | null = null;
  let letzteAnzahl = -1;

  const beschwerdenHinweise = (): void => {
    const sicht = beschwerdenSicht(inh);
    hinweise.replaceChildren();
    if (inh.db === null) hinweise.append(banner({ art: "caution", text: t("liste.engineFehlt") }));
    if (sicht.unbekannte.length > 0) {
      hinweise.append(banner({ art: "caution", text: t("liste.unbekannteBeschwerde"), aktionen: [{ label: t("liste.beschwerdenPruefen"), onClick: () => navigiere("/profil/beschwerden") }] }));
    }
  };

  const anlegen = (): void => oeffneEigenForm(inh, null, (id) => navigiere(`/uebungen/${id}`));

  function zeichne(neu: boolean): void {
    const sicht = beschwerdenSicht(inh);
    beschwerdenHinweise();
    // „Eigene“ gewählt: Anlegen steht über der Liste (im Leerzustand als dessen Aktion)
    if (filter.nurEigene && inh.katalog.some((x) => x.eigen && !x.entfernt)) {
      const neuKnopf = button({ label: t("eigene.neu"), art: "sekundaer", icon: "plus", voll: true, onClick: anlegen });
      neuKnopf.setAttribute("data-aktion", "eigene-neu");
      hinweise.append(neuKnopf);
    }
    const e = wende(inh, filter, sicht);
    const n = filterAnzahl(filter);
    filterKnopf.replaceChildren(icon("filter", 20), n > 0 ? t("filter.knopfN", { n }) : t("filter.knopf"));
    // Zusammenfassung: immer sichtbar, wie viel wegen Beschwerden fehlt (F2: Einschränkung nie unsichtbar)
    zusammenfassung.replaceChildren(t("liste.anzahl", { n: e.liste.length, m: e.gesamt }));
    if (e.ausgeblendet > 0) {
      const a = h("button", { type: "button", class: "text-knopf", "data-aktion": "ausgeblendet-zeigen" }, t("liste.anzeigen"));
      a.addEventListener("click", () => { filter.zeigeAusgeblendet = true; filter.zeigeVorsicht = true; zeichne(true); });
      zusammenfassung.append(" · ", t("liste.wegenBeschwerden", { n: e.ausgeblendet }), " ", a);
    }
    sage(t("liste.anzahl", { n: e.liste.length, m: e.gesamt }));

    if (e.liste.length === 0) {
      liste = null;
      letzteAnzahl = 0;
      if (filter.nurEigene && !inh.katalog.some((x) => x.eigen && !x.entfernt)) {
        inhalt.replaceChildren(leerZustand({ icon: "uebungen", text: t("eigene.leer"), aktion: t("eigene.neu"), onAktion: anlegen }));
        return;
      }
      const wennSuche = filter.q.trim() !== "";
      inhalt.replaceChildren(
        leerZustand({
          icon: "suche", text: wennSuche ? t("liste.leerSuche", { q: filter.q.trim() }) : t("liste.leerFilter"), aktion: t("liste.zuruecksetzen"),
          onAktion: () => { setzeFilterZurueck(); eingabe.value = ""; habeChip.setAttribute("aria-pressed", "true"); zeichne(true); },
        }),
      );
      return;
    }
    if (filter.ansicht === "clips") {
      liste = null;
      letzteAnzahl = e.liste.length;
      inhalt.replaceChildren(clipListe(inh, e.liste));
      return;
    }
    cur = e.liste;
    if (!liste || !neu || !inhalt.contains(liste)) {
      const zh = zeilenHoehe();
      liste = virtualListe({ label: t("liste.label"), anzahl: e.liste.length, zeilenhoehe: zh, zeile: (i) => zeileB(inh, beschwerdenSicht(inh), (cur[i] as UiUebung)) });
      liste.addEventListener("scroll", () => { listeScroll = liste?.scrollTop ?? 0; }, { passive: true });
      inhalt.replaceChildren(liste);
    }
    liste.aktualisiere(e.liste.length);
    if (letzteAnzahl === -1 && listeScroll > 0) liste.scrollTop = listeScroll;
    letzteAnzahl = e.liste.length;
  }
  let cur: UiUebung[] = [];
  zeichne(true);
  wurzel.setAttribute("data-bereit", "1");

  // Änderungen aus dem Store (Beschwerden, Orte) aktualisieren die Liste, solange die Seite im DOM ist.
  const ab = beiAenderung(() => {
    if (!wurzel.isConnected) { ab(); return; }
    zeichne(true);
  });
}

/** Modus „Mit Clips“: Karten der Variante B (Hauptbühne, zweite Ansicht, Muskelkarte + Legende), seitenweise. Abspielen nur auf Antippen. */
function clipListe(inh: Inhalt, alle: UiUebung[]): HTMLElement {
  const ziel = h("div", { class: "clips-liste", tabindex: 0, role: "list", "aria-label": t("liste.label") });
  let n = 0;
  const mehr = h("button", { type: "button", class: "btn btn-sekundaer btn-voll" }, t("liste.mehr"));
  const naechste = (): void => {
    for (const x of alle.slice(n, n + CLIP_SEITE)) ziel.insertBefore(clipKarte(inh, x), mehr);
    n = Math.min(alle.length, n + CLIP_SEITE);
    mehr.hidden = n >= alle.length;
  };
  ziel.append(mehr);
  mehr.addEventListener("click", naechste);
  naechste();
  return ziel;
}

function clipKarte(inh: Inhalt, x: UiUebung): HTMLElement {
  const wrap = h("div", { class: "clip-eintrag", role: "listitem", "data-uebung": x.id });
  const link = h("a", { class: "btn btn-sekundaer btn-voll", href: `#/uebungen/${encodeURIComponent(x.id)}` }, t("liste.details"), h("span", { class: "nur-sr" }, ` ${x.name}`));
  const baueKarte = (pose: Awaited<ReturnType<typeof ladePose>>): void => {
    wrap.replaceChildren(
      clipListeB({
        id: x.id, name: x.kurzname || x.name, untertitel: untertitel(inh, x), pose, muskeln: inh.basis.muskeln[x.id] ?? { primary: x.muscles_hint.primary, secondary: x.muscles_hint.secondary, art: "kraft" },
        namen: inh.basis.muskelNamen, kartenSvg: inh.basis.muskelKarteSvg,
      }),
      link,
    );
  };
  wrap.append(h("p", { class: "caption" }, x.name));
  ladePose(x.id).then(baueKarte, () => baueKarte(null));
  return wrap;
}
