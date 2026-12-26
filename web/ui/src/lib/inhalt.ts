// Inhaltspaket für die Übungsseiten: Katalog, Equipment, Suche, Beschwerden-Datenbank, Faktornamen (alles lokal, einmal geladen).
// Beschreibungen (850 kB) werden erst im Detail geladen.
import { beschwerden, suche } from "@fitness/core";
import { bindeEigene } from "./eigene.ts";
import { initFitfig, inhaltsBasis, ladeBasisInhalt, type BasisInhalt } from "@fitness/render";

type EquipmentEintrag = suche.EquipmentEintrag & { name: string; kurzname?: string; gruppe: string };

export interface Anpassung {
  id: string;
  text: string;
  aendert: Record<string, number>;
}

/** Katalogübung mit den Feldern, die die Übungsseiten zusätzlich brauchen. */
export interface UiUebung extends suche.KatalogUebung {
  level: string;
  tracking: string;
  unilateral: boolean;
  mechanik?: string;
  progression: { vorher: string[]; nachher: string[] };
  equipment_optional: string[];
  muscles_hint: { primary: string[]; secondary: string[] };
  belastung: Record<string, number>;
  anpassungen: Anpassung[];
  gewicht_eingabe?: string | null;
  koerpergewicht_anteil?: number | null;
  stangengewicht_kg?: number | null;
  gewicht_schritt_kg?: number | null;
  /** selbst angelegt (`eigene_uebungen`): keine Belastungsdaten, keine Animation */
  eigen?: boolean;
  notiz?: string;
}

export interface Beschreibung {
  id: string;
  kurz: string;
  ausgangsposition?: string;
  schritte?: { text: string; phase?: string }[];
  cues?: string[];
  fehler?: { titel: string; korrektur: string; pose_fehler?: string }[];
  atmung?: string;
  tempo?: { text?: string };
  tipps?: Record<string, { text: string; progression?: string[]; anpassungen?: string[] }>;
  sicherheit?: string;
}

export interface Beschreibungen {
  sicherheitTexte: Record<string, string>;
  nachId: Map<string, Beschreibung>;
}

export interface Inhalt {
  katalog: UiUebung[];
  byId: Map<string, UiUebung>;
  equipment: EquipmentEintrag[];
  eqById: Map<string, EquipmentEintrag>;
  basis: BasisInhalt;
  such: suche.Suchindex;
  /** `null`, wenn die Engine nicht laden konnte (alte WebView): dann ist jede Übung „ungeprüft“ (nie „ok“). */
  db: beschwerden.BeschwerdenDb | null;
  dbFehler: string | null;
  /** Texte der Beschwerden-Inhaltsdaten (Warnzeichen u. a.) – schon geladen, kein erneuter Abruf nötig (UX Nr. 11) */
  beschTexte: { warnzeichen_einleitung?: string; warnzeichen_allgemein?: string[]; physio_hinweis?: string };
  faktoren: Map<string, string>;
  version: string;
  /** zählt bei jeder Änderung der eigenen Übungen (Schlüssel für Zwischenspeicher) */
  stand: number;
}

async function json<T>(pfad: string): Promise<T> {
  const r = await fetch(inhaltsBasis() + pfad);
  if (!r.ok) throw new Error(`Inhalt ${pfad}: HTTP ${r.status}`);
  return (await r.json()) as T;
}

let cache: Promise<Inhalt> | null = null;
export function ladeInhalt(): Promise<Inhalt> {
  cache ??= (async () => {
    const [basis, katalog, equipment, suchDaten, bQuelle, seiten, faktoren] = await Promise.all([
      ladeBasisInhalt(),
      json<UiUebung[]>("katalog.json"),
      json<EquipmentEintrag[]>("equipment.json"),
      json<suche.SuchDaten>("suche.json"),
      json<beschwerden.BeschwerdenQuelle>("beschwerden.json"),
      json<beschwerden.SeitenmodellQuelle>("seitenmodell.json"),
      json<{ faktoren: { id: string; name: string }[] }>("faktoren.json"),
    ]);
    initFitfig(basis.assets);
    let db: beschwerden.BeschwerdenDb | null = null;
    let dbFehler: string | null = null;
    try {
      db = beschwerden.ladeBeschwerdenDb(bQuelle, seiten);
    } catch (e) {
      dbFehler = String(e); // fail-loud: UI zeigt „Prüfung nicht verfügbar“, alle Übungen „ungeprüft“
    }
    const inh: Inhalt = {
      katalog,
      byId: new Map(katalog.map((x) => [x.id, x])),
      equipment,
      eqById: new Map(equipment.map((e) => [e.id, e])),
      basis,
      such: suche.baueSuche(katalog, suchDaten, basis.muskelNamen),
      db,
      dbFehler,
      beschTexte: (bQuelle as unknown as { texte?: Inhalt["beschTexte"] }).texte ?? {},
      faktoren: new Map(faktoren.faktoren.map((f) => [f.id, f.name])),
      version: basis.version,
      stand: 0,
    };
    bindeEigene(inh, suchDaten);
    return inh;
  })();
  cache.catch(() => {
    cache = null;
  });
  return cache;
}

let beschr: Promise<Beschreibungen> | null = null;
export function ladeBeschreibungen(): Promise<Beschreibungen> {
  beschr ??= json<{ sicherheit_texte: Record<string, string>; beschreibungen: Beschreibung[] }>("beschreibungen.json").then((d) => ({
    sicherheitTexte: d.sicherheit_texte,
    nachId: new Map(d.beschreibungen.map((b) => [b.id, b])),
  }));
  beschr.catch(() => {
    beschr = null;
  });
  return beschr;
}
