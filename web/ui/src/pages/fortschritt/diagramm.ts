// Diagramme als eigenes SVG (keine Bibliothek), barrierefrei: Titel + Beschreibung (role="img"), sichtbare Kurzaussage
// und die Daten als Tabelle (einklappbar, wird erst beim Öffnen gebaut). Farben nur über Tokens (Hell/Dunkel).
import { h, neueId } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";

const NS = "http://www.w3.org/2000/svg";
type A = Record<string, string | number>;
function sv<K extends keyof SVGElementTagNameMap>(tag: K, attrs: A = {}, ...kinder: (Node | string)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const k of kinder) el.append(k);
  return el;
}

export interface Punkt {
  /** Tage seit Epoche (ganzzahlig) oder beliebige aufsteigende Zahl */
  x: number;
  y: number;
  xText: string;
  yText: string;
  /** hervorgehobener Punkt (z. B. PR) */
  marke?: boolean;
}

export interface Tabelle {
  spalten: string[];
  zeilen: string[][];
  beschriftung: string;
}

/** Rundet Achsenwerte auf „schöne“ Grenzen (1/2/5 · 10^n). */
export function schoeneAchse(min: number, max: number, ticks = 3): { min: number; max: number; schritt: number } {
  if (!(max > min)) {
    const m = Math.abs(min) || 1;
    min -= m * 0.1;
    max += m * 0.1;
  }
  const roh = (max - min) / ticks;
  const pot = Math.pow(10, Math.floor(Math.log10(roh)));
  const f = roh / pot;
  const schritt = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pot;
  return { min: Math.floor(min / schritt) * schritt, max: Math.ceil(max / schritt) * schritt, schritt };
}

const schriftPx = (): number => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) * 0.75;

/** Fasst viele Punkte auf höchstens `max` zusammen (Mittel oder Maximum je Gruppe, Marke bleibt erhalten). */
export function verdichte(p: Punkt[], max: number, art: "mittel" | "max" = "mittel"): Punkt[] {
  if (p.length <= max) return p;
  const out: Punkt[] = [];
  const n = p.length;
  for (let i = 0; i < max; i++) {
    const von = Math.floor((i * n) / max);
    const bis = Math.max(von + 1, Math.floor(((i + 1) * n) / max));
    const g = p.slice(von, bis);
    const letzter = g[g.length - 1]!;
    const y = art === "max" ? Math.max(...g.map((q) => q.y)) : g.reduce((a, q) => a + q.y, 0) / g.length;
    const bester = g.find((q) => q.y === y) ?? letzter;
    out.push({ x: letzter.x, y, xText: letzter.xText, yText: art === "max" ? bester.yText : letzter.yText, marke: g.some((q) => q.marke) });
  }
  return out;
}

function huelle(titel: string, beschreibung: string, kurz: string, tab: Tabelle | null, zeichne: (w: number) => SVGSVGElement, art: string): HTMLElement {
  const titelId = neueId("dg-t");
  const behaelter = h("div", { class: "dg-flaeche" });
  const fig = h("figure", { class: "diagramm", "data-diagramm": art }, behaelter, kurz ? h("figcaption", { class: "caption dg-kurz" }, kurz) : null);
  let breite = 0;
  const neu = (): void => {
    const w = Math.max(240, Math.floor(behaelter.clientWidth) || 300);
    if (w === breite && behaelter.firstChild) return;
    breite = w;
    const svg = zeichne(w);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-labelledby", titelId);
    svg.prepend(sv("title", { id: titelId }, `${titel}. ${beschreibung}`));
    behaelter.replaceChildren(svg);
  };
  neu();
  if (typeof ResizeObserver !== "undefined") {
    let rahmen = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(rahmen);
      rahmen = requestAnimationFrame(neu);
    }).observe(behaelter);
  }
  if (tab) {
    const d = h("details", { class: "dg-tabelle" }, h("summary", {}, t("fp.tabelle.zeigen")));
    d.addEventListener("toggle", () => {
      if (!d.open || d.querySelector("table")) return;
      const tb = h("table", { class: "tabelle" }, h("caption", { class: "caption" }, tab.beschriftung));
      tb.append(h("thead", {}, h("tr", {}, ...tab.spalten.map((s) => h("th", { scope: "col" }, s)))));
      const body = h("tbody", {});
      for (const z of tab.zeilen) body.append(h("tr", {}, ...z.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", {}, c)))));
      tb.append(body);
      d.append(h("div", { class: "tabelle-rahmen", tabindex: 0, role: "region", "aria-label": tab.beschriftung }, tb));
    });
    fig.append(d);
  }
  return fig;
}

export interface LinienOptionen {
  titel: string;
  beschreibung: string;
  /** sichtbare Kurzaussage unter dem Diagramm */
  kurz?: string;
  punkte: Punkt[];
  yFormat: (v: number, schritt: number) => string;
  tabelle: Tabelle | null;
  /** erläutert die hervorgehobenen Punkte (Legende) */
  markeText?: string;
  hoehe?: number;
}

/** Liniendiagramm: 3 Hilfslinien, Start-/Endbeschriftung der Zeitachse, Punkte (≤ 40) bzw. nur Marken, Marke = Ring + gefüllter Punkt. */
export function liniendiagramm(o: LinienOptionen): HTMLElement {
  const p = o.punkte;
  const zeichne = (w: number): SVGSVGElement => {
    const fs = schriftPx();
    const hh = o.hoehe ?? 190;
    const ys = p.map((q) => q.y);
    const ach = schoeneAchse(Math.min(...ys), Math.max(...ys));
    const ticks: number[] = [];
    for (let v = ach.min; v <= ach.max + 1e-9; v += ach.schritt) ticks.push(v);
    const labels = ticks.map((v) => o.yFormat(v, ach.schritt));
    const links = Math.ceil(Math.max(...labels.map((l) => l.length)) * fs * 0.6) + 10;
    const rechts = 12, oben = 12, unten = fs + 14;
    const bw = w - links - rechts, bh = hh - oben - unten;
    const x0 = p[0]!.x, x1 = p[p.length - 1]!.x;
    const px = (x: number): number => links + (x1 === x0 ? bw / 2 : ((x - x0) / (x1 - x0)) * bw);
    const py = (y: number): number => oben + bh - ((y - ach.min) / (ach.max - ach.min)) * bh;
    const svg = sv("svg", { class: "dg-svg", viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, focusable: "false" });
    for (const v of ticks) {
      svg.append(sv("line", { class: "dg-gitter", x1: links, x2: links + bw, y1: py(v), y2: py(v) }));
      svg.append(sv("text", { class: "dg-text", x: links - 6, y: py(v) + fs * 0.35, "text-anchor": "end" }, o.yFormat(v, ach.schritt)));
    }
    svg.append(sv("text", { class: "dg-text", x: links, y: hh - 4, "text-anchor": "start" }, p[0]!.xText));
    if (p.length > 1) svg.append(sv("text", { class: "dg-text", x: links + bw, y: hh - 4, "text-anchor": "end" }, p[p.length - 1]!.xText));
    if (p.length > 1) svg.append(sv("path", { class: "dg-linie", d: p.map((q, i) => `${i ? "L" : "M"}${px(q.x).toFixed(1)} ${py(q.y).toFixed(1)}`).join("") }));
    const viele = p.length > 40;
    for (const q of p) {
      if (q.marke) {
        svg.append(sv("circle", { class: "dg-marke-ring", cx: px(q.x).toFixed(1), cy: py(q.y).toFixed(1), r: 7 }));
        svg.append(sv("circle", { class: "dg-marke", cx: px(q.x).toFixed(1), cy: py(q.y).toFixed(1), r: 4 }));
      } else if (!viele || p.length === 1) svg.append(sv("circle", { class: "dg-punkt", cx: px(q.x).toFixed(1), cy: py(q.y).toFixed(1), r: 3 }));
    }
    return svg;
  };
  const f = huelle(o.titel, o.beschreibung, o.kurz ?? "", o.tabelle, zeichne, "linie");
  if (o.markeText && p.some((q) => q.marke)) f.querySelector(".dg-kurz")?.after(h("p", { class: "caption dg-legende" }, h("span", { class: "dg-legende-punkt", "aria-hidden": "true" }), o.markeText));
  return f;
}

export interface BalkenWert { label: string; kurz: string; wert: number; text: string; hervor?: boolean }
export interface BalkenOptionen {
  titel: string;
  beschreibung: string;
  kurz?: string;
  werte: BalkenWert[];
  tabelle: Tabelle | null;
  hoehe?: number;
}

/** Säulendiagramm (Wochenwerte): Wert über der Säule, wenn Platz; sonst nur in der Tabelle. Hervorgehoben = laufende Woche. */
export function balkendiagramm(o: BalkenOptionen): HTMLElement {
  const zeichne = (w: number): SVGSVGElement => {
    const fs = schriftPx();
    const hh = o.hoehe ?? 170;
    const oben = fs + 8, unten = fs + 12, rand = 6;
    const bh = hh - oben - unten;
    const max = Math.max(1, ...o.werte.map((v) => v.wert));
    const n = o.werte.length;
    const platz = (w - 2 * rand) / n;
    const bw = Math.max(4, platz * 0.62);
    const svg = sv("svg", { class: "dg-svg", viewBox: `0 0 ${w} ${hh}`, width: w, height: hh, focusable: "false" });
    svg.append(sv("line", { class: "dg-gitter", x1: rand, x2: w - rand, y1: oben + bh, y2: oben + bh }));
    const labelBreite = Math.max(...o.werte.map((v) => v.text.length)) * fs * 0.62;
    const zeigeWerte = platz >= labelBreite + 2;
    o.werte.forEach((v, i) => {
      const x = rand + platz * i + (platz - bw) / 2;
      const hoehe = (v.wert / max) * bh;
      svg.append(sv("rect", { class: v.hervor ? "dg-balken dg-balken-jetzt" : "dg-balken", x: x.toFixed(1), y: (oben + bh - hoehe).toFixed(1), width: bw.toFixed(1), height: Math.max(v.wert > 0 ? 2 : 0, hoehe).toFixed(1), rx: 2 }));
      if (zeigeWerte && v.wert > 0) svg.append(sv("text", { class: "dg-text dg-wert", x: (x + bw / 2).toFixed(1), y: (oben + bh - hoehe - 4).toFixed(1), "text-anchor": "middle" }, v.text));
    });
    // Zeitachse: nur Anfang, Mitte, Ende beschriften (mehr passt bei großer Schrift nicht)
    const idx = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : n === 2 ? [0, 1] : [0];
    for (const i of idx) {
      const anker = i === 0 ? "start" : i === n - 1 ? "end" : "middle";
      const x = anker === "start" ? rand : anker === "end" ? w - rand : rand + platz * i + platz / 2;
      svg.append(sv("text", { class: "dg-text", x: x.toFixed(1), y: hh - 4, "text-anchor": anker }, o.werte[i]!.kurz));
    }
    return svg;
  };
  return huelle(o.titel, o.beschreibung, o.kurz ?? "", o.tabelle, zeichne, "balken");
}

/** Waagrechter Balken mit Zielband (z. B. 10–20 Sätze), rein dekorativ: der Wert steht im Text daneben. */
export function zielBalken(wert: number, max: number, band: { min: number; max: number }, klasse: string): SVGSVGElement {
  const b = 100;
  const p = (v: number): number => Math.min(b, (v / max) * b);
  const svg = sv("svg", { class: `ziel-balken ${klasse}`, viewBox: `0 0 ${b} 8`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
  svg.append(sv("rect", { class: "zb-spur", x: 0, y: 0, width: b, height: 8, rx: 4 }));
  svg.append(sv("rect", { class: "zb-band", x: p(band.min), y: 0, width: Math.max(0, p(band.max) - p(band.min)), height: 8 }));
  if (wert > 0) svg.append(sv("rect", { class: "zb-wert", x: 0, y: 1.5, width: Math.max(2, p(wert)), height: 5, rx: 2.5 }));
  return svg;
}
