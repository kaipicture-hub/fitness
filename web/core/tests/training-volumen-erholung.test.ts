import muscles from "../../../data/muscles.json" with { type: "json" };
import { describe, expect, it } from "./harness.ts";
import {
  ERHOLUNG_STANDARD_H, erholungJeMuskel, erholungsStufe, muskelnAusDaten, volumenJeMuskel, volumenStufe, volumenWoche,
} from "../src/training/index.ts";
import type { ErholungsSatz, MuskelZuordnung, VolumenSatz } from "../src/training/index.ts";

const M: Record<string, MuskelZuordnung> = {
  bank: { primary: ["brust"], secondary: ["trizeps", "schulter-vorne"] },
  dips: { primary: ["brust", "trizeps"], secondary: ["trizeps", "schulter-vorne"] }, // Trizeps in beiden Listen
  laufen: { primary: ["quadrizeps"], secondary: [] },
};
const look = (id: string): MuskelZuordnung | undefined => M[id];
const v = (uebung_id: string, datum: string, extra: Partial<VolumenSatz> = {}): VolumenSatz => ({ uebung_id, datum, satz_typ: "arbeit", erledigt: true, ...extra });

describe("Volumen je Muskel", () => {
  it("Haupt 1,0 / Neben 0,5 je Arbeitssatz", () => {
    expect(volumenJeMuskel([v("bank", "2026-12-07"), v("bank", "2026-12-07"), v("bank", "2026-12-07")], look)).toEqual({ brust: 3, trizeps: 1.5, "schulter-vorne": 1.5 });
  });
  it("Muskel in beiden Listen zählt einmal mit 1,0", () => {
    expect(volumenJeMuskel([v("dips", "2026-12-07")], look)).toEqual({ brust: 1, trizeps: 1, "schulter-vorne": 0.5 });
  });
  it("Aufwärm-, offene Sätze und unbekannte Übungen zählen nicht; Drop/Failure zählen", () => {
    const s = [v("bank", "2026-12-07", { satz_typ: "aufwaerm" }), v("bank", "2026-12-07", { erledigt: false }), v("unbekannt", "2026-12-07"), v("bank", "2026-12-07", { satz_typ: "drop" }), v("bank", "2026-12-07", { satz_typ: "failure" })];
    expect(volumenJeMuskel(s, look)).toEqual({ brust: 2, trizeps: 1, "schulter-vorne": 1 });
  });
  it("Cardio-Typen zählen nicht", () => {
    expect(volumenJeMuskel([v("laufen", "2026-12-07", { tracking: "distanz_zeit" }), v("laufen", "2026-12-07", { tracking: "zeit_cardio" })], look)).toEqual({});
  });
  it("Woche Montag–Sonntag", () => {
    const s = [v("bank", "2026-12-06"), v("bank", "2026-12-07"), v("bank", "2026-12-13"), v("bank", "2026-12-14")];
    expect(volumenWoche(s, look, "2026-12-09").brust).toBe(2);
    expect(volumenWoche(s, look, "2026-12-06").brust).toBe(1);
    expect(volumenWoche(s, look, "2026-12-14").brust).toBe(1);
  });
  it("Zielband 10–20", () => {
    const t: [number, string][] = [[0, "unter"], [9.5, "unter"], [10, "im_ziel"], [20, "im_ziel"], [20.5, "ueber"]];
    for (const [n, e] of t) expect(volumenStufe(n)).toBe(e);
  });
  it("mit echten Daten (muscles.json): 3 Liegestütz", () => {
    const l = muskelnAusDaten(muscles as unknown as Record<string, MuskelZuordnung>);
    const r = volumenJeMuskel([v("liegestuetz", "2026-12-07"), v("liegestuetz", "2026-12-07"), v("liegestuetz", "2026-12-07")], l);
    expect(r["brust"]).toBe(3);
    expect(r["trizeps"]).toBe(1.5);
    expect(r["schulter-vorne"]).toBe(1.5);
    expect(r["bauch-gerade"]).toBe(1.5);
  });
});

const H = 3_600_000;
const E = (workout_id: string, uebung_id: string, h: number, n = 1, extra: Partial<ErholungsSatz> = {}): ErholungsSatz[] =>
  Array.from({ length: n }, () => ({ uebung_id, workout_id, erledigt_am: h * H, satz_typ: "arbeit", erledigt: true, ...extra }));

describe("Erholung (einfaches Modell)", () => {
  it("8 Sätze Brust (72 h): Verlauf 0 / 33 / 50 / 100 %", () => {
    const s = E("w1", "bank", 0, 8);
    const at = (h: number) => erholungJeMuskel(s, look, h * H)["brust"]!;
    expect(at(0)).toEqual({ prozent: 0, stufe: "muede", rest_h: 72 });
    expect(at(24).prozent).toBe(33);
    expect(at(36)).toEqual({ prozent: 50, stufe: "teilweise", rest_h: 36 });
    expect(at(72)).toEqual({ prozent: 100, stufe: "bereit", rest_h: 0 });
    expect(at(200).prozent).toBe(100);
  });
  it("Nebenmuskel zählt halb: 8 Sätze Bank -> Trizeps 4 gewichtete Sätze, klein (36 h): D = 36 × 0,625 = 22,5 h", () => {
    const r = erholungJeMuskel(E("w1", "bank", 0, 8), look, 11.25 * H);
    expect(r["trizeps"]!.prozent).toBe(50);
    expect(r["trizeps"]!.rest_h).toBe(11.3);
  });
  it("wenig Sätze = kurze Erholung: 1 Satz Brust D = 72 × 0,34375 = 24,75 h", () => {
    expect(erholungJeMuskel(E("w1", "bank", 0, 1), look, 12.375 * H)["brust"]!.prozent).toBe(50);
  });
  it("viele Sätze begrenzen auf 1,25 × R", () => {
    expect(erholungJeMuskel(E("w1", "bank", 0, 40), look, 0)["brust"]!.rest_h).toBe(90);
  });
  it("mehrere Trainings: niedrigster Wert gilt", () => {
    const s = [...E("alt", "bank", 0, 8), ...E("neu", "bank", 47, 1)];
    const r = erholungJeMuskel(s, look, 48 * H)["brust"]!;
    expect(r.prozent).toBe(4); // neu: 1 h / 24,75 h
  });
  it("Zeit je Training = letzter Satz", () => {
    const s = [...E("w1", "bank", 0, 4), ...E("w1", "bank", 2, 4)];
    expect(erholungJeMuskel(s, look, 38 * H)["brust"]!.prozent).toBe(50); // 36 h seit Satz bei 2 h, D = 72
  });
  it("Aufwärm-, offene, zukünftige, Cardio-Sätze und Sätze ohne Zeit zählen nicht; nicht trainiert = fehlt (UI: 100 %)", () => {
    const s = [
      ...E("w1", "bank", 0, 3, { satz_typ: "aufwaerm" }), ...E("w1", "bank", 0, 3, { erledigt: false }), ...E("w1", "bank", 100, 3),
      ...E("w1", "laufen", 0, 3, { tracking: "zeit_cardio" }), { uebung_id: "bank", workout_id: "w1", erledigt: true, satz_typ: "arbeit" as const, erledigt_am: null },
    ];
    expect(erholungJeMuskel(s, look, 10 * H)).toEqual({});
  });
  it("unbekannter Muskel: Standard 48 h", () => {
    const r = erholungJeMuskel(E("w1", "x", 0, 8), (id) => (id === "x" ? { primary: ["exot"] } : undefined), (ERHOLUNG_STANDARD_H / 2) * H);
    expect(r["exot"]!.prozent).toBe(50);
  });
  it("Stufen", () => {
    const t: [number, string][] = [[0, "muede"], [49, "muede"], [50, "teilweise"], [84, "teilweise"], [85, "bereit"], [100, "bereit"]];
    for (const [p, e] of t) expect(erholungsStufe(p)).toBe(e);
  });
});
