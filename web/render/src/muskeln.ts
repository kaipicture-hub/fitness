/**
 * Muskelkarte: Farben, Gruppierung und Legende (reine Logik, ohne DOM).
 * Regeln (Opus R5 §4): Haupt #E53935, Neben #1E88E5, Dehnung #43A047 – Dehnung IMMER mit Schraffur
 * (Karte, Legende und Chips), tiefe Muskeln nur gestrichelt und nur wenn aktiv.
 */
import type { Muskeln } from "./fitfig.ts";

export const MUSKEL_FARBE = { haupt: "#E53935", neben: "#1E88E5", dehnung: "#43A047" } as const;
/** Schraffur der Dehnung für CSS-Flächen (Legende/Chips); entspricht dem SVG-Muster `ffDehnung` (Grün + helle 45°-Streifen). */
export const DEHNUNG_SCHRAFFUR_CSS = `repeating-linear-gradient(45deg, ${MUSKEL_FARBE.dehnung} 0 2px, #A9D5AB 2px 3px)`;

export interface MuskelName {
  name: string;
  kurz?: string;
  latein?: string;
  tief?: boolean;
}
export type MuskelNamen = Record<string, MuskelName>;

export type MuskelRolle = "haupt" | "neben" | "gedehnt" | "beteiligt";

export interface MuskelEintrag {
  id: string;
  /** Anzeigename (kurz), bei tiefen Muskeln ohne Zusatz */
  name: string;
  tief: boolean;
  rolle: MuskelRolle;
  farbe: string;
  /** Dehnung: Fläche immer schraffiert (nie nur Farbe) */
  schraffur: boolean;
}
export interface MuskelGruppe {
  rolle: MuskelRolle;
  eintraege: MuskelEintrag[];
}
export interface MuskelModell {
  dehnung: boolean;
  gruppen: MuskelGruppe[];
  /** Muskel-IDs ohne Namenseintrag (Datenfehler) – werden mit der ID angezeigt */
  unbekannt: string[];
  leer: boolean;
}

export function istDehnung(m: Pick<Muskeln, "art">): boolean {
  return m.art === "dehnung";
}

/** IDs der tiefen Muskeln (überlagerte Flächen mit data-tief="1" in muskelkarte.svg); sie erscheinen nur, wenn aktiv. */
export function tiefeMuskeln(svgText: string): Set<string> {
  const ids = new Set<string>();
  for (const tag of svgText.match(/<[a-zA-Z]+\s[^>]*>/g) ?? []) {
    if (!/\bdata-tief="1"/.test(tag)) continue;
    const m = /\bdata-m="([^"]+)"/.exec(tag);
    if (m?.[1]) ids.add(m[1]);
  }
  return ids;
}

/** Nebenmuskeln einer Dehnung, die mitgedehnt werden (`gedehnt` aus muskeln.json); sonst leer. */
function mitgedehnt(m: Muskeln): string[] {
  return istDehnung(m) ? m.secondary.filter((id) => m.gedehnt?.includes(id)) : [];
}

/**
 * Sicht für alles Gezeichnete (Karte, Figur, Legende, Chips): mitgedehnte Nebenmuskeln zählen wie gedehnte Hauptmuskeln
 * (grün schraffiert), blau bleiben nur arbeitende/stabilisierende. Volumen, Erholung und Filter nutzen die Rohdaten.
 */
export function zeichenMuskeln(m: Muskeln): Muskeln {
  const mit = mitgedehnt(m);
  if (!mit.length) return m;
  return { ...m, primary: [...m.primary, ...mit], secondary: m.secondary.filter((id) => !mit.includes(id)) };
}

export function muskelModell(roh: Muskeln, namen: MuskelNamen, tiefe: ReadonlySet<string> = new Set()): MuskelModell {
  const m = zeichenMuskeln(roh);
  const dehnung = istDehnung(m);
  const unbekannt: string[] = [];
  const eintrag = (id: string, rolle: MuskelRolle): MuskelEintrag => {
    const n = namen[id];
    if (!n) unbekannt.push(id);
    const hauptartig = rolle === "haupt" || rolle === "gedehnt";
    return {
      id,
      name: n?.kurz ?? n?.name ?? id,
      tief: !!n?.tief || tiefe.has(id),
      rolle,
      farbe: !hauptartig ? MUSKEL_FARBE.neben : dehnung ? MUSKEL_FARBE.dehnung : MUSKEL_FARBE.haupt,
      schraffur: dehnung && hauptartig,
    };
  };
  const gruppen: MuskelGruppe[] = [];
  const hauptRolle: MuskelRolle = dehnung ? "gedehnt" : "haupt";
  const nebenRolle: MuskelRolle = dehnung ? "beteiligt" : "neben";
  if (m.primary.length) gruppen.push({ rolle: hauptRolle, eintraege: m.primary.map((id) => eintrag(id, hauptRolle)) });
  if (m.secondary.length) gruppen.push({ rolle: nebenRolle, eintraege: m.secondary.map((id) => eintrag(id, nebenRolle)) });
  return { dehnung, gruppen, unbekannt, leer: gruppen.length === 0 };
}

/** Alle Einträge flach (Chips) */
export function alleEintraege(m: MuskelModell): MuskelEintrag[] {
  return m.gruppen.flatMap((g) => g.eintraege);
}

/** Die Flächen, die auf der Karte eingefärbt werden (für Tests: Schraffur-Regel und tiefe Muskeln) */
export function farbeFuerFlaeche(m: Muskeln, id: string, tief: boolean): { fill: string; gestrichelt: boolean; sichtbar: boolean } | null {
  const z = zeichenMuskeln(m);
  const haupt = z.primary.includes(id);
  const neben = z.secondary.includes(id);
  if (!haupt && !neben) return tief ? { fill: "none", gestrichelt: false, sichtbar: false } : null;
  const fill = haupt ? (istDehnung(m) ? "url(#ffDehnung)" : MUSKEL_FARBE.haupt) : MUSKEL_FARBE.neben;
  return { fill, gestrichelt: tief, sichtbar: true };
}
