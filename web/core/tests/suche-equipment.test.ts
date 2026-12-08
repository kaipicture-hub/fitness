import { describe, expect, it } from "./harness.ts";
import { equipment, katalog, ladeGolden, orteListe } from "./suche-daten.ts";
import { equipmentLogik, habeVonOrt, leiteOrteAb, ortEquipment, uebungenMitEquipment, zaehleMoeglich } from "../src/suche/index.ts";

interface Prof { id: string; have: string[]; expandiert: string[]; anzahl: number; uebungen: string[] }
const G = ladeGolden<{
  ersetzt_abschluss: Record<string, string[]>; ort_eq: Record<string, string[]>; orte: Record<string, string[]>;
  orte_zaehler: Record<string, number>; profile: Prof[]; standard_vorhanden: string[];
}>("equipment.json");
const { expand, available } = equipmentLogik(equipment);

describe("Equipment: Golden", () => {
  it("Ersetzt-Abschluss je Equipment (98)", () => {
    expect(Object.keys(G.ersetzt_abschluss).length).toBe(98);
    for (const [i, soll] of Object.entries(G.ersetzt_abschluss)) expect([...expand([i])].sort()).toEqual(soll);
  });
  it("Equipment je Ort", () => {
    const oe = ortEquipment(equipment, orteListe);
    for (const [o, soll] of Object.entries(G.ort_eq)) expect([...oe[o]!].sort()).toEqual(soll);
  });
  it("Orte-Ableitung: alle 702 identisch, Zähler je Ort", () => {
    const orte = leiteOrteAb(katalog, equipment, orteListe);
    expect(orte.size).toBe(702);
    for (const [id, soll] of Object.entries(G.orte)) expect(orte.get(id)).toEqual(soll);
    for (const [o, n] of Object.entries(G.orte_zaehler)) expect([...orte.values()].filter((v) => v.includes(o)).length).toBe(n);
    // gleich dem Feld `orte` im Katalog
    for (const x of katalog) expect(orte.get(x.id)).toEqual(x.orte);
  });
  it("Profil-Zähler 238 / 321 / 423 / 702 und Übungslisten", () => {
    expect(G.profile.map((p) => p.anzahl)).toEqual([238, 321, 423, 702]);
    for (const p of G.profile) {
      expect([...expand(p.have)].sort()).toEqual(p.expandiert);
      const l = uebungenMitEquipment(katalog, equipment, p.have).map((x) => x.id);
      expect(l).toEqual(p.uebungen);
      expect(zaehleMoeglich(katalog, equipment, p.have)).toEqual({ moeglich: p.anzahl, gesamt: 702 });
    }
  });
});

describe("Equipment: Verhalten", () => {
  it("ODER-Gruppe: eine Alternative genügt, UND über Gruppen", () => {
    const x = { equipment: [["a", "b"], ["c"]] };
    expect(available(x, new Set(["b", "c"]))).toBe(true);
    expect(available(x, new Set(["a", "b"]))).toBe(false);
    expect(available({ equipment: [] }, new Set())).toBe(true);
  });
  it("Ersetzt wirkt transitiv und nur in Richtung ersetzt", () => {
    const eq = [{ id: "a", ort: [], standard_vorhanden: false, ersetzt: ["b"] }, { id: "b", ort: [], standard_vorhanden: false, ersetzt: ["c"] }, { id: "c", ort: [], standard_vorhanden: false, ersetzt: [] }];
    const { expand: ex } = equipmentLogik(eq);
    expect([...ex(["a"])].sort()).toEqual(["a", "b", "c"]);
    expect([...ex(["c"])]).toEqual(["c"]);
  });
  it("Haushalt einzeln abwählbar (Ort-Zeile)", () => {
    const std = G.standard_vorhanden;
    expect([...habeVonOrt(equipment, { equipment: ["kurzhanteln"] })].sort()).toEqual([...std, "kurzhanteln"].sort());
    const h = habeVonOrt(equipment, { equipment: [], standard_abgewaehlt: ["tuer"] });
    expect(h.has("tuer")).toBe(false);
    expect(h.has("stuhl")).toBe(true);
    // Abwählen verkleinert die Menge der möglichen Übungen (oder lässt sie gleich)
    expect(uebungenMitEquipment(katalog, equipment, h).length).toBeLessThan(238);
  });
  it("Ort-Filter", () => {
    const l = uebungenMitEquipment(katalog, equipment, G.standard_vorhanden, "unterwegs");
    expect(l.length).toBeGreaterThan(0);
    expect(l.every((x) => x.orte.includes("unterwegs"))).toBe(true);
  });
});
