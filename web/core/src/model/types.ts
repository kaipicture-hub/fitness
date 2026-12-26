/**
 * TypeScript-Typen aller synchronisierten Tabellen (datenmodell.md §3, §4). Jede Zeile hat implizit `id` und
 * `geloescht` (Tombstone). Pflichtfelder sind nicht optional. Abgeleitetes (PRs, Summen …) wird nie gespeichert.
 * Die JSON-Schemas in `tables.ts` müssen zu diesen Typen passen (Test `schema-typen`).
 */
import type { Json } from "../util/json.ts";

export type Id = string;
/** Kalendertag lokal, "YYYY-MM-DD". */
export type Datum = string;
/** Zeitpunkt UTC in ms. */
export type ZeitMs = number;
/** Fractional-Index-String. */
export type Position = string;

export interface ZeilenBasis {
  id: Id;
  geloescht?: boolean;
  // Unbekannte Felder neuerer Clients bleiben im Store (Row.data) erhalten, sind aber hier nicht typisiert.
}

// ---- 3.1 Einstellungen und Profil -------------------------------------------------------------------------
export interface Setting extends ZeilenBasis {
  wert: Json;
}

export type OrtArt = "zuhause" | "gym" | "unterwegs" | "hotel";
export interface Ort extends ZeilenBasis {
  name: string;
  art: OrtArt;
  equipment: Id[];
  standard_abgewaehlt?: string[];
  hotelmodus?: boolean;
  ist_standard?: boolean;
  position?: Position;
  scheiben_kg?: number[];
  stangen?: { lh?: number | null; sz?: number | null; trap?: number | null; multipresse?: number | null };
}

export interface UebungEinstellung extends ZeilenBasis {
  favorit?: boolean;
  anpassung_nutzen?: Id | null;
  notiz?: string;
  pause_s?: number;
  gewicht_schritt_kg?: number;
  seite_zuerst?: "links" | "rechts";
  manuell_ausgeblendet?: boolean;
  ersatz_bevorzugt?: Id | null;
  stangengewicht_kg?: number;
}

export type TrackingTyp =
  | "gewicht_wdh" | "wdh" | "koerpergewicht_plus" | "assistiert" | "zeit"
  | "zeit_gewicht" | "distanz_zeit" | "distanz_gewicht" | "zeit_cardio";

/** Wie in `exercises.json` (`gewicht_eingabe`). */
export type GewichtModus = "gesamt" | "pro-hand" | "pro-seite" | "stange+scheiben" | "scheiben-einseitig";

export type UebungsTyp = "kraft" | "hiit" | "dehnen" | "cardio" | "reha" | "aufwaermen" | "mobilitaet" | "faszien" | "balance";

export interface EigeneUebung extends ZeilenBasis {
  name: string;
  tracking: TrackingTyp;
  typ: UebungsTyp;
  kurzname?: string;
  muscles?: { primary?: string[]; secondary?: string[] };
  equipment?: Json;
  unilateral?: boolean;
  gewicht_eingabe?: GewichtModus;
  koerpergewicht_anteil?: number;
  met?: number;
  notiz?: string;
  kategorie?: string;
  orte?: ("zuhause" | "gym" | "unterwegs")[];
}

// ---- 3.2 Beschwerden-Profil (nur Ergebnisse) -------------------------------------------------------------
export type Seite = "links" | "rechts" | "beide" | "unklar";
export interface BeschwerdeProfil extends ZeilenBasis {
  condition_id: Id;
  seite: Seite;
  /** {frage_id: option_id}, nur beantwortete. Kein Freitext. */
  antworten: Record<string, string>;
  aktiv: boolean;
  quelle?: "chip" | "freitext" | "koerperkarte";
  erfasst_am?: ZeitMs;
  geaendert_am?: ZeitMs;
  content_version?: string;
  stopp_bestaetigt?: Record<string, ZeitMs>;
}

// ---- 3.3 Pläne --------------------------------------------------------------------------------------------
export type PlanZiel = "kraft" | "muskel" | "fitness" | "beweglichkeit" | "reha-nah";
export interface Plan extends ZeilenBasis {
  name: string;
  ziel?: PlanZiel;
  aktiv?: boolean;
  start_datum?: Datum;
  zyklus_wochen?: number;
  deload_woche?: number;
  quelle?: string;
  archiviert?: boolean;
  notiz?: string;
  position?: Position;
}

export interface PlanEinheit extends ZeilenBasis {
  plan_id: Id;
  name: string;
  position: Position;
  ort_id?: Id;
  wochentag_hinweis?: number;
  notiz?: string;
}

export interface Block {
  typ: "normal" | "superset" | "zirkel" | "intervall";
  gruppe?: string;
  runden?: number;
  arbeit_s?: number;
  pause_s?: number;
}

export interface SatzZiel {
  wdh_min?: number;
  wdh_max?: number;
  gewicht_kg?: number;
  zeit_s?: number;
  distanz_m?: number;
  rir?: number;
  rpe?: number;
}

export interface PlanSatz {
  typ: "aufwaerm" | "arbeit" | "drop";
  ziel: SatzZiel;
}

export interface PlanEintrag extends ZeilenBasis {
  einheit_id: Id;
  uebung_id: Id;
  position: Position;
  block?: Block;
  saetze: PlanSatz[];
  pause_s?: number;
  progression?: { regel: "doppel" | "linear" | "keine"; schritt_kg?: number; wdh_bereich?: [number, number] };
  anpassung_id?: Id;
  seite_modus?: "beide" | "getrennt";
  notiz?: string;
}

// ---- 3.4 Training -----------------------------------------------------------------------------------------
export type WorkoutStatus = "aktiv" | "beendet" | "verworfen";
export interface Workout extends ZeilenBasis {
  gestartet_am: ZeitMs;
  datum: Datum;
  zeitzone: string;
  status: WorkoutStatus;
  beendet_am?: ZeitMs;
  name?: string;
  plan_id?: Id;
  einheit_id?: Id;
  ort_id?: Id;
  geraet_id?: Id;
  koerpergewicht_kg?: number;
  notiz?: string;
  gefuehl?: number;
  content_version?: string;
}

export type StatusBeimStart = "ok" | "vorsicht" | "ausblenden" | "ungeprueft";
export interface WorkoutUebung extends ZeilenBasis {
  workout_id: Id;
  uebung_id: Id;
  position: Position;
  block?: Block;
  plan_eintrag_id?: Id;
  anpassung_id?: Id;
  status_beim_start?: StatusBeimStart;
  ersetzt_uebung_id?: Id;
  seite_modus?: "beide" | "getrennt";
  notiz?: string;
  pause_s?: number;
}

export type SatzTyp = "aufwaerm" | "arbeit" | "drop" | "failure";
export type Schmerz = "kein" | "leicht" | "deutlich";
export interface Satz extends ZeilenBasis {
  workout_uebung_id: Id;
  workout_id: Id;
  position: Position;
  satz_typ: SatzTyp;
  /** Snapshot des Tracking-Typs der Übung zum Zeitpunkt des Satzes. */
  tracking: TrackingTyp;
  gewicht_modus?: GewichtModus;
  seite?: "links" | "rechts" | null;
  // Werte je Tracking-Typ (§4)
  gewicht_kg?: number;
  wdh?: number;
  zusatz_kg?: number;
  hilfe_kg?: number;
  zeit_s?: number;
  ziel_s?: number;
  distanz_m?: number;
  kcal?: number;
  puls_avg?: number;
  widerstand?: string;
  widerstand_stufe?: boolean;
  intervall?: { arbeit_s?: number; pause_s?: number; runden?: number };
  rir?: number;
  rpe?: number;
  erledigt?: boolean;
  erledigt_am?: ZeitMs;
  schmerz?: Schmerz;
  notiz?: string;
}

// ---- 3.5 Körper -------------------------------------------------------------------------------------------
export interface Koerperwert extends ZeilenBasis {
  datum: Datum;
  zeit_am?: ZeitMs;
  gewicht_kg?: number;
  koerperfett_pct?: number;
  masse_cm?: Partial<Record<
    "taille" | "huefte" | "brust" | "oberarm_l" | "oberarm_r" | "oberschenkel_l" | "oberschenkel_r" | "wade_l" | "wade_r",
    number
  >>;
  quelle?: "manuell" | "health_connect";
  notiz?: string;
}

export interface Foto extends ZeilenBasis {
  datum: Datum;
  ansicht: "vorne" | "seite" | "hinten";
  datei_ref?: string;
  /** Bilddaten bleiben auf dem Gerät; synchronisiert werden nur Metadaten. */
  nur_lokal?: boolean;
}

// ---- 3.6 Fasten und Ernährung -----------------------------------------------------------------------------
export interface FastenGate {
  version: number;
  geprueft_am: Datum;
  ergebnis: "frei" | "gesperrt" | "aerztlich";
  bestaetigt_am?: Datum;
  pausiert_seit?: Datum;
  naechste_pruefung?: Datum;
}

export interface FastenPlan extends ZeilenBasis {
  typ: "kein" | "adf" | "fiveTwo" | "tre" | "custom";
  gueltig_ab: Datum;
  gueltig_bis?: Datum;
  adf?: { start_datum: Datum; rhythmus?: number };
  fiveTwo?: { wochentage: number[] };
  tre?: { essfenster_start: string; essfenster_ende: string };
  erinnerungen?: { aktiv: boolean; zeit?: string };
  gate?: FastenGate;
}

export interface FastenAusnahme extends ZeilenBasis {
  datum: Datum;
  typ: "essen" | "fasten";
}

export interface FastenTag extends ZeilenBasis {
  datum: Datum;
  geschafft?: boolean | null;
  kcal?: number;
  notiz?: string;
}

/** R2. Schema aus data/nutrition/SCHEMA.md §4; nur Kernfelder streng, Rest bleibt offen. */
export interface Tagesziel extends ZeilenBasis {
  gueltig_ab: Datum;
  profil?: Json;
  bedarf_kcal?: number;
  ziel_modus?: Json;
  esstag?: Json;
  fasttag?: Json;
  protein?: Json;
  makro_anteile?: Json;
  makro_anzeige?: "gramm" | "prozent" | "beides";
  wasser_ml?: number;
}

export interface Naehrwerte {
  kcal?: number;
  protein_g?: number;
  fett_g?: number;
  kh_g?: number;
  ballaststoffe_g?: number;
  [weitere: string]: number | undefined;
}

/** R2. */
export interface EigenesLebensmittel extends ZeilenBasis {
  name: string;
  je_100g: Naehrwerte;
  einheit: "g" | "ml";
  quelle?: "eigen";
  marke?: string;
  ean?: string;
  kopie_von?: Id;
  portionen?: Json[];
}

export type MahlzeitSlot = "fruehstueck" | "mittag" | "abend" | "snack";
/** R2. Nur anlegen/soft-löschen; Nährwerte als Snapshot. */
export interface Mahlzeit extends ZeilenBasis {
  datum: Datum;
  slot: MahlzeitSlot;
  typ: "lebensmittel" | "rezept" | "schnell";
  menge_g?: number;
  naehrwerte_snapshot: Naehrwerte;
  zeit?: string;
  lebensmittel_id?: Id;
  rezept_id?: Id;
  portion_id?: string;
  anzahl_portionen?: number;
}

/** R2. */
export interface EigenesRezept extends ZeilenBasis {
  titel: string;
  zutaten: Json[];
  kategorie?: MahlzeitSlot;
  portionen?: number;
  zeit_min?: number;
  tags?: string[];
  schritte?: string[];
  tipp?: string;
}

/** R2. */
export interface Favorit extends ZeilenBasis {
  objekt_typ: "lebensmittel" | "rezept";
  objekt_id: Id;
  hinzugefuegt_am?: ZeitMs;
  sortierung?: Position;
}

/** R2. */
export interface MahlzeitVorlage extends ZeilenBasis {
  name: string;
  slot: MahlzeitSlot;
  eintraege: Json[];
}

// ---- 3.7 Geräte (vom Server gepflegt) ---------------------------------------------------------------------
export interface Geraet extends ZeilenBasis {
  name: string;
  plattform: "android" | "web";
  app_version?: string;
  user_schema?: number;
  zuletzt_sync_am?: ZeitMs;
  ha_user_id?: string;
}

/** Tabellenname → Zeilentyp. */
export interface TabellenTypen {
  settings: Setting;
  orte: Ort;
  uebung_einstellungen: UebungEinstellung;
  eigene_uebungen: EigeneUebung;
  beschwerden: BeschwerdeProfil;
  plaene: Plan;
  plan_einheiten: PlanEinheit;
  plan_eintraege: PlanEintrag;
  workouts: Workout;
  workout_uebungen: WorkoutUebung;
  saetze: Satz;
  koerperwerte: Koerperwert;
  fotos: Foto;
  fasten_plaene: FastenPlan;
  fasten_ausnahmen: FastenAusnahme;
  fasten_tage: FastenTag;
  tagesziele: Tagesziel;
  lebensmittel_eigen: EigenesLebensmittel;
  mahlzeiten: Mahlzeit;
  rezepte_eigen: EigenesRezept;
  favoriten: Favorit;
  mahlzeit_vorlagen: MahlzeitVorlage;
  geraete: Geraet;
}
export type TabellenName = keyof TabellenTypen;
