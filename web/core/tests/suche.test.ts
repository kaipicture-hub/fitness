import { describe, expect, it } from "./harness.ts";
import { katalog, ladeGolden, muskelNamen, suchDaten } from "./suche-daten.ts";
import { baueSuche } from "../src/suche/index.ts";

interface Test { q: string; top: string[]; treffer_anzahl: number; beschreibung: string; pruefung: { feld: string; top: number; werte: string[] } }
interface Erw { q: string; art: string; top: string[]; treffer_anzahl: number }
const G = ladeGolden<{ tests: Test[]; erweitert: Erw[] }>("suche.json");
const { suche } = baueSuche(katalog, suchDaten, muskelNamen);
const ids = (q: string, n: number): string[] => suche(q).slice(0, n).map((x) => x.id);

describe("Suche: Golden (identisch zur Python-Referenz)", () => {
  it("42 Suchtests: Top 10 und Trefferzahl", () => {
    expect(G.tests.length).toBe(42);
    for (const t of G.tests) {
      expect(ids(t.q, 10)).toEqual(t.top);
      expect(suche(t.q).length).toBe(t.treffer_anzahl);
    }
  });
  it("42 Suchtests: Prüfregel (wie data/suchtests.json)", () => {
    const by = new Map(katalog.map((x) => [x.id, x]));
    const check = (id: string, feld: string, w: string[]): boolean => {
      const x = by.get(id)!;
      const pm = x.muscles_hint.primary.some((m) => w.includes(m));
      switch (feld) {
        case "familie": return w.includes(x.familie);
        case "id": return w.includes(x.id);
        case "category": return w.includes(x.category);
        case "muskel": return pm;
        case "muskel_oder_familie": return pm || w.includes(x.familie);
        case "muskel_oder_category": return pm || w.includes(x.category);
        case "category_und_ort": return x.category === w[0] && x.orte.includes(w[1]!);
        default: throw new Error(feld);
      }
    };
    let ok = 0;
    for (const t of G.tests) {
      const r = suche(t.q);
      if (r.length >= 1 && r.slice(0, t.pruefung.top).every((x) => check(x.id, t.pruefung.feld, t.pruefung.werte))) ok++;
    }
    expect(ok).toBe(42);
  });
  it("2765 erweiterte Anfragen: Top 5 und Trefferzahl", () => {
    expect(G.erweitert.length).toBe(2765);
    const abw: string[] = [];
    for (const e of G.erweitert) {
      const r = suche(e.q);
      if (r.length !== e.treffer_anzahl || JSON.stringify(r.slice(0, 5).map((x) => x.id)) !== JSON.stringify(e.top)) abw.push(`${e.art}: ${e.q}`);
    }
    expect(abw).toEqual([]);
  });
});

describe("Suche: Verhalten", () => {
  it("Umlaute, Tippfehler, Synonyme, Füllwörter", () => {
    expect(ids("Liegestütz", 1)).toEqual(ids("liegestuetz", 1));
    expect(ids("liegestuez", 1)).toEqual(ids("liegestuetz", 1)); // Tippfehler
    expect(ids("squats", 1)).toEqual(["kniebeuge"]);
  });
  it("leere/nur Füllwort-Anfrage → keine Treffer", () => {
    expect(suche("")).toEqual([]);
    expect(suche("   ")).toEqual([]);
    expect(suche("zuhause")).toEqual([]);
  });
  it("Ortswort filtert", () => {
    const r = suche("kniebeuge gym");
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((x) => x.orte.includes("gym"))).toBe(true);
  });
  it("Sonderzeichen und Prototyp-Namen brechen nichts", () => {
    expect(suche("constructor __proto__ toString").length).toBe(0);
    expect(suche("§$%&/()").length).toBe(0);
  });
});
