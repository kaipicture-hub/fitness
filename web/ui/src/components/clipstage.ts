// ClipStage: Übungsanimation (FitFig) als Bühne in drei Ausprägungen – Liste B, Karte A („Heute dran“), Detail.
// Regeln: Abspielen nur auf Antippen · nur eine Animation gleichzeitig (Player.stopOthers) · Stopp nach 3 Wdh. (Liste)
// bzw. 60 s (Karte/Detail) oder beim Herausscrollen · „Bewegung reduzieren“ = Phasenstreifen statt Animation ·
// Detailbühne-Layout nach Opus R5 §5b (render/src/layout.ts).
import {
  berechneBuehne,
  erzeugePlayer,
  phasenBild,
  type AnpassungDef,
  type AnsichtDef,
  type BuehnenLayout,
  type FehlerDef,
  type Muskeln,
  type MuskelNamen,
  type Player,
  type PlayerStatus,
  type Pose,
} from "@fitness/render";
import { h, bewegungReduziert } from "../lib/dom.ts";
import { icon, type IconName } from "../lib/icons.ts";
import { t } from "../lib/texte.ts";
import { sage } from "../lib/announce.ts";
import { beiCoachingWechsel, coachingAktiv, setzeCoaching, sprich } from "../lib/coaching.ts";
import { beobachteDarstellung, istDunkel } from "../lib/darstellung.ts";
import { button } from "./button.ts";
import { chip } from "./chip.ts";
import { segment } from "./segment.ts";
import { muskelKarte } from "./muskelkarte.ts";

export interface ClipDaten {
  id: string;
  name: string;
  pose: Pose;
  muskeln: Muskeln;
}

const MAX_WDH_LISTE = 3;
const MAX_SEKUNDEN = 60;
const SVG_NS = "http://www.w3.org/2000/svg";

// ------------------------------------------------------------------ Hilfen
/** Kurzname der Ansicht: `kurz`, sonst der Klammerzusatz („Front (Kopfende)“ → „Kopfende“), sonst das erste Wort des Titels. */
export const ansichtKurz = (v: AnsichtDef): string => v.kurz ?? /\(([^)]+)\)/.exec(v.titel)?.[1]?.trim() ?? v.titel.split(" ")[0] ?? v.id;
const ansichtTitel = (v: AnsichtDef): string => (v.titel.length > 12 ? ansichtKurz(v) : v.titel);
const ansichtenText = (pose: Pose): string => (pose.views.length > 1 ? t("clip.und", { a: pose.views[0]?.titel ?? "", b: pose.views[1]?.titel ?? "" }) : (pose.views[0]?.titel ?? ""));

function neuesSvg(): SVGSVGElement {
  return document.createElementNS(SVG_NS, "svg");
}

function phaseText(pose: Pose, s: PlayerStatus): string {
  const ziel = s.moving ? (s.phase.split(" → ")[1] ?? s.phase) : s.phase;
  const titel = pose.phasen[ziel]?.titel ?? ziel;
  return s.moving ? t("clip.phaseUnterwegs", { phase: titel }) : titel;
}
const zahl = (n: number): string => n.toFixed(1).replace(".", ",");

function iconKnopf(name: IconName, label: string, onClick: () => void): HTMLElement {
  const b = button({ label: "", art: "sekundaer", icon: name, ariaLabel: label, onClick });
  b.classList.add("btn-nur-icon");
  return b;
}
function playKnopf(onClick: () => void): HTMLElement {
  const b = button({ label: t("clip.abspielen"), art: "primaer", icon: "play", onClick });
  b.classList.add("clip-play-knopf");
  return b;
}
function setzePlayKnopf(b: HTMLElement, laeuft: boolean): void {
  if (b.dataset["laeuft"] === String(laeuft)) return;
  b.dataset["laeuft"] = String(laeuft);
  b.replaceChildren(icon(laeuft ? "pause" : "play", 20), laeuft ? t("clip.anhalten") : t("clip.abspielen"));
}

// ------------------------------------------------------------------ Lebenszyklus eines Players
interface Lebenszyklus {
  p: Player;
  ende(): void;
}
/**
 * Hängt Schutzregeln an einen Player: Stopp nach `maxSekunden`, beim Herausscrollen, im Hintergrund und nach Entfernen aus
 * dem DOM; Theme-Wechsel; Sprach-Coaching.
 */
function lebenszyklus(root: HTMLElement, p: Player, o: { maxSekunden?: number; beiCue?: (text: string) => void; beiDarstellung?: () => void }): Lebenszyklus {
  let timer = 0;
  let tot = false;
  let warImDom = false; // erst nach dem Einhängen gilt „nicht mehr verbunden“ als entfernt
  const aufraeumen: (() => void)[] = [];
  const stopTimer = (): void => {
    window.clearTimeout(timer);
    timer = 0;
  };
  const ende = (): void => {
    if (tot) return;
    tot = true;
    stopTimer();
    aufraeumen.forEach((f) => f());
    if (p.playing) p.stop();
  };
  p.on("tick", (s) => {
    if (root.isConnected) warImDom = true;
    else if (warImDom) {
      ende();
      return;
    }
    if (s.playing && !timer && o.maxSekunden) timer = window.setTimeout(() => ((timer = 0), p.stop()), o.maxSekunden * 1000);
    if (!s.playing) stopTimer();
  });
  p.on("stop", stopTimer);
  p.on("cue", (c) => {
    sprich(c.text);
    o.beiCue?.(c.text);
  });
  if (typeof IntersectionObserver !== "undefined") {
    const io = new IntersectionObserver((e) => e.forEach((x) => !x.isIntersecting && p.playing && p.stop()), { threshold: 0.2 });
    io.observe(root);
    aufraeumen.push(() => io.disconnect());
  }
  const sichtbar = (): void => {
    if (document.hidden && p.playing) p.stop();
  };
  document.addEventListener("visibilitychange", sichtbar);
  aufraeumen.push(() => document.removeEventListener("visibilitychange", sichtbar));
  aufraeumen.push(beiCoachingWechsel((an) => (p.coaching = an)));
  p.coaching = coachingAktiv();
  aufraeumen.push(
    beobachteDarstellung(() => {
      if (!root.isConnected) {
        if (warImDom) ende();
        return;
      }
      warImDom = true;
      p.theme = istDunkel() ? "dark" : "light";
      o.beiDarstellung?.();
      p.render();
    }),
  );
  return { p, ende };
}

function baueSpieler(daten: ClipDaten, svgs: SVGSVGElement[], maxReps: number): Player {
  const p = erzeugePlayer(daten.pose, svgs, { muscles: daten.muskeln, theme: istDunkel() ? "dark" : "light", maxReps });
  svgs.forEach((s) => {
    s.removeAttribute("role");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
  });
  return p;
}

/** Visuell verborgene Beschreibung (Phasentexte aus den Daten) für Screenreader: Clip = ein Element. */
function srBeschreibung(daten: ClipDaten): HTMLElement {
  const ph = Object.values(daten.pose.phasen).map((x) => `${x.titel}: ${x.sr}`).join(" ");
  return h("p", { class: "nur-sr", id: `clip-sr-${daten.id}-${Math.random().toString(36).slice(2, 7)}` }, ph);
}

function aufTipp(el: HTMLElement, f: () => void): void {
  el.addEventListener("click", f);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      f();
    }
  });
}

// ------------------------------------------------------------------ Doppelbühne (Layout nach Opus R5 §5b)
export interface Doppelbuehne {
  el: HTMLElement;
  felder: HTMLElement[];
  svgs: SVGSVGElement[];
  layout(o?: { marker?: readonly string[] | null; nur?: number | null }): BuehnenLayout;
  letztes: BuehnenLayout | null;
}

function doppelbuehne(daten: ClipDaten): Doppelbuehne {
  const el = h("div", { class: "clip-dbl" });
  const felder: HTMLElement[] = [];
  const svgs: SVGSVGElement[] = [];
  daten.pose.views.forEach((v, i) => {
    const f = h("div", { class: "clip-feld", "data-vi": String(i), "data-ansicht": v.id }, h("span", { class: "clip-vtag", "aria-hidden": "true" }, ansichtTitel(v).toUpperCase()));
    const s = neuesSvg();
    f.append(s);
    el.append(f);
    felder.push(f);
    svgs.push(s);
  });
  const b: Doppelbuehne = {
    el,
    felder,
    svgs,
    letztes: null,
    layout(o = {}) {
      const breite = el.clientWidth || el.parentElement?.clientWidth || 340;
      const l = berechneBuehne({
        ansichten: daten.pose.views.map((v) => ({ id: v.id, breite: v.viewbox[2], hoehe: v.viewbox[3] })),
        markerAnsichten: o.marker ?? [],
        breite,
        nurIndex: o.nur ?? null,
      });
      el.dataset["modus"] = l.modus;
      felder.forEach((f, i) => {
        const fl = l.felder.find((x) => x.index === i);
        f.hidden = !fl;
        const sv = svgs[i];
        if (!fl || !sv) return;
        f.style.order = String(fl.reihenfolge);
        f.style.flex = fl.flex !== null ? `${fl.flex} 1 0` : "none";
        f.classList.toggle("clip-hoch", fl.maxHoehe !== null);
        sv.style.maxHeight = fl.maxHoehe !== null ? `${fl.maxHoehe}px` : "";
      });
      b.letztes = l;
      return l;
    },
  };
  return b;
}

function beiBreite(el: HTMLElement, f: () => void): void {
  if (typeof ResizeObserver === "undefined") return;
  let letzte = -1;
  new ResizeObserver(() => {
    const w = Math.round(el.getBoundingClientRect().width);
    if (w !== letzte) {
      letzte = w;
      f();
    }
  }).observe(el);
}

// ------------------------------------------------------------------ Phasenstreifen („Bewegung reduzieren“)
interface StreifenVariante {
  fehler: FehlerDef | null;
  anpassung: AnpassungDef | null;
}
function phasenStreifen(daten: ClipDaten, p: Player, v: StreifenVariante, breite: number): HTMLElement {
  const wurzel = h("div", { class: "clip-streifen", role: "list", "aria-label": t("clip.streifen") });
  const zelle = Math.max(80, (breite - 6) / 2 - 8);
  p.track.kf.forEach((k, i) => {
    if (daten.pose.isometric && i > 0) return;
    const ph = daten.pose.phasen[k.name] ?? { titel: k.name, sr: "" };
    daten.pose.views.forEach((ansicht, vi) => {
      const minR = 12 / (zelle / ansicht.viewbox[2]);
      const bild = h("div", { class: "clip-streifen-bild" });
      bild.innerHTML = phasenBild(p, vi, i, { fehler: v.fehler, anpassung: v.anpassung, pfeil: true, minR }); // eigener Inhalt aus dem Paket
      wurzel.append(
        h(
          "figure",
          { class: "clip-streifen-feld", role: "listitem" },
          bild,
          h("figcaption", {}, h("b", {}, t("clip.streifenBild", { n: i + 1, phase: ph.titel, ansicht: ansichtKurz(ansicht) })), vi === 0 ? ph.sr : ""),
        ),
      );
    });
  });
  return wurzel;
}

// ------------------------------------------------------------------ Platzhalter „Animation folgt“
/** Dezenter Hinweis statt leerem Kasten (Übungen ohne Animation). */
export function animationFolgt(id = ""): HTMLElement {
  // Eigene Übungen (own-) bekommen nie eine Animation: nicht „folgt“ versprechen
  return h("p", { class: "clip-folgt caption" }, icon("info", 16), t(id.startsWith("own-") ? "clip.keine" : "clip.folgt"));
}

// ------------------------------------------------------------------ Liste B
export interface ListeBOptionen {
  /** Titelzeile + Untertitel der Karte */
  name: string;
  untertitel: string;
  /** `null` = keine Animation (Platzhalter, kein Fehler) */
  pose: Pose | null;
  id: string;
  muskeln: Muskeln;
  namen: MuskelNamen;
  kartenSvg: string;
}

/**
 * Listenzeile (Variante B): Hauptbühne (Ansicht 1) + zweite Ansicht als eigenes Feld (68 % der Spaltenbreite, keine
 * Überlappung, Antippen tauscht) neben der Muskelkarte mit Legende. Ohne Animation: Muskelkarte + „Animation folgt“.
 */
export function clipListeB(o: ListeBOptionen): HTMLElement {
  const karte = h("div", { class: "clip-b karte", "data-uebung": o.id }, h("h3", { class: "clip-b-titel" }, o.name), h("p", { class: "caption clip-b-unter" }, o.untertitel));
  const info = h("div", { class: "clip-b-info" }, muskelKarte({ svgText: o.kartenSvg, muskeln: o.muskeln, namen: o.namen }));
  if (!o.pose) {
    karte.classList.add("clip-b-ohne");
    karte.append(h("div", { class: "clip-b-zeile" }, info), animationFolgt(o.id));
    return karte;
  }
  const daten: ClipDaten = { id: o.id, name: o.name, pose: o.pose, muskeln: o.muskeln };
  const [v0, v1] = o.pose.views;
  const haupt = h("div", { class: "clip-haupt", role: "button", tabindex: "0" }, h("span", { class: "clip-vtag", "aria-hidden": "true" }, ""), h("span", { class: "clip-wdh caption", "aria-hidden": "true" }), h("span", { class: "clip-play", "aria-hidden": "true" }, icon("play", 20)));
  const zweit = v1 ? h("div", { class: "clip-zweit", role: "button", tabindex: "0" }, h("span", { class: "clip-vtag", "aria-hidden": "true" }, "")) : null;
  const spalte = h("div", { class: "clip-b-spalte" }, haupt);
  if (zweit) spalte.append(zweit);
  const streifenPlatz = h("div", { class: "clip-streifen-platz" });
  const zeile = h("div", { class: "clip-b-zeile" }, spalte, info);
  karte.append(zeile, streifenPlatz, srBeschreibung(daten));

  const svgA = neuesSvg();
  const svgB = v1 ? neuesSvg() : null;
  haupt.append(svgA);
  if (zweit && svgB) zweit.append(svgB);
  const p = baueSpieler(daten, svgB ? [svgA, svgB] : [svgA], MAX_WDH_LISTE);
  let getauscht = false;
  const tags = (): void => {
    const a = haupt.querySelector(".clip-vtag");
    const b = zweit?.querySelector(".clip-vtag");
    if (a && v0) a.textContent = ansichtKurz(getauscht && v1 ? v1 : v0).toUpperCase();
    if (b && v0 && v1) b.textContent = ansichtKurz(getauscht ? v0 : v1).toUpperCase();
    haupt.setAttribute("aria-label", t("clip.buehne", { name: o.name, ansichten: ansichtenText(o.pose as Pose) }));
    zweit?.setAttribute("aria-label", t("clip.zweiteAnsicht", { ansicht: ansichtKurz(getauscht ? (v0 as AnsichtDef) : (v1 as AnsichtDef)) }));
  };
  const tausche = (): void => {
    if (!svgB) return;
    getauscht = !getauscht;
    haupt.insertBefore(getauscht ? svgB : svgA, haupt.querySelector(".clip-vtag"));
    zweit?.insertBefore(getauscht ? svgA : svgB, zweit.querySelector(".clip-vtag"));
    tags();
    p.render();
  };
  if (zweit) aufTipp(zweit, tausche);
  tags();

  let reduziert = bewegungReduziert();
  const modus = (): void => {
    reduziert = bewegungReduziert();
    karte.classList.toggle("clip-reduziert", reduziert);
    haupt.setAttribute("aria-label", t(reduziert ? "clip.buehneReduziert" : "clip.buehne", { name: o.name, ansichten: ansichtenText(o.pose as Pose) }));
    haupt.removeAttribute("aria-pressed");
    if (reduziert) {
      p.stop();
      streifenPlatz.replaceChildren();
    } else {
      streifenPlatz.replaceChildren();
    }
  };
  const streifenUmschalten = (): void => {
    if (streifenPlatz.firstChild) streifenPlatz.replaceChildren();
    else streifenPlatz.append(phasenStreifen(daten, p, { fehler: null, anpassung: null }, karte.clientWidth - 32));
  };
  aufTipp(haupt, () => {
    if (reduziert) {
      streifenUmschalten();
      return;
    }
    p.toggle();
    sage(t(p.playing ? "clip.laeuft" : "clip.pausiert", { name: o.name }));
  });
  p.on("tick", (s) => {
    haupt.classList.toggle("clip-laeuft", s.playing);
    const w = haupt.querySelector(".clip-wdh");
    if (w) w.textContent = s.playing ? `${Math.min(p.reps + 1, MAX_WDH_LISTE)}/${MAX_WDH_LISTE}` : "";
  });
  lebenszyklus(karte, p, { beiDarstellung: modus });
  modus();
  beiBreite(haupt, () => p.render());
  return karte;
}

// ------------------------------------------------------------------ gemeinsamer Bühnenblock (Karte A + Detail)
interface BlockOptionen {
  daten: ClipDaten;
  maxSekunden?: number;
}
interface Block {
  buehne: Doppelbuehne;
  p: Player;
  phase: HTMLElement;
  caption: HTMLElement;
  streifen: HTMLElement;
  laeuft(): boolean;
  umschalten(): void;
  reduziert(): boolean;
}

/** Wischen über die Bühne = spulen (waagerecht; senkrechtes Scrollen bleibt frei). Gibt zurück, ob zuletzt gewischt wurde. */
function wischen(el: HTMLElement, p: Player): { gewischt(): boolean; zuruecksetzen(): void } {
  let startX: number | null = null;
  let startT = 0;
  let hat = false;
  el.addEventListener("pointerdown", (e) => {
    startX = e.clientX;
    startT = p.t;
    hat = false;
  });
  el.addEventListener("pointermove", (e) => {
    if (startX === null || Math.abs(e.clientX - startX) < 12) return;
    hat = true;
    p.pause();
    p.seek(startT + ((e.clientX - startX) / Math.max(1, el.clientWidth)) * p.tl.total);
  });
  const ende = (): void => {
    startX = null;
  };
  el.addEventListener("pointerup", ende);
  el.addEventListener("pointercancel", ende);
  return { gewischt: () => hat, zuruecksetzen: () => (hat = false) };
}

function baueBlock(o: BlockOptionen, wurzel: HTMLElement): Block {
  const buehne = doppelbuehne(o.daten);
  buehne.el.classList.add("clip-flaeche");
  buehne.el.setAttribute("role", "button");
  buehne.el.tabIndex = 0;
  buehne.el.setAttribute("aria-label", t("clip.buehne", { name: o.daten.name, ansichten: ansichtenText(o.daten.pose) }));
  const p = baueSpieler(o.daten, buehne.svgs, 0);
  const phase = h("p", { class: "clip-phase" });
  const caption = h("p", { class: "clip-caption", "aria-live": "off" });
  const streifen = h("div", { class: "clip-streifen-platz" });
  const w = wischen(buehne.el, p);
  const umschalten = (): void => {
    if (w.gewischt()) {
      w.zuruecksetzen();
      return;
    }
    if (bewegungReduziert()) return;
    p.toggle();
    sage(t(p.playing ? "clip.laeuft" : "clip.pausiert", { name: o.daten.name }));
  };
  aufTipp(buehne.el, umschalten);
  let zuletzt = "";
  p.on("tick", (s) => {
    const txt = `${phaseText(o.daten.pose, s)}`;
    const zeit = t("clip.zeit", { t: zahl(s.t), gesamt: zahl(s.total) });
    const neu = `${txt}|${zeit}`;
    if (neu === zuletzt) return;
    zuletzt = neu;
    phase.replaceChildren(txt, " ", h("small", {}, zeit));
  });
  lebenszyklus(wurzel, p, {
    maxSekunden: o.maxSekunden ?? MAX_SEKUNDEN,
    beiCue: (text) => {
      caption.replaceChildren(icon("lautsprecher", 16), text);
    },
  });
  p.on("stop", () => caption.replaceChildren());
  return { buehne, p, phase, caption, streifen, laeuft: () => p.playing, umschalten, reduziert: bewegungReduziert };
}

// ------------------------------------------------------------------ Karte A („Heute dran“)
export interface KarteAOptionen {
  daten: ClipDaten;
}
/** Bühnenblock der Karte „Heute dran“: Doppelbühne, Play, Phase, einklappbar. Satztabelle liefert WP10c darunter. */
export function clipKarteA(o: KarteAOptionen): HTMLElement {
  const wurzel = h("section", { class: "clip-karte", "data-uebung": o.daten.id });
  const b = baueBlock({ daten: o.daten }, wurzel);
  let eingeklappt = false;
  const knopf = button({ label: t("clip.einklappen"), art: "ghost", onClick: () => umklappen() });
  knopf.classList.add("clip-einklappen");
  const play = playKnopf(() => b.umschalten());
  setzePlayKnopf(play, false);
  const koerper = h("div", { class: "clip-koerper" }, b.buehne.el, h("div", { class: "clip-steuer" }, play, b.phase), b.caption, srBeschreibung(o.daten));
  const umklappen = (): void => {
    eingeklappt = !eingeklappt;
    koerper.hidden = eingeklappt;
    if (eingeklappt) b.p.stop();
    knopf.replaceChildren(t(eingeklappt ? "clip.ausklappen" : "clip.einklappen"));
    knopf.setAttribute("aria-expanded", String(!eingeklappt));
  };
  knopf.setAttribute("aria-expanded", "true");
  wurzel.append(knopf, koerper, b.streifen);
  const zeichne = (): void => {
    const red = bewegungReduziert();
    b.buehne.el.hidden = red;
    play.hidden = red;
    b.phase.hidden = red;
    b.streifen.replaceChildren(...(red ? [phasenStreifen(o.daten, b.p, { fehler: null, anpassung: null }, wurzel.clientWidth - 32)] : []));
    if (!red) b.buehne.layout();
  };
  b.p.on("tick", (s) => setzePlayKnopf(play, s.playing));
  beobachteDarstellung(() => (wurzel.isConnected ? zeichne() : undefined));
  beiBreite(wurzel, () => {
    zeichne();
    b.p.render();
  });
  zeichne();
  return wurzel;
}

// ------------------------------------------------------------------ Detail
export interface DetailOptionen {
  daten: ClipDaten;
  /** Beschwerden-Anpassung oder Fehler vorauswählen (z. B. aus „Anpassung nutzen“) */
  anfang?: { art: "fehler" | "anpassung"; id: string } | null;
  /** Namen/Karte für die eingebettete Muskelkarte (optional: ohne → keine Karte) */
  muskelnamen?: MuskelNamen;
  kartenSvg?: string;
}

let zeitlupe: "1" | "0.5" | "0.25" = "1";

/**
 * Detailbühne: Umschalter Beide/Ansicht 1/Ansicht 2, Zeitlupe, Phasen-Schritte, Wischen/Regler, Fehler- und
 * Anpassungs-Schalter, Sprach-Coaching. „Bewegung reduzieren“: Phasenstreifen statt Bühne.
 */
export function clipDetail(o: DetailOptionen): HTMLElement {
  const { daten } = o;
  const pose = daten.pose;
  const wurzel = h("section", { class: "clip-detail", "data-uebung": daten.id });
  const b = baueBlock({ daten }, wurzel);
  const p = b.p;
  let variante: { art: "fehler" | "anpassung"; id: string } | null = o.anfang ?? null;
  let nur: number | null = null;

  const fehler = (): FehlerDef | null => (variante?.art === "fehler" ? (pose.fehler.find((f) => f.id === variante?.id) ?? null) : null);
  const anpassung = (): AnpassungDef | null => (variante?.art === "anpassung" ? (pose.anpassungen.find((a) => a.id === variante?.id) ?? null) : null);

  // Ansicht-Umschalter
  const ansichtSeg =
    pose.views.length > 1
      ? segment<string>({
          label: t("clip.ansichtGruppe"),
          wert: "beide",
          optionen: [{ wert: "beide", label: t("clip.ansichtBeide") }, ...pose.views.map((v, i) => ({ wert: String(i), label: ansichtKurz(v) }))],
          onChange: (w) => {
            nur = w === "beide" ? null : Number(w);
            wende();
          },
        })
      : null;

  // Steuerung
  const play = playKnopf(() => b.umschalten());
  setzePlayKnopf(play, false);
  const zurueck = iconKnopf("zurueck", t("clip.phaseZurueck"), () => schritt(-1));
  const vor = iconKnopf("vor", t("clip.phaseVor"), () => schritt(1));
  const schritt = (d: 1 | -1): void => {
    const n = p.step(d);
    sage(pose.phasen[n]?.sr ?? n);
  };
  const tempo = segment<string>({
    label: t("clip.geschwindigkeit"),
    wert: zeitlupe,
    optionen: [
      { wert: "1", label: t("clip.zeitlupe1") },
      { wert: "0.5", label: t("clip.zeitlupe2") },
      { wert: "0.25", label: t("clip.zeitlupe4") },
    ],
    onChange: (w) => {
      zeitlupe = w as typeof zeitlupe;
      p.setSpeed(Number(w));
    },
  });
  p.setSpeed(Number(zeitlupe));

  // Regler + Phasenmarken
  const regler = h("input", { type: "range", class: "clip-regler", min: "0", max: String(p.tl.total), step: "0.01", value: "0", "aria-label": t("clip.spulen") });
  const marken = h("div", { class: "clip-marken", "aria-hidden": "true" });
  const reglerBox = h("div", { class: "clip-spulen" }, regler, marken);
  regler.addEventListener("input", () => {
    const wert = Number(regler.value); // vor pause(): deren Render setzt den Regler sonst zurück
    p.pause();
    p.seek(wert);
  });
  const markenBauen = (): void => {
    regler.max = String(p.tl.total);
    marken.replaceChildren();
    const mk = p.phaseMarks();
    mk.forEach((m, i) => {
      const titel = pose.phasen[m.name]?.titel ?? m.name;
      const s = h("span", { class: "clip-marke", "data-nr": String(i + 1), style: `left:${((100 * m.t) / p.tl.total).toFixed(2)}%;--p:${((100 * m.t) / p.tl.total).toFixed(2)}%` }, titel);
      marken.append(s);
    });
    // zu dichte Beschriftungen auf Ziffern verkürzen (nie überlappen)
    window.requestAnimationFrame(() => {
      const els = Array.from(marken.children) as HTMLElement[];
      let rechts = -Infinity;
      els.forEach((e, i) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0) return;
        if (r.left < rechts + 4) {
          e.textContent = String(i + 1);
          e.classList.add("clip-marke-kurz");
          const r2 = e.getBoundingClientRect();
          rechts = Math.max(rechts, r2.right);
        } else rechts = r.right;
      });
    });
  };
  p.on("tick", (s) => {
    setzePlayKnopf(play, s.playing);
    if (document.activeElement !== regler) regler.value = String(s.t);
    regler.setAttribute("aria-valuetext", `${phaseText(pose, s)}, ${t("clip.zeit", { t: zahl(s.t), gesamt: zahl(s.total) })}`);
  });

  // Fehler / Anpassungen
  const schalter = h("div", { class: "clip-varianten reihe", role: "group", "aria-label": t("clip.varianten") });
  const infoBox = h("div", { class: "clip-info" });
  const coach = chip({ label: t("clip.coaching"), ausgewaehlt: coachingAktiv(), onChange: (an) => setzeCoaching(an) });
  coach.classList.add("clip-coaching");
  const waehle = (art: "fehler" | "anpassung", id: string, an: boolean): void => {
    variante = an ? { art, id } : null;
    schalterBauen(`${art}:${id}`);
    wende();
  };
  const schalterBauen = (fokusKey?: string): void => {
    schalter.replaceChildren();
    let fokus: HTMLElement | null = null;
    pose.fehler.forEach((f) => {
      const c = chip({ label: t("clip.fehlerChip", { titel: f.titel }), ausgewaehlt: variante?.art === "fehler" && variante.id === f.id, onChange: (an) => waehle("fehler", f.id, an) });
      c.classList.add("clip-chip-fehler");
      c.dataset["variante"] = `fehler:${f.id}`;
      if (fokusKey === `fehler:${f.id}`) fokus = c;
      schalter.append(c);
    });
    pose.anpassungen.forEach((a) => {
      const c = chip({ label: t("clip.anpassungChip", { titel: a.titel }), ausgewaehlt: variante?.art === "anpassung" && variante.id === a.id, onChange: (an) => waehle("anpassung", a.id, an) });
      c.classList.add("clip-chip-anpassung");
      c.dataset["variante"] = `anpassung:${a.id}`;
      if (fokusKey === `anpassung:${a.id}`) fokus = c;
      schalter.append(c);
    });
    (fokus as HTMLElement | null)?.focus();
  };

  const kopf = h("div", { class: "clip-kopf" });
  if (ansichtSeg) kopf.append(ansichtSeg);
  const steuer = h("div", { class: "clip-steuer" }, play, zurueck, vor);
  const tempoZeile = h("div", { class: "clip-tempo" }, tempo);
  const spielBereich = h("div", { class: "clip-spielbereich" }, b.phase, b.caption, reglerBox, steuer, tempoZeile, coach);
  wurzel.append(kopf, b.buehne.el, b.streifen, spielBereich, srBeschreibung(daten));
  if (pose.fehler.length || pose.anpassungen.length) wurzel.append(schalter);
  wurzel.append(infoBox);

  const infoZeichnen = (): void => {
    const f = fehler();
    const a = anpassung();
    infoBox.replaceChildren();
    if (f) {
      infoBox.append(
        h("div", { class: "clip-box clip-box-fehler", role: "note" }, icon("vorsicht", 24), h("div", {}, h("strong", {}, t("clip.fehlerTitel", { titel: f.titel })), h("p", {}, f.text), h("p", { class: "caption" }, t("clip.fehlerMarkerHinweis")))),
      );
    } else if (a) {
      infoBox.append(
        h("div", { class: "clip-box clip-box-anpassung", role: "note" }, icon("haken", 24), h("div", {}, h("strong", {}, t("clip.anpassungTitel", { titel: a.titel })), a.text ? h("p", {}, a.text) : null, a.marke ? h("p", { class: "caption" }, t("clip.markeHinweis")) : null)),
      );
    }
  };

  const wende = (): void => {
    const f = fehler();
    const a = anpassung();
    p.setTrack(f ? `fehler:${f.id}` : a ? `anpassung:${a.id}` : "basis");
    markenBauen();
    const red = bewegungReduziert();
    b.buehne.el.hidden = red;
    spielBereich.hidden = red;
    if (ansichtSeg) ansichtSeg.hidden = red;
    b.buehne.el.classList.toggle("clip-rahmen-fehler", !!f);
    b.buehne.el.classList.toggle("clip-rahmen-ok", !!a);
    layoutNeu();
    infoZeichnen();
  };
  /** Layout (Opus R5 §5b) neu berechnen, Streifen neu bauen, Marker-Größe über Render neu bestimmen */
  const layoutNeu = (): void => {
    const f = fehler();
    const a = anpassung();
    const red = bewegungReduziert();
    if (red) {
      b.streifen.replaceChildren(phasenStreifen(daten, p, { fehler: f, anpassung: a }, wurzel.clientWidth - 32));
      return;
    }
    b.streifen.replaceChildren();
    b.buehne.layout({ marker: f ? (f.marker.views ?? pose.views.map((v) => v.id)) : null, nur });
    p.render();
  };

  beobachteDarstellung(() => (wurzel.isConnected ? wende() : undefined));
  beiBreite(wurzel, layoutNeu);
  schalterBauen();
  wende();
  if (o.muskelnamen && o.kartenSvg) {
    const k = h("section", { class: "karte clip-muskeln" }, h("h3", {}, t("muskel.karte")), muskelKarte({ svgText: o.kartenSvg, muskeln: daten.muskeln, namen: o.muskelnamen }));
    return h("div", { class: "clip-detail-seite" }, wurzel, k);
  }
  return wurzel;
}

/** Detail einer Übung mit oder ohne Animation: ohne Pose nur Muskelkarte + „Animation folgt“ (kein Fehler, kein leerer Kasten). */
export function uebungsClipDetail(o: {
  id: string;
  name: string;
  pose: Pose | null;
  muskeln: Muskeln;
  namen: MuskelNamen;
  kartenSvg: string;
  anfang?: DetailOptionen["anfang"];
}): HTMLElement {
  if (o.pose) return clipDetail({ daten: { id: o.id, name: o.name, pose: o.pose, muskeln: o.muskeln }, anfang: o.anfang ?? null, muskelnamen: o.namen, kartenSvg: o.kartenSvg });
  return h(
    "div",
    { class: "clip-detail-seite clip-ohne", "data-uebung": o.id },
    animationFolgt(o.id),
    h("section", { class: "karte clip-muskeln" }, h("h3", {}, t("muskel.karte")), muskelKarte({ svgText: o.kartenSvg, muskeln: o.muskeln, namen: o.namen })),
  );
}
