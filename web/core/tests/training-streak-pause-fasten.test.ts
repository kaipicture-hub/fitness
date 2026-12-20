import { describe, expect, it } from "./harness.ts";
import {
  addiereTage, anpassePause, durchschnittKcal, fastenKonflikte, fastenSerie, isoWochentag, pauseDauer, pruefeAusnahme,
  tagestyp, tagNummer, wochenStart, wochenStreak,
} from "../src/training/index.ts";
import type { FastenPlanEin, PauseQuellen } from "../src/training/index.ts";
/** A6.1: Fasttage nur mit erfülltem Gate. */
const GATE_OK = { version: 2, geprueft_am: "2026-01-01", ergebnis: "frei", naechste_pruefung: "2099-01-01" } as const;

describe("Datumsrechnung", () => {
  it("ISO-Wochentag", () => {
    const t: [string, number][] = [["2026-12-07", 1], ["2026-12-08", 2], ["2026-12-13", 7], ["2000-02-29", 2], ["1970-01-01", 4], ["2026-12-31", 4], ["2027-01-03", 7]];
    for (const [d, w] of t) expect(isoWochentag(d)).toBe(w);
  });
  it("Wochenstart (Montag)", () => {
    const t: [string, string][] = [["2026-12-07", "2026-12-07"], ["2026-12-13", "2026-12-07"], ["2027-01-03", "2026-12-28"], ["2024-03-01", "2024-02-26"]];
    for (const [d, w] of t) expect(wochenStart(d)).toBe(w);
  });
  it("addiereTage über Monats-/Schaltjahr", () => {
    expect(addiereTage("2028-02-28", 2)).toBe("2028-03-01");
    expect(addiereTage("2026-12-31", 1)).toBe("2027-01-01");
    expect(addiereTage("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("ungültige Daten werfen", () => {
    for (const d of ["2026-13-01", "2026-02-30", "26-12-01", "", "2026-12-1"]) expect(() => tagNummer(d)).toThrow();
    expect(() => tagestyp("kaputt", null)).toThrow();
  });
});

describe("Wochen-Streak (zusätzlich zu Golden)", () => {
  it("Struktur diese_woche", () => {
    const s = wochenStreak(["2026-12-07", "2026-12-08"], "2026-12-09", 3);
    expect(s.diese_woche).toEqual({ start: "2026-12-07", anzahl: 2, ziel: 3, erfuellt: false });
    expect(s.aktuell).toBe(0);
  });
  it("Ziel < 1 wird zu 1", () => {
    expect(wochenStreak(["2026-12-07"], "2026-12-09", 0).aktuell).toBe(1);
  });
  it("Daten in der Zukunft stören nicht", () => {
    expect(wochenStreak(["2026-12-21"], "2026-12-09", 1).aktuell).toBe(0);
  });
});

describe("Pausentimer", () => {
  const q = (x: Partial<PauseQuellen> = {}): PauseQuellen => ({ tracking: "gewicht_wdh", standard_je_typ: { gewicht_wdh: 120, zeit: 45 }, auto: true, ...x });
  const tab: [string, Partial<PauseQuellen>, number | null][] = [
    ["Standard je Typ", {}, 120],
    ["anderer Typ", { tracking: "zeit" }, 45],
    ["Typ ohne Standard -> 90", { tracking: "assistiert" }, 90],
    ["Einstellung der Übung schlägt Standard", { einstellung_pause_s: 150 }, 150],
    ["Training-Übung schlägt Einstellung", { einstellung_pause_s: 150, workout_uebung_pause_s: 60 }, 60],
    ["0 s ist gültig (keine Wartezeit)", { workout_uebung_pause_s: 0 }, 0],
    ["Aufwärmsatz halb", { satz_typ: "aufwaerm" }, 60],
    ["Aufwärmsatz mindestens 30 s", { satz_typ: "aufwaerm", workout_uebung_pause_s: 40 }, 30],
    ["Aufwärmsatz nie länger als voll", { satz_typ: "aufwaerm", workout_uebung_pause_s: 20 }, 20],
    ["auto aus", { auto: false }, null],
    ["letzter Satz des Trainings", { letzter_satz_des_trainings: true }, null],
    ["ungültiger Wert wird übergangen", { workout_uebung_pause_s: -5 }, 120],
    ["Obergrenze 3600", { workout_uebung_pause_s: 99999 }, 3600],
  ];
  for (const [name, x, e] of tab) it(name, () => expect(pauseDauer(q(x))).toBe(e));
  it("±15 s mit Grenzen", () => {
    expect(anpassePause(60, 15)).toBe(75);
    expect(anpassePause(10, -15)).toBe(0);
    expect(anpassePause(3595, 15)).toBe(3600);
  });
});

describe("Fasten zusätzlich", () => {
  const adf: FastenPlanEin = { typ: "adf", gate: GATE_OK, adf: { start_datum: "2026-12-01" } };
  it("zwei Geräte setzen kollidierende Ausnahmen -> fastenKonflikte findet sie", () => {
    const ausn = [{ datum: "2026-12-04", typ: "fasten" as const }];
    expect(fastenKonflikte(adf, ausn, "2026-12-01", "2026-12-10")).toEqual(["2026-12-03", "2026-12-04"]);
    expect(fastenKonflikte(adf, [], "2026-12-01", "2026-12-31")).toEqual([]);
  });
  it("ADF ohne Ausnahmen erzeugt nie zwei Fasttage hintereinander (365 Tage, Rhythmen 2–7)", () => {
    for (const r of [2, 3, 4, 5, 6, 7, 1, 0]) {
      expect(fastenKonflikte({ typ: "adf", gate: GATE_OK, adf: { start_datum: "2026-01-01", rhythmus: r } }, [], "2026-01-01", "2026-12-31")).toEqual([]);
    }
  });
  it("5:2 mit Mo+Do hat keine Konflikte; Mo+Di hätte welche (Validierung der Planauswahl liegt bei der UI)", () => {
    expect(fastenKonflikte({ typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [1, 4] } }, [], "2026-12-01", "2026-12-31")).toEqual([]);
    expect(fastenKonflikte({ typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [1, 2] } }, [], "2026-12-07", "2026-12-13")).toEqual(["2026-12-07"]);
  });
  it("Sonntag+Montag (Wochenwechsel) sind Konflikt", () => {
    expect(fastenKonflikte({ typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [7, 1] } }, [], "2026-12-06", "2026-12-14")).toEqual(["2026-12-06", "2026-12-13"]);
  });
  it("Ausnahmen-Prüfung liefert Konflikttag", () => {
    expect(pruefeAusnahme(adf, [], { datum: "2026-12-04", typ: "fasten" })).toEqual({ ok: false, fehler: "aufeinanderfolgende_fasttage", konflikt_datum: "2026-12-03" });
    expect(pruefeAusnahme(adf, [], { datum: "kaputt", typ: "fasten" })).toEqual({ ok: false, fehler: "datum_ungueltig" });
  });
  it("Wochen-Ø (ADF 500/1962 -> 1231, FACHGRUNDLAGEN-Beispiel)", () => {
    expect(durchschnittKcal(adf, 1962, 500)).toBe(1231);
    expect(durchschnittKcal({ typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [1, 4] } }, 2100, 500)).toBe(1643);
    expect(durchschnittKcal({ typ: "tre" }, 2100, 500)).toBe(2100);
    expect(durchschnittKcal(null, 2100, 500)).toBe(2100);
    expect(durchschnittKcal({ typ: "adf", gate: GATE_OK, adf: { start_datum: "2026-12-01", rhythmus: 3 } }, 2100, 500)).toBe(1567);
  });
  it("Fastenserie wie Add-on v0.3", () => {
    // Fasttage: 12-01, 12-03, 12-05, 12-07, 12-09
    const t = (d: string, g: boolean | null) => ({ datum: d, geschafft: g });
    expect(fastenSerie(adf, [], [t("2026-12-01", true), t("2026-12-03", true), t("2026-12-05", true), t("2026-12-07", true)], "2026-12-08")).toBe(4);
    expect(fastenSerie(adf, [], [t("2026-12-01", true), t("2026-12-03", false), t("2026-12-05", true), t("2026-12-07", true)], "2026-12-08")).toBe(2);
    expect(fastenSerie(adf, [], [t("2026-12-05", true), t("2026-12-07", true)], "2026-12-09")).toBe(2); // heute offen
    expect(fastenSerie(adf, [], [t("2026-12-05", true), t("2026-12-07", true), t("2026-12-09", true)], "2026-12-09")).toBe(3);
    expect(fastenSerie(adf, [], [], "2026-12-08")).toBe(0);
    expect(fastenSerie(null, [], [], "2026-12-08")).toBe(0);
  });
});
