import { describe, expect, it } from "./harness.ts";
import { BEISPIELE } from "./beispiele.ts";
import { TABELLEN, TABELLEN_NAMEN, pruefeZeile, tabellenDef, zeilenSchema } from "../src/model/tables.ts";
import { S, validiere } from "../src/model/jsonschema.ts";
import { SETTINGS } from "../src/model/settings.ts";
import { fehlendeSatzwerte, TRACKING, TRACKING_TYPEN } from "../src/model/tracking.ts";
import { erzeugeTabellenJson } from "../src/schema-export.ts";
import type { Json } from "../src/util/json.ts";

const daten = (n: keyof typeof BEISPIELE): Record<string, Json | undefined> => ({ ...(BEISPIELE[n].daten as Record<string, Json | undefined>) });

describe("Tabellen laut datenmodell.md", () => {
  it("alle Tabellen aus §3 sind vorhanden", () => {
    const erwartet = ["settings", "orte", "uebung_einstellungen", "eigene_uebungen", "beschwerden", "plaene", "plan_einheiten", "plan_eintraege", "workouts", "workout_uebungen", "saetze", "koerperwerte", "fotos", "fasten_plaene", "fasten_ausnahmen", "fasten_tage", "tagesziele", "lebensmittel_eigen", "mahlzeiten", "rezepte_eigen", "favoriten", "mahlzeit_vorlagen", "geraete"];
    expect([...TABELLEN_NAMEN].sort()).toEqual([...erwartet].sort());
  });
  it("jede Beispielzeile ist gültig (Typen ↔ Schema konsistent)", () => {
    for (const n of TABELLEN_NAMEN) {
      const b = BEISPIELE[n];
      expect(pruefeZeile(n, b.id, b.daten as Record<string, Json>, { streng: true })).toEqual([]);
    }
  });
  it("Pflichtfelder (fett im Modell) werden erzwungen", () => {
    for (const n of TABELLEN_NAMEN) {
      for (const p of TABELLEN[n].pflicht) {
        const d = daten(n);
        delete d[p];
        const f = pruefeZeile(n, BEISPIELE[n].id, d as Record<string, Json>);
        expect(f.some((m) => m.startsWith(`/${p}:`))).toBe(true);
      }
    }
  });
  it("Aufzählungen und Wertebereiche", () => {
    expect(pruefeZeile("workouts", BEISPIELE.workouts.id, { ...daten("workouts"), status: "kaputt" } as Record<string, Json>)).not.toHaveLength(0);
    expect(pruefeZeile("workouts", BEISPIELE.workouts.id, { ...daten("workouts"), gefuehl: 6 } as Record<string, Json>)).not.toHaveLength(0);
    expect(pruefeZeile("workouts", BEISPIELE.workouts.id, { ...daten("workouts"), datum: "15.01.2027" } as Record<string, Json>)).not.toHaveLength(0);
    expect(pruefeZeile("saetze", BEISPIELE.saetze.id, { ...daten("saetze"), tracking: "unbekannt" } as Record<string, Json>)).not.toHaveLength(0);
  });
  it("null leert optionale Felder, nicht Pflichtfelder", () => {
    expect(pruefeZeile("workouts", BEISPIELE.workouts.id, { ...daten("workouts"), notiz: null } as Record<string, Json>)).toEqual([]);
    expect(pruefeZeile("workouts", BEISPIELE.workouts.id, { ...daten("workouts"), datum: null } as Record<string, Json>)).not.toHaveLength(0);
  });
  it("Unbekannte Felder: streng lehnt ab, sonst bleiben sie erlaubt", () => {
    const d = { ...daten("plaene"), zukunft: 1 } as Record<string, Json>;
    expect(pruefeZeile("plaene", BEISPIELE.plaene.id, d)).toEqual([]);
    expect(pruefeZeile("plaene", BEISPIELE.plaene.id, d, { streng: true })).toEqual(["Unbekanntes Feld: zukunft"]);
  });
  it("ID-Regeln: UUID, deterministische IDs, Datum passt zur ID", () => {
    expect(pruefeZeile("workouts", "keine-uuid", daten("workouts") as Record<string, Json>)).not.toHaveLength(0);
    expect(pruefeZeile("fasten_tage", "ft-2027-01-03", daten("fasten_tage") as Record<string, Json>)).toEqual(["id passt nicht zu datum"]);
    expect(pruefeZeile("fasten_tage", "tag", daten("fasten_tage") as Record<string, Json>)).not.toHaveLength(0);
    expect(pruefeZeile("eigene_uebungen", "kniebeuge", daten("eigene_uebungen") as Record<string, Json>)).not.toHaveLength(0);
  });
  it("Beschwerden-Profil enthält keinen Freitext (nur ID-artige Werte)", () => {
    const frei = { ...daten("beschwerden"), antworten: { q1: "Mein Knie tut seit Montag beim Treppensteigen weh" } };
    expect(pruefeZeile("beschwerden", BEISPIELE.beschwerden.id, frei as Record<string, Json>)).not.toHaveLength(0);
    const freiKey = { ...daten("beschwerden"), antworten: { "Mein Knie tut weh": "o1" } };
    expect(pruefeZeile("beschwerden", BEISPIELE.beschwerden.id, freiKey as Record<string, Json>)).not.toHaveLength(0);
    expect(pruefeZeile("beschwerden", BEISPIELE.beschwerden.id, { ...daten("beschwerden"), notiz: "x" } as Record<string, Json>, { streng: true })).toEqual(["Unbekanntes Feld: notiz"]);
  });
  it("Eltern-Beziehungen verweisen auf vorhandene Tabellen mit Feld im Schema", () => {
    for (const n of TABELLEN_NAMEN) for (const e of TABELLEN[n].eltern) {
      expect(tabellenDef(e.tabelle)).toBeTruthy();
      expect(Object.keys(TABELLEN[n].felder)).toContain(e.feld);
    }
  });
});

describe("Tracking-Typen (§4)", () => {
  it("Pflichtwerte je Typ", () => {
    expect(TRACKING.gewicht_wdh.pflicht).toEqual(["gewicht_kg", "wdh"]);
    expect(TRACKING.assistiert.pflicht).toEqual(["wdh", "hilfe_kg"]);
    expect(TRACKING.distanz_zeit.pflicht).toEqual(["distanz_m", "zeit_s"]);
    expect(TRACKING.koerpergewicht_plus.pflicht).toEqual(["wdh"]);
    expect(TRACKING_TYPEN).toHaveLength(9);
  });
  it("erledigter Satz braucht Pflichtwerte seines Typs; offener Satz nicht", () => {
    const basis = { ...daten("saetze") };
    for (const t of TRACKING_TYPEN) {
      const satz = { workout_uebung_id: basis["workout_uebung_id"], workout_id: basis["workout_id"], position: "a0", satz_typ: "arbeit", tracking: t, erledigt: true } as Record<string, Json>;
      const f = pruefeZeile("saetze", BEISPIELE.saetze.id, satz);
      expect(f).toHaveLength(TRACKING[t].pflicht.length);
      expect(pruefeZeile("saetze", BEISPIELE.saetze.id, { ...satz, erledigt: false })).toEqual([]);
      for (const p of TRACKING[t].pflicht) satz[p] = 1;
      expect(pruefeZeile("saetze", BEISPIELE.saetze.id, satz)).toEqual([]);
    }
    expect(fehlendeSatzwerte("gewicht_wdh", { wdh: 5 })).toEqual(["gewicht_kg"]);
  });
});

describe("Einstellungen", () => {
  it("jeder Standardwert erfüllt sein eigenes Schema", () => {
    for (const [k, d] of Object.entries(SETTINGS)) {
      if (d.standard === null) continue;
      expect(validiere(d.schema, d.standard)).toEqual([]);
      expect(pruefeZeile("settings", k, { wert: d.standard })).toEqual([]);
    }
  });
  it("ungültige Werte und unbekannte Schlüssel", () => {
    expect(pruefeZeile("settings", "einheit", { wert: "stone" })).not.toHaveLength(0);
    expect(pruefeZeile("settings", "wochenziel", { wert: 0 })).not.toHaveLength(0);
    expect(pruefeZeile("settings", "gibtsnicht", { wert: 1 })).not.toHaveLength(0);
  });
});

describe("JSON-Schema-Validator", () => {
  it("Teilmenge", () => {
    expect(validiere(S.int({ minimum: 1 }), 1.5)).not.toHaveLength(0);
    expect(validiere(S.liste(S.str()), ["a", 1])).toHaveLength(1);
    expect(validiere(S.obj({ a: S.str() }, ["a"]), {})).toHaveLength(1);
    expect(validiere(S.abbildung(S.int()), { x: 1, y: "z" })).toHaveLength(1);
    expect(validiere(S.oderNull(S.str()), null)).toEqual([]);
    expect(validiere(S.aufzaehlung(["a"]), "b")).toHaveLength(1);
  });
});

describe("schema/tables.json", () => {
  it("Generator ist deterministisch und vollständig", () => {
    const a = JSON.stringify(erzeugeTabellenJson());
    expect(a).toBe(JSON.stringify(erzeugeTabellenJson()));
    const j = erzeugeTabellenJson();
    expect(Object.keys(j.tabellen)).toHaveLength(TABELLEN_NAMEN.length);
    expect(j.user_schema).toBe(1);
    expect(j.tabellen["saetze"]!.schema.required).toContain("tracking");
    expect(JSON.parse(a).tabellen.fasten_tage.id_regel.muster).toBe("^ft-\\d{4}-\\d{2}-\\d{2}$");
    expect(zeilenSchema(TABELLEN.orte).additionalProperties).toBe(true);
  });
});
