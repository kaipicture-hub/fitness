/**
 * Tabellen-Register: JSON-Schema je Tabelle (Quelle für `schema/tables.json`), ID-Regel, Eltern-Beziehungen
 * (Kinder gelöschter Eltern werden ausgeblendet, keine Kaskade), fachliche Zusatzprüfungen für lokale Schreibzugriffe.
 */
import type { Json } from "../util/json.ts";
import { S, validiere } from "./jsonschema.ts";
import type { Schema, Verstoss } from "./jsonschema.ts";
import { SETTINGS } from "./settings.ts";
import { fehlendeSatzwerte, GEWICHT_MODI, TRACKING_TYPEN, UEBUNGS_TYPEN } from "./tracking.ts";
import type { TabellenName, TrackingTyp } from "./types.ts";
import { UUID_RE } from "../util/id.ts";

export type IdRegel =
  | { art: "uuid" }
  | { art: "deterministisch"; muster: string; beispiel: string };

export interface TabellenDef {
  name: TabellenName;
  /** Release, ab dem die Tabelle genutzt wird. */
  release: 1 | 2;
  beschreibung: string;
  idRegel: IdRegel;
  felder: Record<string, Schema>;
  pflicht: string[];
  /** Verweise auf Elterntabellen (für „Kinder ausblenden“). */
  eltern: { feld: string; tabelle: TabellenName }[];
  /** Vom Server gepflegt; Clients schreiben nicht. */
  nurServer?: boolean;
  /** Zusatzprüfung (nur lokale Schreibzugriffe), liefert Fehlermeldungen. */
  pruefe?: (id: string, daten: Record<string, unknown>) => string[];
}

const ID = S.ref;
const DATUM = S.datum;
const ZEIT = S.zeit;
const POS = S.position;
const zahlPos = (): Schema => S.num({ minimum: 0 });

const block = (): Schema =>
  S.obj(
    {
      typ: S.aufzaehlung(["normal", "superset", "zirkel", "intervall"]),
      gruppe: S.str({ maxLength: 40 }),
      runden: S.int({ minimum: 1, maximum: 100 }),
      arbeit_s: S.int({ minimum: 0, maximum: 7200 }),
      pause_s: S.int({ minimum: 0, maximum: 7200 }),
    },
    ["typ"],
  );

const satzZiel = (): Schema =>
  S.obj({
    wdh_min: S.int({ minimum: 0, maximum: 1000 }),
    wdh_max: S.int({ minimum: 0, maximum: 1000 }),
    gewicht_kg: zahlPos(),
    zeit_s: S.num({ minimum: 0 }),
    distanz_m: zahlPos(),
    rir: S.num({ minimum: 0, maximum: 10 }),
    rpe: S.num({ minimum: 1, maximum: 10 }),
  });

const naehrwerte = (): Schema =>
  ({
    type: "object",
    properties: {
      kcal: zahlPos(), protein_g: zahlPos(), fett_g: zahlPos(), kh_g: zahlPos(), ballaststoffe_g: zahlPos(),
    },
    additionalProperties: zahlPos(),
  }) as Schema;

const slot = (): Schema => S.aufzaehlung(["fruehstueck", "mittag", "abend", "snack"]);
const uuidFelder = { art: "uuid" } as const;
const det = (muster: string, beispiel: string): IdRegel => ({ art: "deterministisch", muster, beispiel });

function dTabelle(d: Omit<TabellenDef, "eltern"> & { eltern?: TabellenDef["eltern"] }): TabellenDef {
  return { eltern: [], ...d };
}

const REGISTER: TabellenDef[] = [
  dTabelle({
    name: "settings", release: 1, beschreibung: "Einstellungen; id = Schlüssel aus dem Register in settings.ts",
    idRegel: det("^[a-z][a-z0-9_]{0,63}$", "einheit"),
    felder: { wert: S.beliebig({ description: "JSON-Wert, je Schlüssel validiert" }) },
    pflicht: ["wert"],
    pruefe: (id, d) => {
      const def = SETTINGS[id];
      if (!def) return [`Unbekannter Einstellungsschlüssel: ${id}`];
      return def.standard === null && d["wert"] === null ? [] : validiere(def.schema, d["wert"], "/wert").map(fmt);
    },
  }),
  dTabelle({
    name: "orte", release: 1, beschreibung: "Orte mit Equipment („Was ich habe“), Scheiben, Stangen", idRegel: uuidFelder,
    felder: {
      name: S.str({ minLength: 1, maxLength: 60 }),
      art: S.aufzaehlung(["zuhause", "gym", "unterwegs", "hotel"]),
      equipment: S.liste(ID()),
      standard_abgewaehlt: S.liste(ID()),
      hotelmodus: S.bool(),
      ist_standard: S.bool(),
      position: POS(),
      scheiben_kg: S.liste(S.num({ minimum: 0.25, maximum: 100 })),
      stangen: S.obj({
        lh: S.oderNull(S.num({ minimum: 0 })), sz: S.oderNull(S.num({ minimum: 0 })),
        trap: S.oderNull(S.num({ minimum: 0 })), multipresse: S.oderNull(S.num({ minimum: 0 })),
      }),
    },
    pflicht: ["name", "art", "equipment"],
  }),
  dTabelle({
    name: "uebung_einstellungen", release: 1, beschreibung: "Je Übung überschriebene Werte; id = Übungs-ID",
    idRegel: det("^.{1,120}$", "bankdruecken-lh"),
    felder: {
      favorit: S.bool(),
      anpassung_nutzen: S.oderNull(ID()),
      notiz: S.str({ maxLength: 2000 }),
      pause_s: S.int({ minimum: 0, maximum: 3600 }),
      gewicht_schritt_kg: S.num({ minimum: 0.1, maximum: 50 }),
      seite_zuerst: S.aufzaehlung(["links", "rechts"]),
      manuell_ausgeblendet: S.bool(),
      ersatz_bevorzugt: S.oderNull(ID()),
      stangengewicht_kg: S.num({ minimum: 0, maximum: 60 }),
    },
    pflicht: [],
  }),
  dTabelle({
    name: "eigene_uebungen", release: 1, beschreibung: "Eigene Übungen (ID-Präfix own-); bei aktiven Beschwerden stets „Vorsicht – noch nicht bewertet“",
    idRegel: det("^own-[0-9a-f-]{36}$", "own-0193a1b2-c3d4-7000-8000-000000000000"),
    felder: {
      name: S.str({ minLength: 1, maxLength: 80 }),
      tracking: S.aufzaehlung([...TRACKING_TYPEN]),
      typ: S.aufzaehlung([...UEBUNGS_TYPEN]),
      kurzname: S.str({ maxLength: 40 }),
      muscles: S.obj({ primary: S.liste(ID()), secondary: S.liste(ID()) }),
      equipment: S.beliebig({ description: "UND/ODER-Ausdruck wie im Inhalt" }),
      unilateral: S.bool(),
      gewicht_eingabe: S.aufzaehlung([...GEWICHT_MODI]),
      koerpergewicht_anteil: S.num({ minimum: 0, maximum: 1.5 }),
      met: S.num({ minimum: 1, maximum: 25 }),
      notiz: S.str({ maxLength: 2000 }),
      kategorie: S.aufzaehlung(["brust", "ruecken", "schultern", "bizeps", "trizeps", "unterarme", "bauch", "beine", "gesaess", "waden", "ganzkoerper", "cardio", "mobilitaet"]),
      orte: S.liste(S.aufzaehlung(["zuhause", "gym", "unterwegs"])),
    },
    pflicht: ["name", "tracking", "typ"],
  }),
  dTabelle({
    name: "beschwerden", release: 1, beschreibung: "Beschwerden-Profil: nur Ergebnisse (IDs), kein Freitext, keine Diagnosetexte",
    idRegel: uuidFelder,
    felder: {
      condition_id: S.idString(),
      seite: S.aufzaehlung(["links", "rechts", "beide", "unklar"]),
      // Schlüssel auf Schema-Ebene geprüft (nicht nur in `pruefe`), damit die Regel auch bei Teil-Zeilen aus dem Sync greift.
      antworten: S.abbildung(S.idString(), S.idString()),
      aktiv: S.bool(),
      quelle: S.aufzaehlung(["chip", "freitext", "koerperkarte"]),
      erfasst_am: ZEIT(),
      geaendert_am: ZEIT(),
      content_version: S.str({ maxLength: 64, pattern: "^[A-Za-z0-9_.:+\\-]{1,64}$" }),
      stopp_bestaetigt: S.abbildung(ZEIT(), S.idString()),
    },
    pflicht: ["condition_id", "seite", "antworten", "aktiv"],
    pruefe: (_id, d) => {
      const f: string[] = [];
      const a = d["antworten"];
      if (a && typeof a === "object") for (const k of Object.keys(a)) if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(k)) f.push(`Frage-ID ungültig: ${k.slice(0, 20)}`);
      const sb = d["stopp_bestaetigt"];
      if (sb && typeof sb === "object") for (const k of Object.keys(sb)) if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(k)) f.push(`Hinweis-ID ungültig: ${k.slice(0, 20)}`);
      return f;
    },
  }),
  dTabelle({
    name: "plaene", release: 1, beschreibung: "Trainingspläne", idRegel: uuidFelder,
    felder: {
      name: S.str({ minLength: 1, maxLength: 80 }),
      ziel: S.aufzaehlung(["kraft", "muskel", "fitness", "beweglichkeit", "reha-nah"]),
      aktiv: S.bool(),
      start_datum: DATUM(),
      zyklus_wochen: S.int({ minimum: 1, maximum: 52 }),
      deload_woche: S.int({ minimum: 1, maximum: 52 }),
      quelle: S.str({ pattern: "^(vorlage:[A-Za-z0-9_.\\-]{1,80}|assistent|eigen)$" }),
      archiviert: S.bool(),
      notiz: S.str({ maxLength: 4000 }),
      position: POS(),
    },
    pflicht: ["name"],
  }),
  dTabelle({
    name: "plan_einheiten", release: 1, beschreibung: "Einheiten (Trainingstage) eines Plans", idRegel: uuidFelder,
    felder: {
      plan_id: ID(), name: S.str({ minLength: 1, maxLength: 80 }), position: POS(), ort_id: ID(),
      wochentag_hinweis: S.int({ minimum: 1, maximum: 7 }), notiz: S.str({ maxLength: 4000 }),
    },
    pflicht: ["plan_id", "name", "position"],
    eltern: [{ feld: "plan_id", tabelle: "plaene" }],
  }),
  dTabelle({
    name: "plan_eintraege", release: 1, beschreibung: "Übungen einer Plan-Einheit mit Satzzielen", idRegel: uuidFelder,
    felder: {
      einheit_id: ID(), uebung_id: ID(), position: POS(), block: block(),
      saetze: S.liste(S.obj({ typ: S.aufzaehlung(["aufwaerm", "arbeit", "drop"]), ziel: satzZiel() }, ["typ", "ziel"])),
      pause_s: S.int({ minimum: 0, maximum: 3600 }),
      progression: S.obj(
        {
          regel: S.aufzaehlung(["doppel", "linear", "keine"]),
          schritt_kg: S.num({ minimum: 0, maximum: 50 }),
          wdh_bereich: S.liste(S.int({ minimum: 0, maximum: 1000 }), { minItems: 2, maxItems: 2 }),
        },
        ["regel"],
      ),
      anpassung_id: ID(),
      seite_modus: S.aufzaehlung(["beide", "getrennt"]),
      notiz: S.str({ maxLength: 4000 }),
    },
    pflicht: ["einheit_id", "uebung_id", "position", "saetze"],
    eltern: [{ feld: "einheit_id", tabelle: "plan_einheiten" }],
  }),
  dTabelle({
    name: "workouts", release: 1, beschreibung: "Trainingseinheiten (Status aktiv/beendet/verworfen)", idRegel: uuidFelder,
    felder: {
      gestartet_am: ZEIT(), datum: DATUM(), zeitzone: S.str({ minLength: 1, maxLength: 64 }),
      status: S.aufzaehlung(["aktiv", "beendet", "verworfen"]),
      beendet_am: ZEIT(), name: S.str({ maxLength: 80 }), plan_id: ID(), einheit_id: ID(), ort_id: ID(), geraet_id: ID(),
      koerpergewicht_kg: S.num({ minimum: 20, maximum: 500 }), notiz: S.str({ maxLength: 4000 }),
      gefuehl: S.int({ minimum: 1, maximum: 5 }), content_version: S.str({ maxLength: 64 }),
    },
    pflicht: ["gestartet_am", "datum", "zeitzone", "status"],
  }),
  dTabelle({
    name: "workout_uebungen", release: 1, beschreibung: "Übungen innerhalb eines Workouts", idRegel: uuidFelder,
    felder: {
      workout_id: ID(), uebung_id: ID(), position: POS(), block: block(), plan_eintrag_id: ID(), anpassung_id: ID(),
      status_beim_start: S.aufzaehlung(["ok", "vorsicht", "ausblenden", "ungeprueft"]),
      ersetzt_uebung_id: ID(), seite_modus: S.aufzaehlung(["beide", "getrennt"]),
      notiz: S.str({ maxLength: 4000 }), pause_s: S.int({ minimum: 0, maximum: 3600 }),
    },
    pflicht: ["workout_id", "uebung_id", "position"],
    eltern: [{ feld: "workout_id", tabelle: "workouts" }],
  }),
  dTabelle({
    name: "saetze", release: 1, beschreibung: "Ein Datensatz je Satz (je Seite bei unilateral + getrennt); Werte laut Tracking-Typ", idRegel: uuidFelder,
    felder: {
      workout_uebung_id: ID(), workout_id: ID(), position: POS(),
      satz_typ: S.aufzaehlung(["aufwaerm", "arbeit", "drop", "failure"]),
      tracking: S.aufzaehlung([...TRACKING_TYPEN]),
      gewicht_modus: S.aufzaehlung([...GEWICHT_MODI]),
      seite: S.oderNull(S.aufzaehlung(["links", "rechts"])),
      gewicht_kg: zahlPos(), wdh: S.int({ minimum: 0, maximum: 10000 }), zusatz_kg: S.num({ minimum: -500, maximum: 500 }),
      hilfe_kg: zahlPos(), zeit_s: zahlPos(), ziel_s: zahlPos(), distanz_m: zahlPos(), kcal: zahlPos(), puls_avg: S.num({ minimum: 20, maximum: 260 }),
      widerstand: S.str({ maxLength: 40 }), widerstand_stufe: S.bool(),
      intervall: S.obj({ arbeit_s: zahlPos(), pause_s: zahlPos(), runden: S.int({ minimum: 1, maximum: 1000 }) }),
      rir: S.num({ minimum: 0, maximum: 10 }), rpe: S.num({ minimum: 1, maximum: 10 }),
      erledigt: S.bool(), erledigt_am: ZEIT(),
      schmerz: S.aufzaehlung(["kein", "leicht", "deutlich"]),
      notiz: S.str({ maxLength: 2000 }),
    },
    pflicht: ["workout_uebung_id", "workout_id", "position", "satz_typ", "tracking"],
    eltern: [{ feld: "workout_uebung_id", tabelle: "workout_uebungen" }, { feld: "workout_id", tabelle: "workouts" }],
    pruefe: (_id, d) => {
      if (d["erledigt"] !== true) return [];
      const t = d["tracking"] as TrackingTyp;
      return fehlendeSatzwerte(t, d).map((f) => `Satz erledigt, aber Pflichtwert fehlt: ${f}`);
    },
  }),
  dTabelle({
    name: "koerperwerte", release: 1, beschreibung: "Gewicht, Körperfett, Maße", idRegel: uuidFelder,
    felder: {
      datum: DATUM(), zeit_am: ZEIT(), gewicht_kg: S.num({ minimum: 20, maximum: 500 }),
      koerperfett_pct: S.num({ minimum: 1, maximum: 80 }),
      masse_cm: S.obj(
        Object.fromEntries(["taille", "huefte", "brust", "oberarm_l", "oberarm_r", "oberschenkel_l", "oberschenkel_r", "wade_l", "wade_r"].map((k) => [k, S.num({ minimum: 5, maximum: 300 })])),
      ),
      quelle: S.aufzaehlung(["manuell", "health_connect"]), notiz: S.str({ maxLength: 2000 }),
    },
    pflicht: ["datum"],
  }),
  dTabelle({
    name: "fotos", release: 1, beschreibung: "Foto-Metadaten; Bilddaten bleiben auf dem Gerät", idRegel: uuidFelder,
    felder: {
      datum: DATUM(), ansicht: S.aufzaehlung(["vorne", "seite", "hinten"]), datei_ref: S.str({ maxLength: 500 }), nur_lokal: S.bool(),
    },
    pflicht: ["datum", "ansicht"],
  }),
  dTabelle({
    name: "fasten_plaene", release: 1, beschreibung: "Fastenplan (SCHEMA §5) inkl. Gate (nur Ergebnis)", idRegel: uuidFelder,
    felder: {
      typ: S.aufzaehlung(["kein", "adf", "fiveTwo", "tre", "custom"]),
      gueltig_ab: DATUM(), gueltig_bis: DATUM(),
      // Rhythmus ≥ 2: jeden Tag fasten ist nie zulässig (FACHGRUNDLAGEN §4, Opus-Abnahme 08.12.2026).
      adf: S.obj({ start_datum: DATUM(), rhythmus: S.int({ minimum: 2, maximum: 14 }) }, ["start_datum"]),
      fiveTwo: S.obj({ wochentage: S.liste(S.int({ minimum: 1, maximum: 7 })) }, ["wochentage"]),
      tre: S.obj({ essfenster_start: S.str({ pattern: "^\\d{2}:\\d{2}$" }), essfenster_ende: S.str({ pattern: "^\\d{2}:\\d{2}$" }) }, ["essfenster_start", "essfenster_ende"]),
      erinnerungen: S.obj({ aktiv: S.bool(), zeit: S.str({ pattern: "^\\d{2}:\\d{2}$" }) }, ["aktiv"]),
      gate: S.obj(
        {
          version: S.int({ minimum: 1 }), geprueft_am: DATUM(),
          ergebnis: S.aufzaehlung(["frei", "gesperrt", "aerztlich"]),
          bestaetigt_am: DATUM(), pausiert_seit: DATUM(), naechste_pruefung: DATUM(),
        },
        ["version", "geprueft_am", "ergebnis"],
      ),
    },
    pflicht: ["typ", "gueltig_ab"],
    // 5:2: keine zwei Fasttage hintereinander (auch So→Mo). Ausnahmen-Konflikte prüft training/fasten.ts pruefeFastenPlan.
    pruefe: (_id, d) => {
      const f = d["fiveTwo"] as { wochentage?: unknown } | undefined;
      const w = f && Array.isArray(f.wochentage) ? (f.wochentage as unknown[]) : [];
      if (new Set(w).size !== w.length) return ["fiveTwo.wochentage doppelt"];
      return w.some((x) => typeof x === "number" && w.includes((x % 7) + 1)) ? ["fiveTwo.wochentage benachbart (zwei Fasttage hintereinander)"] : [];
    },
  }),
  dTabelle({
    name: "fasten_ausnahmen", release: 1, beschreibung: "Einzeltag-Ausnahme; id = fa-DATUM", idRegel: det("^fa-\\d{4}-\\d{2}-\\d{2}$", "fa-2026-12-24"),
    felder: { datum: DATUM(), typ: S.aufzaehlung(["essen", "fasten"]) },
    pflicht: ["datum", "typ"],
    pruefe: (id, d) => (d["datum"] !== undefined && id !== `fa-${String(d["datum"])}` ? ["id passt nicht zu datum"] : []),
  }),
  dTabelle({
    name: "fasten_tage", release: 1, beschreibung: "Fastentag-Protokoll; id = ft-DATUM", idRegel: det("^ft-\\d{4}-\\d{2}-\\d{2}$", "ft-2026-12-24"),
    felder: { datum: DATUM(), geschafft: S.oderNull(S.bool()), kcal: zahlPos(), notiz: S.str({ maxLength: 2000 }) },
    pflicht: ["datum"],
    pruefe: (id, d) => (d["datum"] !== undefined && id !== `ft-${String(d["datum"])}` ? ["id passt nicht zu datum"] : []),
  }),
  dTabelle({
    name: "tagesziele", release: 2, beschreibung: "Tagesziele (SCHEMA §4), versioniert; id = tz-gueltig_ab", idRegel: det("^tz-\\d{4}-\\d{2}-\\d{2}$", "tz-2026-12-24"),
    felder: {
      gueltig_ab: DATUM(), profil: S.obj({}), bedarf_kcal: zahlPos(), ziel_modus: S.obj({}), esstag: S.obj({}), fasttag: S.obj({}),
      protein: S.obj({}), makro_anteile: S.obj({}), makro_anzeige: S.aufzaehlung(["gramm", "prozent", "beides"]), wasser_ml: zahlPos(),
    },
    pflicht: ["gueltig_ab"],
    pruefe: (id, d) => (d["gueltig_ab"] !== undefined && id !== `tz-${String(d["gueltig_ab"])}` ? ["id passt nicht zu gueltig_ab"] : []),
  }),
  dTabelle({
    name: "lebensmittel_eigen", release: 2, beschreibung: "Eigene Lebensmittel (SCHEMA §2), Nährwerte je 100 g/ml", idRegel: uuidFelder,
    felder: {
      name: S.str({ minLength: 1, maxLength: 120 }), je_100g: naehrwerte(), einheit: S.aufzaehlung(["g", "ml"]),
      quelle: S.aufzaehlung(["eigen"]), marke: S.str({ maxLength: 80 }), ean: S.str({ pattern: "^\\d{8,14}$" }), kopie_von: ID(),
      portionen: S.liste(S.obj({})),
    },
    pflicht: ["name", "je_100g", "einheit"],
  }),
  dTabelle({
    name: "mahlzeiten", release: 2, beschreibung: "Mahlzeiteneinträge: nur anlegen/soft-löschen, Nährwert-Snapshot", idRegel: uuidFelder,
    felder: {
      datum: DATUM(), slot: slot(), typ: S.aufzaehlung(["lebensmittel", "rezept", "schnell"]), zeit: S.str({ pattern: "^\\d{2}:\\d{2}$" }),
      lebensmittel_id: ID(), rezept_id: ID(), menge_g: zahlPos(), portion_id: S.str({ maxLength: 60 }), anzahl_portionen: zahlPos(),
      naehrwerte_snapshot: naehrwerte(),
    },
    pflicht: ["datum", "slot", "typ", "naehrwerte_snapshot"],
  }),
  dTabelle({
    name: "rezepte_eigen", release: 2, beschreibung: "Eigene Rezepte (SCHEMA §6)", idRegel: uuidFelder,
    felder: {
      titel: S.str({ minLength: 1, maxLength: 120 }), kategorie: slot(), portionen: S.num({ minimum: 0.25, maximum: 100 }), zeit_min: S.int({ minimum: 0, maximum: 1440 }),
      tags: S.liste(S.str({ maxLength: 40 })), zutaten: S.liste(S.obj({ lebensmittel_id: ID(), menge_g: zahlPos() }, ["lebensmittel_id", "menge_g"])),
      schritte: S.liste(S.str({ maxLength: 2000 })), tipp: S.str({ maxLength: 2000 }),
    },
    pflicht: ["titel", "zutaten"],
  }),
  dTabelle({
    name: "favoriten", release: 2, beschreibung: "Favoriten (SCHEMA §7)", idRegel: uuidFelder,
    felder: { objekt_typ: S.aufzaehlung(["lebensmittel", "rezept"]), objekt_id: ID(), hinzugefuegt_am: ZEIT(), sortierung: POS() },
    pflicht: ["objekt_typ", "objekt_id"],
  }),
  dTabelle({
    name: "mahlzeit_vorlagen", release: 2, beschreibung: "Mahlzeit-Vorlagen (SCHEMA §7)", idRegel: uuidFelder,
    felder: { name: S.str({ minLength: 1, maxLength: 80 }), slot: slot(), eintraege: S.liste(S.obj({})) },
    pflicht: ["name", "slot", "eintraege"],
  }),
  dTabelle({
    name: "geraete", release: 1, beschreibung: "Registrierte Geräte; vom Server gepflegt, für Clients lesend", idRegel: det("^.{1,80}$", "gerät-id"),
    nurServer: true,
    felder: {
      name: S.str({ minLength: 1, maxLength: 80 }), plattform: S.aufzaehlung(["android", "web"]), app_version: S.str({ maxLength: 40 }),
      user_schema: S.int({ minimum: 1 }), zuletzt_sync_am: ZEIT(), ha_user_id: S.str({ maxLength: 80 }),
    },
    pflicht: ["name", "plattform"],
  }),
];

function fmt(v: Verstoss): string {
  return `${v.pfad}: ${v.meldung}`;
}

export const TABELLEN: Readonly<Record<TabellenName, TabellenDef>> = Object.fromEntries(REGISTER.map((t) => [t.name, t])) as Record<TabellenName, TabellenDef>;
export const TABELLEN_NAMEN = REGISTER.map((t) => t.name);

export function tabellenDef(name: string): TabellenDef | undefined {
  return (TABELLEN as Record<string, TabellenDef | undefined>)[name];
}

/** Zeilenschema einer Tabelle (inkl. implizitem `geloescht`). Unbekannte Felder sind erlaubt. */
export function zeilenSchema(def: TabellenDef): Schema {
  return {
    type: "object",
    properties: { geloescht: S.bool(), ...def.felder },
    required: def.pflicht,
    additionalProperties: true,
  };
}

export function idPasst(def: TabellenDef, id: string): boolean {
  if (def.idRegel.art === "uuid") return UUID_RE.test(id);
  return new RegExp(def.idRegel.muster).test(id);
}

export interface PruefOptionen {
  /** Unbekannte Felder ablehnen (lokale Schreibzugriffe) statt erhalten (Fremdherkunft). */
  streng?: boolean;
  /** Pflichtfelder prüfen (nur sinnvoll bei vollständigen Zeilen). */
  pflicht?: boolean;
}

/** Prüft eine vollständige Zeile (ohne Metadaten). Gibt Fehlermeldungen zurück (leer = ok). */
export function pruefeZeile(tabelle: string, id: string, daten: Record<string, Json | undefined>, opt: PruefOptionen = {}): string[] {
  const def = tabellenDef(tabelle);
  if (!def) return opt.streng ? [`Unbekannte Tabelle: ${tabelle}`] : [];
  const fehler: string[] = [];
  if (!idPasst(def, id)) fehler.push(`ID passt nicht zur ID-Regel von ${tabelle}: ${id}`);
  const schema = zeilenSchema(def);
  if (opt.pflicht === false) delete schema.required;
  // null = „Feld geleert“: gilt für optionale Felder wie nicht vorhanden.
  const pflicht = new Set(def.pflicht);
  const bereinigt = Object.fromEntries(Object.entries(daten).filter(([k, v]) => v !== null || pflicht.has(k) || def.felder[k]?.type === undefined || (Array.isArray(def.felder[k]?.type) && (def.felder[k]!.type as string[]).includes("null"))));
  for (const v of validiere(schema, bereinigt)) fehler.push(fmt(v));
  if (opt.streng) {
    for (const k of Object.keys(daten)) if (!(k in schema.properties!)) fehler.push(`Unbekanntes Feld: ${k}`);
  }
  if (fehler.length === 0 && def.pruefe) fehler.push(...def.pruefe(id, daten as Record<string, unknown>));
  return fehler;
}
