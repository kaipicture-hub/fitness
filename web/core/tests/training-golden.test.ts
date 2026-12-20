/** Gemeinsame Tabellenfälle mit der Python-Seite (Add-on): fixtures/training_golden.json. */
import golden from "./fixtures/training_golden.json" with { type: "json" };
import { describe, expect, it } from "./harness.ts";
import { addiereMonate, bewerteFastenGate, e1rm, effektiveLast, fasttagProteinZiel, fasttagZiel, gateFreigabe, pruefeAusnahme, pruefeGateImVerlauf, tagestyp, wochenStreak } from "../src/training/index.ts";

type Fall<E> = { name: string; erwartet: E } & Record<string, unknown>;
const G = golden as unknown as Record<string, Fall<unknown>[]>;
const faelle = <T>(k: string): Fall<T>[] => G[k] as Fall<T>[];

describe("Golden: tagestyp", () => {
  for (const f of faelle<string>("tagestyp")) {
    it(f["name"], () => {
      expect(tagestyp(f["datum"] as string, f["plan"] as never, f["ausnahmen"] as never)).toBe(f.erwartet);
    });
  }
});

describe("Golden: Ausnahmen-Prüfung (keine zwei Fasttage hintereinander)", () => {
  for (const f of faelle<Record<string, unknown>>("ausnahme_pruefung")) {
    it(f["name"], () => {
      expect(pruefeAusnahme(f["plan"] as never, f["ausnahmen"] as never, f["neu"] as never)).toEqual(f.erwartet);
    });
  }
});

describe("Golden: Fasttag-Ziel (Mindestwert 400 kcal)", () => {
  for (const f of faelle<Record<string, unknown>>("fasttag_ziel")) {
    it(f["name"], () => {
      expect(fasttagZiel(f["eingabe"] as never)).toEqual(f.erwartet);
    });
  }
  for (const f of G["fasttag_protein"] as unknown as { esstag_protein_g: number; fasttag_kcal: number; erwartet: number }[]) {
    it(`Protein-Ziel ${f.esstag_protein_g} g / ${f.fasttag_kcal} kcal`, () => {
      expect(fasttagProteinZiel(f.esstag_protein_g, f.fasttag_kcal)).toBe(f.erwartet);
    });
  }
});

describe("Golden: e1RM", () => {
  for (const f of G["e1rm"] as unknown as { last_kg: number; wdh: number; formel: "epley" | "brzycki"; erwartet: number | null }[]) {
    it(`${f.formel} ${f.last_kg} kg × ${f.wdh}`, () => {
      expect(e1rm(f.last_kg, f.wdh, { formel: f.formel })).toBe(f.erwartet);
    });
  }
});

describe("Golden: effektive Last", () => {
  for (const f of faelle<number | null>("effektive_last")) {
    it(f["name"], () => {
      const l = effektiveLast(f["profil"] as never, f["satz"] as never, f["koerpergewicht_kg"] as number | null);
      expect(l.last_kg).toBe(f.erwartet);
    });
  }
});

describe("Golden: Wochen-Streak", () => {
  for (const f of faelle<{ aktuell: number; laengste: number }>("wochen_streak")) {
    it(f["name"], () => {
      const s = wochenStreak(f["daten"] as string[], f["heute"] as string, f["wochenziel"] as number, f["ausgesetzt"] as string[]);
      expect({ aktuell: s.aktuell, laengste: s.laengste }).toEqual(f.erwartet);
    });
  }
});

describe("Golden: Fasten-Gate (A6.1)", () => {
  for (const f of faelle<Record<string, unknown>>("gate_bewertung")) {
    it(f["name"], () => {
      expect(bewerteFastenGate(f["eingabe"] as never)).toEqual(f.erwartet);
    });
  }
  for (const f of faelle<string>("gate_freigabe")) {
    it(`Freigabe: ${f["name"]}`, () => {
      expect(gateFreigabe(f["gate"] as never, f["datum"] as string)).toBe(f.erwartet);
    });
  }
  for (const f of faelle<string>("gate_monate")) {
    it(`Monate: ${f["datum"]} + ${f["n"]}`, () => {
      expect(addiereMonate(f["datum"] as string, f["n"] as number)).toBe(f.erwartet);
    });
  }
  for (const f of faelle<Record<string, unknown>>("gate_verlauf")) {
    it(`Verlauf: ${f["name"]}`, () => {
      expect(pruefeGateImVerlauf(f["gate"] as never, f["profil"] as never)).toEqual(f.erwartet);
    });
  }
});
