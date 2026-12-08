import { describe, expect, it } from "./harness.ts";
import { berechneScheiben, istScheibenUebung, scheibenFuerSatz, stangengewicht } from "../src/training/index.ts";
import type { UebungsProfil } from "../src/training/index.ts";

type Teil = { kg: number; anzahl: number }[];
const t = (...x: [number, number][]): Teil => x.map(([kg, anzahl]) => ({ kg, anzahl }));

describe("Plate-Calculator Stange + Scheiben", () => {
  const tab: [string, number, number, Teil, number, boolean][] = [
    // [Name, Ziel, Stange, Scheiben je Seite, erreicht, exakt]
    ["nur Stange", 20, 20, t(), 20, true],
    ["60 kg", 60, 20, t([20, 1]), 60, true],
    ["100 kg", 100, 20, t([20, 2]), 100, true],
    ["142,5 kg", 142.5, 20, t([20, 3], [1.25, 1]), 142.5, true],
    ["102,5 kg (1,25er)", 102.5, 20, t([20, 2], [1.25, 1]), 102.5, true],
    ["101 kg: nächstliegend darunter", 101, 20, t([20, 2]), 100, false],
    ["102 kg: nächstliegend 102,5", 102, 20, t([20, 2], [1.25, 1]), 102.5, false],
    ["15-kg-Stange 40 kg", 40, 15, t([10, 1], [2.5, 1]), 40, true],
    ["10-kg-Stange 30 kg", 30, 10, t([10, 1]), 30, true],
    ["21,25 kg: 0,625 je Seite liegt genau zwischen 0 und 1,25 -> wenigste Scheiben (keine)", 21.25, 20, t(), 20, false],
  ];
  for (const [name, ziel, stange, soll, erreicht, exakt] of tab) {
    it(name, () => {
      const r = berechneScheiben(ziel, "stange+scheiben", stange);
      expect(r.ok).toBe(true);
      expect(r.pro_seite).toEqual(soll);
      expect(r.erreicht_kg).toBe(erreicht);
      expect(r.exakt).toBe(exakt);
      expect(r.seiten).toBe(2);
    });
  }
  it("unter der Stange", () => {
    const r = berechneScheiben(15, "stange+scheiben", 20);
    expect(r.ok).toBe(false);
    expect(r.fehler).toBe("unter_stange");
    expect(r.erreicht_kg).toBe(20);
  });
  it("ungültige Eingaben", () => {
    expect(berechneScheiben(-1, "stange+scheiben", 20).fehler).toBe("ziel_ungueltig");
    expect(berechneScheiben(Number.NaN, "stange+scheiben", 20).fehler).toBe("ziel_ungueltig");
    expect(berechneScheiben(5000, "stange+scheiben", 20).fehler).toBe("zu_gross");
    expect(berechneScheiben(60, "stange+scheiben", 20, { scheiben: [] }).fehler).toBe("keine_scheiben");
    expect(berechneScheiben(60, "stange+scheiben", 20, { scheiben: [0, -5] }).fehler).toBe("keine_scheiben");
  });
  it("konfigurierbare Scheiben: Heimsatz 10/5/2,5/1,25", () => {
    const r = berechneScheiben(100, "stange+scheiben", 20, { scheiben: [10, 5, 2.5, 1.25] });
    expect(r.pro_seite).toEqual(t([10, 4]));
    expect(r.exakt).toBe(true);
  });
  it("begrenzte Paare: nur 1 Paar 20, 2 Paar 5", () => {
    const r = berechneScheiben(120, "stange+scheiben", 20, { scheiben: [{ kg: 20, paare: 1 }, { kg: 5, paare: 2 }] });
    expect(r.pro_seite).toEqual(t([20, 1], [5, 2]));
    expect(r.erreicht_kg).toBe(80);
    expect(r.exakt).toBe(false);
    expect(r.differenz_kg).toBe(-40);
  });
  it("kein Greedy: Scheiben 3 und 2, je Seite 4 kg -> 2+2", () => {
    const r = berechneScheiben(8, "stange+scheiben", 0, { scheiben: [3, 2] });
    expect(r.pro_seite).toEqual(t([2, 2]));
    expect(r.exakt).toBe(true);
  });
  it("Gleichstand zwischen Summen: wenigste Scheiben", () => {
    const r = berechneScheiben(30, "stange+scheiben", 0, { scheiben: [5, 2.5, 1.25] });
    expect(r.pro_seite).toEqual(t([5, 3]));
  });
});

describe("Plate-Calculator scheiben-einseitig (Landmine)", () => {
  const tab: [number, Teil, number][] = [
    [25, t([25, 1]), 25],
    [27.5, t([25, 1], [2.5, 1]), 27.5],
    [0, t(), 0],
    [52.5, t([25, 2], [2.5, 1]), 52.5],
  ];
  for (const [ziel, soll, erreicht] of tab) {
    it(`${ziel} kg`, () => {
      const r = berechneScheiben(ziel, "scheiben-einseitig", 0);
      expect(r.seiten).toBe(1);
      expect(r.pro_seite).toEqual(soll);
      expect(r.erreicht_kg).toBe(erreicht);
      expect(r.exakt).toBe(true);
    });
  }
  it("Ziel unter der Stange ist hier kein Fehler (Wert ohne Stange)", () => {
    expect(berechneScheiben(10, "scheiben-einseitig", 20).ok).toBe(true);
  });
});

describe("Automatik je Übung", () => {
  const stange = (m: UebungsProfil["gewicht_eingabe"], extra: Partial<UebungsProfil> = {}): UebungsProfil => ({ tracking: "gewicht_wdh", gewicht_eingabe: m, ...extra });
  it("nur bei scheiben-Übungen", () => {
    expect(scheibenFuerSatz(stange("gesamt"), 50)).toBeNull();
    expect(scheibenFuerSatz(stange("pro-hand"), 20)).toBeNull();
    expect(scheibenFuerSatz({ tracking: "wdh" }, 20)).toBeNull();
    expect(scheibenFuerSatz(stange("stange+scheiben"), 100)?.pro_seite).toEqual(t([20, 2]));
    expect(scheibenFuerSatz(stange("scheiben-einseitig"), 25)?.seiten).toBe(1);
    expect(istScheibenUebung(stange("stange+scheiben"))).toBe(true);
    expect(istScheibenUebung(stange("gesamt"))).toBe(false);
  });
  it("Snapshot-Modus des Satzes schlägt Übungsmodus", () => {
    expect(scheibenFuerSatz(stange("gesamt"), 100, undefined, { modus: "stange+scheiben" })?.ok).toBe(true);
    expect(scheibenFuerSatz(stange("stange+scheiben"), 100, undefined, { modus: "gesamt" })).toBeNull();
  });
  it("Stange: Einstellung > Übung > Konfiguration > 20", () => {
    expect(stangengewicht({ stangengewicht_kg: 15 }, { stangengewicht_kg: 10 }, { stange_kg: 25 })).toBe(10);
    expect(stangengewicht({ stangengewicht_kg: 15 }, null, { stange_kg: 25 })).toBe(15);
    expect(stangengewicht({ stangengewicht_kg: null }, undefined, { stange_kg: 25 })).toBe(25);
    expect(stangengewicht({}, undefined, undefined)).toBe(20);
    expect(scheibenFuerSatz(stange("stange+scheiben", { stangengewicht_kg: 15 }), 40)?.stange_kg).toBe(15);
  });
});
