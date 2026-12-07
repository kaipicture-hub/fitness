/** Typisierte Beispielzeilen je Tabelle: beweisen zur Übersetzungszeit, dass die Typen die Pflichtfelder tragen. */
import type { TabellenName, TabellenTypen } from "../src/model/types.ts";

const U = "0193a1b2-c3d4-7abc-8def-0123456789ab";
export const U2 = "0193a1b2-c3d4-7abc-8def-0123456789ac";
export const U3 = "0193a1b2-c3d4-7abc-8def-0123456789ad";

type Beispiele = { [T in TabellenName]: { id: string; daten: Omit<TabellenTypen[T], "id"> } };

export const BEISPIELE: Beispiele = {
  settings: { id: "wochenziel", daten: { wert: 4 } },
  orte: { id: U, daten: { name: "Zuhause", art: "zuhause", equipment: ["kurzhantel", "matte"], stangen: { lh: 20, sz: 10, trap: 25, multipresse: null }, scheiben_kg: [1.25, 2.5, 5] } },
  uebung_einstellungen: { id: "bankdruecken-lh", daten: { favorit: true, anpassung_nutzen: null, gewicht_schritt_kg: 2.5, seite_zuerst: "links" } },
  eigene_uebungen: { id: `own-${U}`, daten: { name: "Meine Rudern", tracking: "gewicht_wdh", typ: "kraft", gewicht_eingabe: "pro-hand", muscles: { primary: ["lats"], secondary: ["biceps"] } } },
  beschwerden: { id: U, daten: { condition_id: "schulter-impingement", seite: "links", antworten: { q1: "o2" }, aktiv: true, quelle: "chip", erfasst_am: 1_800_000_000_000, stopp_bestaetigt: { h1: 1_800_000_000_000 } } },
  plaene: { id: U, daten: { name: "Ganzkörper 3x", ziel: "kraft", aktiv: true, quelle: "vorlage:gk3", position: "a0" } },
  plan_einheiten: { id: U, daten: { plan_id: U2, name: "Tag A", position: "a0", wochentag_hinweis: 1 } },
  plan_eintraege: {
    id: U,
    daten: {
      einheit_id: U2, uebung_id: "kniebeuge", position: "a0",
      block: { typ: "superset", gruppe: "A", runden: 3 },
      saetze: [{ typ: "aufwaerm", ziel: { wdh_min: 8, wdh_max: 8, gewicht_kg: 20 } }, { typ: "arbeit", ziel: { wdh_min: 5, wdh_max: 8, rir: 2 } }],
      progression: { regel: "doppel", schritt_kg: 2.5, wdh_bereich: [5, 8] },
    },
  },
  workouts: { id: U, daten: { gestartet_am: 1_800_000_000_000, datum: "2027-01-15", zeitzone: "Europe/Berlin", status: "aktiv", gefuehl: 4 } },
  workout_uebungen: { id: U, daten: { workout_id: U2, uebung_id: "kniebeuge", position: "a0", status_beim_start: "vorsicht" } },
  saetze: { id: U, daten: { workout_uebung_id: U2, workout_id: U3, position: "a0", satz_typ: "arbeit", tracking: "gewicht_wdh", gewicht_modus: "stange+scheiben", seite: null, gewicht_kg: 80, wdh: 5, rir: 2, erledigt: true, erledigt_am: 1_800_000_000_000, schmerz: "kein" } },
  koerperwerte: { id: U, daten: { datum: "2027-01-15", gewicht_kg: 82.4, koerperfett_pct: 18.5, masse_cm: { taille: 88, oberarm_l: 36 }, quelle: "manuell" } },
  fotos: { id: U, daten: { datum: "2027-01-15", ansicht: "vorne", nur_lokal: true } },
  fasten_plaene: { id: U, daten: { typ: "adf", gueltig_ab: "2027-01-01", adf: { start_datum: "2027-01-01", rhythmus: 2 }, gate: { version: 2, geprueft_am: "2027-01-01", ergebnis: "frei", naechste_pruefung: "2028-01-01" } } },
  fasten_ausnahmen: { id: "fa-2027-01-02", daten: { datum: "2027-01-02", typ: "essen" } },
  fasten_tage: { id: "ft-2027-01-02", daten: { datum: "2027-01-02", geschafft: null, kcal: 520 } },
  tagesziele: { id: "tz-2027-01-01", daten: { gueltig_ab: "2027-01-01", bedarf_kcal: 2400, makro_anzeige: "beides" } },
  lebensmittel_eigen: { id: U, daten: { name: "Haferflocken", je_100g: { kcal: 370, protein_g: 13, fett_g: 7, kh_g: 59, ballaststoffe_g: 10 }, einheit: "g" } },
  mahlzeiten: { id: U, daten: { datum: "2027-01-02", slot: "mittag", typ: "schnell", naehrwerte_snapshot: { kcal: 500, protein_g: 30 } } },
  rezepte_eigen: { id: U, daten: { titel: "Quark-Bowl", zutaten: [{ lebensmittel_id: U2, menge_g: 250 }], kategorie: "snack" } },
  favoriten: { id: U, daten: { objekt_typ: "rezept", objekt_id: U2 } },
  mahlzeit_vorlagen: { id: U, daten: { name: "Standard-Frühstück", slot: "fruehstueck", eintraege: [] } },
  geraete: { id: "geraet-1", daten: { name: "Pixel", plattform: "android", user_schema: 1 } },
};
