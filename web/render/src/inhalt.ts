/**
 * Zugriff auf das Inhaltspaket (tools/content_build.py → dist/content) für Bühne und Muskelkarte.
 * Nur lesend, nur die hier nötigen Dateien. Basis-URL setzt die Hülle/der Add-on-Server (Standard „content/“).
 */
import type { FitFigAssets, Muskeln, Pose } from "./fitfig.ts";
import type { MuskelNamen } from "./muskeln.ts";

export interface BasisInhalt {
  assets: FitFigAssets;
  muskelNamen: MuskelNamen;
  muskelKarteSvg: string;
  muskeln: Record<string, Muskeln>;
  posenVerfuegbar: Set<string>;
  version: string;
}

let basis = "content/";
let cache: Promise<BasisInhalt> | null = null;
const posen = new Map<string, Promise<Pose | null>>();

export function setzeInhaltsBasis(url: string): void {
  basis = url.endsWith("/") ? url : `${url}/`;
  cache = null;
  posen.clear();
}

/** Aktuelle Basis-URL (mit abschließendem „/“) – für Inhaltsdateien, die nicht hier geladen werden (Katalog, Beschreibungen …). */
export const inhaltsBasis = (): string => basis;

async function json<T>(pfad: string): Promise<T> {
  const r = await fetch(basis + pfad);
  if (!r.ok) throw new Error(`Inhalt ${pfad}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

export function ladeBasisInhalt(): Promise<BasisInhalt> {
  cache ??= (async () => {
    const [assets, muskelNamen, muskeln, manifest, svg] = await Promise.all([
      json<FitFigAssets>("fitfig_assets.json"),
      json<MuskelNamen>("muskelnamen.json"),
      json<Record<string, Muskeln>>("muskeln.json"),
      json<{ posen_verfuegbar: string[]; content_version: string }>("manifest.json"),
      fetch(`${basis}muskelkarte.svg`).then((r) => {
        if (!r.ok) throw new Error(`Inhalt muskelkarte.svg: HTTP ${r.status}`);
        return r.text();
      }),
    ]);
    return { assets, muskelNamen, muskelKarteSvg: svg, muskeln, posenVerfuegbar: new Set(manifest.posen_verfuegbar), version: manifest.content_version };
  })();
  cache.catch(() => {
    cache = null; // Fehler nicht festhalten: nächster Aufruf versucht erneut
  });
  return cache;
}

/** Pose einer Übung oder `null`, wenn es (noch) keine Animation gibt – das ist kein Fehler. */
export function ladePose(id: string): Promise<Pose | null> {
  let p = posen.get(id);
  if (!p) {
    p = ladeBasisInhalt().then(async (b) => (b.posenVerfuegbar.has(id) ? await json<Pose>(`posen/${encodeURIComponent(id)}.json`) : null));
    posen.set(id, p);
    p.catch(() => posen.delete(id));
  }
  return p;
}

/** Muskeln einer Übung (leer, wenn nicht im Paket) */
export function muskelnVon(b: BasisInhalt, uebungId: string): Muskeln {
  return b.muskeln[uebungId] ?? { primary: [], secondary: [], art: "kraft" };
}
