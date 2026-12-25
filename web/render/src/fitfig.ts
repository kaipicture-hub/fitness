/**
 * TS-Einbindung von render/runtime/fitfig.js (UMD, bleibt unverändert die einzige Animations-Implementierung).
 * Der Import hat nur Seiteneffekt (hängt `FitFig` an `window`); hier stehen Typen und eine typisierte Hülle.
 */
import "../../../render/runtime/fitfig.js";
import { zeichenMuskeln } from "./muskeln.ts";

// ------------------------------------------------------------------ Datentypen der Posen-Dateien (Inhaltspaket posen/<id>.json)
export interface AnsichtDef {
  id: string;
  cam: string;
  titel: string;
  kurz?: string;
  viewbox: [number, number, number, number];
  yaw?: number;
  pitch?: number;
}
export interface MarkerDef {
  point: string;
  r?: number;
  views?: string[];
  kf?: string[];
}
export interface FehlerDef {
  id: string;
  titel: string;
  text: string;
  marker: MarkerDef;
}
export interface AnpassungDef {
  id: string;
  titel: string;
  text?: string;
  marke?: { point: string; kf: string };
}
export interface PhaseText {
  titel: string;
  sr: string;
}
export interface CueDef {
  phase: string;
  offset?: number;
  text: string;
  wdh?: "erste" | "jede";
}
export interface Spur {
  kf: { name: string; hold: number }[];
  trans: { von: string; nach: string; dauer: number; ease: string; s: number[][] }[];
  props?: unknown[];
}
export interface Pose {
  id: string;
  version: number;
  views: AnsichtDef[];
  end_keyframe: string;
  isometric: boolean;
  phasen: Record<string, PhaseText>;
  cues: CueDef[];
  pfeile?: { von: string; nach: string; views?: string[] }[];
  spuren: Record<string, Spur>;
  fehler: FehlerDef[];
  anpassungen: AnpassungDef[];
  hands?: Record<string, string>;
}
export interface Muskeln {
  primary: string[];
  secondary: string[];
  art?: "kraft" | "dehnung" | "stabilisation" | "cardio";
  /** Nur Dehnung: Nebenmuskeln, die mitgedehnt werden (Teilmenge von secondary) */
  gedehnt?: string[];
}
export interface FitFigAssets {
  sprites: Record<string, unknown>;
  colors: Record<string, string>;
  [k: string]: unknown;
}

// ------------------------------------------------------------------ Player
export interface PlayerStatus {
  params: number[];
  phase: string;
  kf: number;
  u: number;
  moving: boolean;
  trans?: number;
  t: number;
  total: number;
  playing: boolean;
  track: string;
  speed: number;
}
export interface PlayerOptionen {
  theme?: "light" | "dark";
  muscles?: Muskeln;
  maxReps?: number;
  ghost?: boolean;
  arrows?: boolean;
}
export interface RenderTeile {
  floor: string;
  under: string;
  ghost: string;
  main: string;
  over: string;
}
export interface Player {
  ex: Pose;
  theme: "light" | "dark";
  prefix: string;
  playing: boolean;
  reps: number;
  t: number;
  coaching: boolean;
  trackLabel: string;
  tl: { total: number };
  track: Spur;
  on(ev: "tick", fn: (s: PlayerStatus) => void): Player;
  on(ev: "cue", fn: (c: CueDef) => void): Player;
  on(ev: "stop", fn: () => void): Player;
  setTrack(label: string): void;
  setSpeed(s: number): void;
  play(): void;
  pause(): void;
  stop(): void;
  toggle(): void;
  seek(t: number): void;
  /** springt zur nächsten (+1) / vorigen (−1) Phase, pausiert, liefert deren Namen */
  step(d: 1 | -1): string;
  phaseMarks(): { t: number; name: string }[];
  render(): void;
  state(): PlayerStatus;
  renderView(vi: number, params: number[], opts: Record<string, unknown>): RenderTeile;
}
interface PlayerKlasse {
  new (ex: Pose, svgs: SVGSVGElement[], opts?: PlayerOptionen): Player;
  active: Player[];
  stopOthers(me: Player): void;
}
export interface FitFigGlobal {
  init(assets: FitFigAssets): void;
  Player: PlayerKlasse;
  colorMap(svg: SVGSVGElement, mus: Muskeln): void;
}

export function fitfig(): FitFigGlobal {
  const f = (globalThis as { FitFig?: FitFigGlobal }).FitFig;
  if (!f) throw new Error("fitfig.js nicht geladen");
  return f;
}

let assets: FitFigAssets | null = null;
export function initFitfig(a: FitFigAssets): void {
  assets = a;
  fitfig().init(a);
}
export function fitfigAssets(): FitFigAssets {
  if (!assets) throw new Error("FitFig nicht initialisiert (initFitfig)");
  return assets;
}

export function erzeugePlayer(pose: Pose, svgs: SVGSVGElement[], opts: PlayerOptionen): Player {
  return new (fitfig().Player)(pose, svgs, opts.muscles ? { ...opts, muscles: zeichenMuskeln(opts.muscles) } : opts);
}

// ------------------------------------------------------------------ Phasenstreifen („Bewegung reduzieren“)
export interface PhasenBildOptionen {
  /** Fehler-Marker bzw. „bis hier“-Marke der aktiven Spur mitzeichnen */
  fehler?: FehlerDef | null;
  anpassung?: AnpassungDef | null;
  pfeil?: boolean;
  /** Mindestradius des Markers in viewBox-Einheiten (24 px Durchmesser auf dem Schirm) */
  minR?: number;
}

/**
 * Standbild einer Phase als SVG-Text (Inhalt stammt aus dem Inhaltspaket, nicht aus Nutzereingaben).
 * Zeichnet im Unterschied zu `Player.stillSvg` auch Fehler-/Anpassungsmarker der aktiven Spur.
 */
export function phasenBild(p: Player, vi: number, kfIndex: number, o: PhasenBildOptionen = {}): string {
  const a = fitfigAssets();
  const ex = p.ex;
  const v = ex.views[vi];
  const tr = p.track.trans[kfIndex];
  const kf = p.track.kf[kfIndex];
  if (!v || !tr || !kf) return "";
  const pfeileAlt = ex.pfeile;
  if (o.pfeil) ex.pfeile = (pfeileAlt ?? []).filter((x) => x.von === kf.name);
  let teile: RenderTeile;
  try {
    teile = p.renderView(vi, tr.s[0] ?? [], {
      arrows: !!o.pfeil,
      errMarker: o.fehler?.marker ?? null,
      nearKf: kf.name,
      limitMarker: o.anpassung?.marke ?? null,
      minR: o.minR ?? 0,
    });
  } finally {
    ex.pfeile = pfeileAlt;
  }
  // eigene ID-Vorsilbe: gleiche IDs in verborgenen Bühnen lassen Muster/Clips im Browser verschwinden
  const alt = p.prefix;
  const neu = `fs${++streifenZaehler}_`;
  const defs =
    Object.entries(a.sprites)
      .map(([k, s]) => `<clipPath id="${alt}c${k.replace(":", "_")}"><path d="${(s as { d: string }).d}"/></clipPath>`)
      .join("") + dehnMuster(`${alt}dehn`, a.colors["stretch"] ?? "#43A047") + dehnMuster(`${alt}dehnf`, a.colors["stretch_far"] ?? "#2E7D32");
  const svg = `<defs>${defs}</defs>${teile.floor}${teile.under}${teile.main}${teile.over}`.split(alt).join(neu);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.viewbox.join(" ")}" role="img" aria-hidden="true" focusable="false">${svg}</svg>`;
}

let streifenZaehler = 0;
/** Dehnungs-Schraffur wie in fitfig.js (Grün + weiße 45°-Streifen) */
function dehnMuster(id: string, farbe: string): string {
  const s = 3.2;
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${s}" height="${s}" patternTransform="rotate(45)"><rect width="${s}" height="${s}" fill="${farbe}"/><rect width="${(s * 0.34).toFixed(1)}" height="${s}" fill="#FFFFFF" fill-opacity="0.55"/></pattern>`;
}
