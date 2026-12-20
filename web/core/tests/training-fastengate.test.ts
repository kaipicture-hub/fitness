import { describe, expect, it } from "./harness.ts";
import { bewerteFastenGate, bmiVon, erstelleGate, fastenErlaubt, pruefeAusnahme } from "../src/training/index.ts";

const NEIN = { schwangerschaft: "nein", essstoerung: "nein", diabetes_typ1: "nein", diabetes_unterzucker: "nein", medikamente_essen: "nein", erkrankung: "nein", op_gewichtsverlust: "nein" } as const;

describe("Fasten-Gate: Datensatz und Freigabe (A6.1)", () => {
  it("BMI aus Gewicht und Größe", () => {
    expect(bmiVon(70, 170)?.toFixed(1)).toBe("24.2");
    expect(bmiVon(0, 170)).toBe(null);
  });
  it("frei: Datensatz nur mit Ergebnis, 12 Monate bis zur nächsten Prüfung, keine Antworten", () => {
    const g = erstelleGate(bewerteFastenGate({ alter: 40, bmi: 24, antworten: NEIN }), "2026-12-09");
    expect(g).toEqual({ version: 2, geprueft_am: "2026-12-09", ergebnis: "frei", naechste_pruefung: "2027-12-09" });
    expect(fastenErlaubt(g, "2026-12-10")).toBe(true);
    expect(fastenErlaubt(g, "2027-12-10")).toBe(false);
  });
  it("aerztlich: ohne Bestätigung kein Datensatz; mit Unterzucker-Risiko auch Dosis-Bestätigung nötig", () => {
    const b = bewerteFastenGate({ alter: 66, bmi: 24, antworten: { ...NEIN, diabetes_unterzucker: "ja" } });
    expect(b.bestaetigungen).toEqual(["aerztlich", "dosis"]);
    expect(erstelleGate(b, "2026-12-09")).toBe(null);
    expect(erstelleGate(b, "2026-12-09", ["aerztlich"])).toBe(null);
    const g = erstelleGate(b, "2026-12-09", ["aerztlich", "dosis"]);
    expect(g?.bestaetigt_am).toBe("2026-12-09");
    expect(fastenErlaubt(g, "2026-12-09")).toBe(true);
  });
  it("gesperrt/unvollständig: kein Datensatz bzw. Sperre; Ausnahme 'fasten' abgelehnt ohne Gate", () => {
    expect(erstelleGate(bewerteFastenGate({ alter: null, bmi: 24, antworten: NEIN }), "2026-12-09")).toBe(null);
    const s = erstelleGate(bewerteFastenGate({ alter: 30, bmi: 17, antworten: NEIN }), "2026-12-09");
    expect(s?.ergebnis).toBe("gesperrt");
    const plan = { typ: "adf", adf: { start_datum: "2026-12-01" } } as const;
    expect(pruefeAusnahme(plan, [], { datum: "2026-12-04", typ: "fasten" })).toEqual({ ok: false, fehler: "gate_offen" });
    expect(pruefeAusnahme({ ...plan, gate: s! }, [], { datum: "2026-12-04", typ: "fasten" })).toEqual({ ok: false, fehler: "gesperrt" });
  });
});
