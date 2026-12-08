import { describe, expect, it } from "./harness.ts";
import { berechneRekorde, prSaetze, pruefeRekorde, rekordKandidaten } from "../src/training/index.ts";
import type { PrArt, RekordSatz, Rekorde, UebungsProfil } from "../src/training/index.ts";

const BANK: UebungsProfil = { tracking: "gewicht_wdh", gewicht_eingabe: "gesamt" };
let n = 0;
const S = (datum: string, p: Partial<RekordSatz>): RekordSatz => ({ id: `s${++n}`, datum, erledigt: true, satz_typ: "arbeit", erledigt_am: n, ...p });
const arten = (t: { art: PrArt }[]): PrArt[] => t.map((x) => x.art).sort();

describe("PR-Arten Gewichtsübung", () => {
  const folge: [string, Partial<RekordSatz> & { datum?: string }, PrArt[]][] = [
    ["erster Satz setzt nur die Basis", { gewicht_kg: 80, wdh: 5 }, []],
    ["mehr Wdh bei gleichem Gewicht", { gewicht_kg: 80, wdh: 6 }, ["max_e1rm", "max_satzvolumen", "max_wdh_je_gewicht"]],
    ["höheres Gewicht", { gewicht_kg: 82.5, wdh: 5 }, ["max_e1rm", "max_gewicht"]],
    ["gleichziehen zählt nicht", { gewicht_kg: 82.5, wdh: 5 }, []],
    ["Aufwärmsatz zählt nicht", { gewicht_kg: 100, wdh: 1, satz_typ: "aufwaerm" }, []],
    ["nicht erledigt zählt nicht", { gewicht_kg: 100, wdh: 1, erledigt: false }, []],
    ["leichter und weniger: nichts", { gewicht_kg: 60, wdh: 5 }, []],
    ["mehr Volumen mit leichterem Gewicht", { gewicht_kg: 70, wdh: 10 }, ["max_satzvolumen"]],
    ["Wdh-Rekord bei zweitem Gewicht 82,5", { gewicht_kg: 82.5, wdh: 6 }, ["max_e1rm", "max_wdh_je_gewicht"]],
    ["11 Wdh: kein e1RM (außerhalb Bereich), Volumen höher", { gewicht_kg: 70, wdh: 11 }, ["max_satzvolumen", "max_wdh_je_gewicht"]],
  ];
  it("Sequenz", () => {
    let r: Rekorde = {};
    for (const [name, p, erwartet] of folge) {
      const res = pruefeRekorde(BANK, r, S("2026-12-01", p));
      expect(arten(res.treffer)).toEqual(erwartet);
      r = res.rekorde;
      void name;
    }
    expect(r.max_gewicht?.wert).toBe(82.5);
    expect(r.max_e1rm?.wert).toBe(99); // 82,5 × (1 + 6/30)
    expect(r.max_satzvolumen?.wert).toBe(770); // 70 × 11
    expect(r.max_wdh_je_gewicht?.["82.5"]?.wert).toBe(6);
  });
  it("Treffer enthält vorher/neu/Gewicht", () => {
    const basis = berechneRekorde(BANK, [S("2026-12-01", { gewicht_kg: 80, wdh: 5 })]);
    const res = pruefeRekorde(BANK, basis, S("2026-12-08", { gewicht_kg: 80, wdh: 6 }));
    const t = res.treffer.find((x) => x.art === "max_wdh_je_gewicht")!;
    expect(t.wert).toBe(6);
    expect(t.vorher).toBe(5);
    expect(t.gewicht_kg).toBe(80);
  });
  it("pruefeRekorde verändert den Eingabestand nicht", () => {
    const basis = berechneRekorde(BANK, [S("2026-12-01", { gewicht_kg: 80, wdh: 5 })]);
    const kopie = JSON.stringify(basis);
    pruefeRekorde(BANK, basis, S("2026-12-02", { gewicht_kg: 90, wdh: 5 }));
    expect(JSON.stringify(basis)).toBe(kopie);
  });
  it("Neuaufbau = schrittweise, unabhängig von der Eingabereihenfolge; Rekord hält der früheste Satz", () => {
    const a = S("2026-12-01", { gewicht_kg: 80, wdh: 5 });
    const b = S("2026-12-08", { gewicht_kg: 80, wdh: 5 });
    const c = S("2026-12-09", { gewicht_kg: 85, wdh: 3 });
    const r1 = berechneRekorde(BANK, [a, b, c]);
    const r2 = berechneRekorde(BANK, [c, b, a]);
    expect(r1).toEqual(r2);
    expect(r1.max_wdh_je_gewicht?.["80"]?.satz_id).toBe(a.id);
    expect(r1.max_gewicht?.satz_id).toBe(c.id);
  });
  it("prSaetze markiert Sätze im Verlauf", () => {
    const a = S("2026-12-01", { gewicht_kg: 80, wdh: 5 });
    const b = S("2026-12-08", { gewicht_kg: 85, wdh: 5 });
    const m = prSaetze(BANK, [b, a]);
    expect(m.has(a.id)).toBe(false);
    expect(m.get(b.id)).toContain("max_gewicht");
  });
  it("e1RM-Formel und Reserve einstellbar", () => {
    const k = (opt: object) => rekordKandidaten(BANK, S("2026-12-01", { gewicht_kg: 100, wdh: 5, rir: 2 }), opt).find((x) => x.art === "max_e1rm")!.wert;
    expect(k({})).toBe(116.7);
    expect(k({ formel: "brzycki" })).toBe(112.5);
    expect(k({ mitReserve: true })).toBe(123.3); // 7 Wdh
  });
  it("Pro-Hand: Rekord auf effektiver Last (Paar)", () => {
    const P: UebungsProfil = { tracking: "gewicht_wdh", gewicht_eingabe: "pro-hand" };
    const r = berechneRekorde(P, [S("2026-12-01", { gewicht_kg: 20, wdh: 10 })]);
    expect(r.max_gewicht?.wert).toBe(40);
  });
});

describe("PR andere Tracking-Typen", () => {
  it("Körpergewicht: Wdh bei Zusatz 0, dann Zusatzgewicht", () => {
    const P: UebungsProfil = { tracking: "koerpergewicht_plus", koerpergewicht_anteil: 1 };
    let r: Rekorde = {};
    const s1 = pruefeRekorde(P, r, S("2026-12-01", { wdh: 8, koerpergewicht_kg: 80 })); r = s1.rekorde;
    expect(s1.treffer).toEqual([]);
    const s2 = pruefeRekorde(P, r, S("2026-12-02", { wdh: 10, koerpergewicht_kg: 80 })); r = s2.rekorde;
    expect(arten(s2.treffer)).toEqual(["max_e1rm", "max_satzvolumen", "max_wdh_je_gewicht"]);
    const s3 = pruefeRekorde(P, r, S("2026-12-03", { wdh: 5, zusatz_kg: 10, koerpergewicht_kg: 80 }));
    expect(arten(s3.treffer)).toEqual(["max_gewicht"]); // erstes Zusatzgewicht; e1RM 105 < 106,7 (80 kg × 10)
  });
  it("assistiert: weniger Hilfe ist besser", () => {
    const P: UebungsProfil = { tracking: "assistiert", koerpergewicht_anteil: 1 };
    const r = berechneRekorde(P, [S("2026-12-01", { wdh: 5, hilfe_kg: 30, koerpergewicht_kg: 80 })]);
    expect(arten(pruefeRekorde(P, r, S("2026-12-08", { wdh: 5, hilfe_kg: 25, koerpergewicht_kg: 80 })).treffer)).toEqual(["max_satzvolumen", "min_hilfe"]);
    expect(pruefeRekorde(P, r, S("2026-12-08", { wdh: 5, hilfe_kg: 35, koerpergewicht_kg: 80 })).treffer).toEqual([]);
  });
  it("Zeit: längste Zeit", () => {
    const P: UebungsProfil = { tracking: "zeit" };
    const r = berechneRekorde(P, [S("2026-12-01", { zeit_s: 45 })]);
    const res = pruefeRekorde(P, r, S("2026-12-08", { zeit_s: 60 }));
    expect(res.treffer).toEqual([{ art: "max_zeit", wert: 60, vorher: 45, satz_id: `s${n}` }]);
    expect(pruefeRekorde(P, r, S("2026-12-08", { zeit_s: 45 })).treffer).toEqual([]);
  });
  it("Distanz + Pace (kleiner = besser, ab 100 m)", () => {
    const P: UebungsProfil = { tracking: "distanz_zeit" };
    const r = berechneRekorde(P, [S("2026-12-01", { distanz_m: 5000, zeit_s: 1500 })]);
    expect(r.beste_pace?.wert).toBe(300);
    expect(arten(pruefeRekorde(P, r, S("2026-12-08", { distanz_m: 5000, zeit_s: 1450 })).treffer)).toEqual(["beste_pace"]);
    expect(arten(pruefeRekorde(P, r, S("2026-12-08", { distanz_m: 10000, zeit_s: 3200 })).treffer)).toEqual(["max_distanz"]);
    expect(pruefeRekorde(P, r, S("2026-12-08", { distanz_m: 50, zeit_s: 5 })).treffer).toEqual([]); // zu kurz für Pace
  });
  it("Gewicht + Distanz (Farmers Walk): Volumen kg·m", () => {
    const P: UebungsProfil = { tracking: "distanz_gewicht", gewicht_eingabe: "pro-hand" };
    const r = berechneRekorde(P, [S("2026-12-01", { gewicht_kg: 24, distanz_m: 40 })]);
    expect(r.max_gewicht?.wert).toBe(48);
    expect(r.max_satzvolumen?.wert).toBe(1920);
  });
  it("zeit_cardio: längste Dauer", () => {
    expect(berechneRekorde({ tracking: "zeit_cardio" }, [S("2026-12-01", { zeit_s: 1200 })]).max_zeit?.wert).toBe(1200);
  });
});
