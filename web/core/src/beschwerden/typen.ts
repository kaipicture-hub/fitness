// WP4 Beschwerden-Engine: Typen. Feldnamen folgen bewusst den Daten (conditions.json) und der Python-Referenz
// (tools/conditions_engine.py), damit Golden-Vergleiche ohne Umbenennung exakt bleiben.

export type StatusName = "ok" | "vorsicht" | "ausblenden";
export type SeiteWert = "links" | "rechts" | "beide" | "unklar";
export type Glied = "bein" | "arm";
export type Gegenseite = "frei" | "traegt" | "steht";

export interface Option {
  id: string;
  text: string;
  unklar?: boolean;
}
export interface AntwortAusText {
  muster: string;
  option: string;
}
export interface Rueckfrage {
  id: string;
  frage: string;
  typ: string;
  optionen: Option[];
  standard?: string;
  hilfe?: string;
  zeige_wenn?: Record<string, string[]>;
  antwort_aus_text?: AntwortAusText[];
}
export interface Grenze {
  vorsicht_ab?: number | null;
  ausblenden_ab?: number | null;
  hinweis_ab?: number | null;
}
export type Grenzen = Record<string, Grenze>;
export interface Sperre {
  typ?: string[];
  muskel?: string[];
  status?: StatusName;
}
export interface Regel {
  id?: string;
  wenn: Record<string, string[]>;
  modus?: "ersetzen" | "verschaerfen";
  grenzen?: Grenzen;
  hinweis_global?: string;
  sperre?: Sperre[];
}
export interface Empfohlen {
  uebung: string;
  max_status?: StatusName;
  nicht_wenn?: Record<string, string[]>;
}
export interface Kombination {
  region: string;
  art: string;
}
export interface Erkennung {
  phrasen: string[];
  umgangssprache?: string[];
  kombinationen?: Kombination[];
  nicht_verwechseln_mit?: string[];
}
export interface Beschwerde {
  id: string;
  name: string;
  name_kurz?: string;
  kategorie?: string;
  region?: string[];
  seitenbezogen?: boolean;
  glied?: Glied | null;
  erkennung: Erkennung;
  rueckfragen: Rueckfrage[];
  basis_grenzen: Grenzen;
  regeln: Regel[];
  empfohlen?: Empfohlen[];
  [weitere: string]: unknown;
}
export interface Region {
  id: string;
  name: string;
  begriffe: string[];
  koerperkarte?: string[];
  generisch_condition?: string;
  glied?: Glied;
}
export interface Art {
  begriffe: string[];
  ohne_region_fragen?: string;
  ohne_region_optionen?: string[];
}
export interface Lexikon {
  arten: Record<string, Art>;
  negationen: string[];
  negationen_nach?: string[];
  negation_fenster?: number;
  seiten: Record<string, string[]>;
  trenner: string[];
  fuzzy: {
    min_laenge_1_fehler: number;
    min_laenge_2_fehler?: number;
    kompositum_min_laenge: number;
    ausnahmen?: string[];
    kompositum_ausnahmen?: string[];
    /** Wörter im Text, die nie unscharf getroffen werden ("bekommen" ≠ "benommen") */
    alltagswoerter?: string[];
  };
  /** Lange Sätze: Wörter, die mit einer Region im selben Abschnitt auf eine Beschwerde hinweisen ("geschwollen") */
  beschwerde_hinweise?: string[];
  /** Redewendungen ohne Beschwerde ("Fuß fassen"), vor der Abschnittsbildung entfernt */
  redewendungen?: string[];
  /** Bezug des Treffers (Regex auf dem normalisierten Abschnitt): fremd/frueher davor, ausgeheilt danach */
  bezug?: { fremd?: string[]; frueher?: string[]; ausgeheilt?: string[] };
  /** Warnzeichen im Freitext (Regex auf dem ganzen normalisierten Text, Abschnitte mit " | " verbunden) */
  warnzeichen?: { id: string; text: string; notruf?: boolean; muster: string[] }[];
}
/** Inhalt von `conditions.json` bzw. `beschwerden.json` im Inhaltspaket (testfaelle dürfen fehlen). */
export interface BeschwerdenQuelle {
  schema_version?: string | number;
  regionen: Region[];
  lexikon: Lexikon;
  conditions: Beschwerde[];
  [weitere: string]: unknown;
}
export interface SeitenmodellEintrag {
  glied: Glied;
  gegenseite: Gegenseite;
}
/** Inhalt von `seitenmodell.json`. */
export interface SeitenmodellQuelle {
  uebungen: Record<string, SeitenmodellEintrag>;
  stuetzfaktoren: Record<string, string[]>;
  [weitere: string]: unknown;
}

/** Übung, soweit die Engine sie braucht (Teilmenge von `katalog.json`). */
export interface BewertungsUebung {
  id: string;
  typ: string;
  unilateral?: boolean;
  muscles_hint?: { primary?: string[]; secondary?: string[] };
  belastung: Record<string, number>;
  anpassungen?: { id: string; aendert: Record<string, number> }[];
  entfernt?: boolean;
}

// ---- Erkennung -------------------------------------------------------------------------------------------
export type Sicherheit = "hoch" | "mittel" | "niedrig";
export type TrefferQuelle = "phrase" | "kombi" | "generisch" | "region" | "uebernahme";
export interface Treffer {
  id: string;
  score: number;
  /** links|rechts|beide|unklar; `null` bei Beschwerden ohne Seitenbezug ohne Seitenwort. */
  seite: SeiteWert | null;
  rueckfrage_seite: boolean;
  sicherheit: Sicherheit;
  quelle: TrefferQuelle;
  vorbelegung: Record<string, string>;
  meinst_du?: string[];
  /** Treffer betrifft wohl jemand anderen ("Meine Mutter hat Diabetes") oder ist ausgeheilt ("früher Asthma"): Sicherheit "niedrig", App fragt nach. */
  bezug?: TrefferBezug;
}
export type TrefferBezug = "fremd" | "frueher";
/** Warnzeichen aus dem Freitext (Brustschmerz, Lähmung …): App zeigt den Text als Stopp-Hinweis. */
export interface Warnzeichen {
  id: string;
  text: string;
  /** Text nennt Notruf 112 bzw. Notaufnahme */
  notruf: boolean;
}
export interface RueckfrageRegion {
  art: string;
  frage: string | null;
  optionen: string[];
}
export interface ErkennungsErgebnis {
  treffer: Treffer[];
  rueckfragen_region: RueckfrageRegion[];
  abschnitte: string[];
  warnzeichen: Warnzeichen[];
}

// ---- Bewertung -------------------------------------------------------------------------------------------
/** Tupel [beschwerde, faktor, wert, rang]; rang -1 = Hinweis, 0..2 = ok/vorsicht/ausblenden; Faktor "@sperre" = Sperre. */
export type Grund = readonly [beschwerde: string, faktor: string, wert: number, rang: number];
export type Antworten = Record<string, string | null | undefined>;
/** Aktive Beschwerde: [id, antworten, seite]. Seite fehlt/`null`/beide/unklar = beide Seiten (konservativ). */
export type AktiveBeschwerde = readonly [id: string, antworten?: Antworten | null, seite?: SeiteWert | null];

export interface SeitenErgebnis {
  status: StatusName;
  status_ohne_anpassung: StatusName;
  anpassung: string | null;
  hinweis: boolean;
  gruende: Grund[];
}
export interface UebungsBewertung extends SeitenErgebnis {
  id: string;
  empfohlen: boolean;
  /** Nur bei einseitigen Übungen mit einseitiger Beschwerde (Seitenmodell). `status` ist dann der BESTE Seitenstatus. */
  status_schlechteste?: StatusName;
  seiten?: { links: SeitenErgebnis; rechts: SeitenErgebnis };
}
export interface GrenzenErgebnis {
  grenzen: Grenzen;
  banner: string[];
  sperren: Sperre[];
}
