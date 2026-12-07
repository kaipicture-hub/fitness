import { describe, expect, it, zufall } from "./harness.ts";
import { formatHlc, geraeteHash, HlcUhr, hlcPlausibel, istHlc, MAX_ZUKUNFT_MS, parseHlc, vergleicheHlc } from "../src/hlc.ts";
import { istPosition, positionenZwischen, positionFuerIndex, positionZwischen, vergleichePosition } from "../src/fractional-index.ts";
import { createUuidv7, detId, istDatum, UUID_RE } from "../src/util/id.ts";

describe("HLC", () => {
  it("Format und Rundreise", () => {
    const h = formatHlc(1_800_000_000_000, 5, geraeteHash("geraet-a"));
    expect(h).toMatch(/^[0-9a-f]{12}-[0-9a-f]{4}-[0-9a-f]{8}$/);
    expect(parseHlc(h)).toEqual({ ms: 1_800_000_000_000, zaehler: 5, geraet: geraeteHash("geraet-a") });
    expect(istHlc(h)).toBe(true);
    expect(istHlc("x")).toBe(false);
    expect(() => parseHlc("kaputt")).toThrow();
  });
  it("tick ist streng monoton, auch bei stehender und rückwärtslaufender Uhr", () => {
    let t = 1000;
    const u = new HlcUhr("a", () => t);
    const a = u.tick();
    const b = u.tick();
    t = 500; // Uhr springt zurück
    const c = u.tick();
    expect(a < b).toBe(true);
    expect(b < c).toBe(true);
    t = 2000;
    expect(parseHlc(u.tick()).zaehler).toBe(0);
  });
  it("Zählerüberlauf erhöht ms", () => {
    const u = new HlcUhr("a", () => 1000, formatHlc(1000, 0xffff, geraeteHash("a")));
    const h = u.tick();
    expect(parseHlc(h)).toEqual({ ms: 1001, zaehler: 0, geraet: geraeteHash("a") });
  });
  it("Empfang: nächste lokale HLC ist größer als jede empfangene", () => {
    const u = new HlcUhr("a", () => 1000);
    const fern = formatHlc(5000, 7, geraeteHash("b"));
    u.beobachte(fern);
    expect(u.tick() > fern).toBe(true);
    // Beobachten einer älteren HLC senkt die Uhr nicht
    const vorher = u.letzte!;
    u.beobachte(formatHlc(10, 0, geraeteHash("b")));
    expect(u.letzte).toBe(vorher);
  });
  it("Gleiche ms auf zwei Geräten: Geräte-Hash entscheidet total", () => {
    const x = new HlcUhr("geraet-x", () => 42).tick();
    const y = new HlcUhr("geraet-y", () => 42).tick();
    expect(vergleicheHlc(x, y)).not.toBe(0);
  });
  it("Uhr-Schutz: > 24 h Zukunft unplausibel; Offset-Korrektur", () => {
    const jetzt = 1_800_000_000_000;
    expect(hlcPlausibel(formatHlc(jetzt + MAX_ZUKUNFT_MS, 0, "00000000"), jetzt)).toBe(true);
    expect(hlcPlausibel(formatHlc(jetzt + MAX_ZUKUNFT_MS + 1, 0, "00000000"), jetzt)).toBe(false);
    const u = new HlcUhr("a", () => 1000);
    u.setzeOffset(500);
    expect(parseHlc(u.tick()).ms).toBe(1500);
  });
});

describe("UUIDv7 und deterministische IDs", () => {
  it("Format, Version, Variante, streng aufsteigend bei gleicher ms", () => {
    const gen = createUuidv7(() => 1_800_000_000_000);
    const ids = Array.from({ length: 5000 }, () => gen());
    for (const id of ids.slice(0, 50)) expect(UUID_RE.test(id)).toBe(true);
    for (let i = 1; i < ids.length; i++) expect(ids[i - 1]! < ids[i]!).toBe(true);
    expect(new Set(ids).size).toBe(5000);
  });
  it("zeitsortiert über Millisekunden", () => {
    let t = 1_800_000_000_000;
    const gen = createUuidv7(() => t);
    const a = gen();
    t += 1;
    expect(a < gen()).toBe(true);
  });
  it("deterministische IDs und Datumsprüfung", () => {
    expect(detId.fastenTag("2026-12-24")).toBe("ft-2026-12-24");
    expect(detId.fastenAusnahme("2026-12-24")).toBe("fa-2026-12-24");
    expect(detId.tagesziel("2026-01-01")).toBe("tz-2026-01-01");
    expect(() => detId.fastenTag("2026-13-01")).toThrow();
    expect(istDatum("2026-02-30")).toBe(false);
    expect(istDatum("2028-02-29")).toBe(true);
  });
});

describe("Fractional-Index", () => {
  it("Beispiele aus datenmodell.md", () => {
    expect(positionZwischen(null, null)).toBe("a0");
    expect(positionZwischen("a0", null)).toBe("a1");
    expect(positionZwischen("a0", "a1")).toBe("a0V");
    expect(positionZwischen(null, "a0")).toBe("Zz");
  });
  it("Ränder, Gleichheit und ungültige Schlüssel", () => {
    expect(() => positionZwischen("a1", "a0")).toThrow();
    expect(() => positionZwischen("a0", "a0")).toThrow();
    expect(() => positionZwischen("a00", null)).toThrow(); // endet auf 0
    expect(istPosition("a0")).toBe(true);
    expect(istPosition("a0V")).toBe(true);
    expect(istPosition("")).toBe(false);
    expect(istPosition(5)).toBe(false);
    expect(istPosition("a-")).toBe(false);
  });
  it("n Schlüssel zwischen zwei Grenzen: aufsteigend, eindeutig, strikt innerhalb", () => {
    for (const [a, b] of [[null, null], ["a0", null], [null, "a0"], ["a0", "a1"], ["a0V", "a1"]] as const) {
      const ks = positionenZwischen(a, b, 20);
      expect(ks).toHaveLength(20);
      for (let i = 1; i < ks.length; i++) expect(ks[i - 1]! < ks[i]!).toBe(true);
      if (a) expect(ks[0]! > a).toBe(true);
      if (b) expect(ks[19]! < b).toBe(true);
      for (const k of ks) expect(istPosition(k)).toBe(true);
    }
  });
  it("Stresstest: 3000 zufällige Einfügungen bleiben sortiert, eindeutig, gültig", () => {
    const r = zufall(7);
    const liste: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const idx = Math.floor(r() * (liste.length + 1));
      const k = positionZwischen(liste[idx - 1] ?? null, liste[idx] ?? null);
      expect(istPosition(k)).toBe(true);
      liste.splice(idx, 0, k);
    }
    for (let i = 1; i < liste.length; i++) expect(liste[i - 1]! < liste[i]!).toBe(true);
  });
  it("wiederholtes Einfügen an einer Stelle (Worst Case) bleibt gültig", () => {
    let a = "a0";
    const b = "a1";
    for (let i = 0; i < 200; i++) {
      const k = positionZwischen(a, b);
      expect(k > a && k < b).toBe(true);
      a = k;
    }
  });
  it("Prepend und Append in langen Folgen", () => {
    let k = "a0";
    for (let i = 0; i < 300; i++) k = positionZwischen(null, k);
    let m = "a0";
    for (let i = 0; i < 300; i++) m = positionZwischen(m, null);
    expect(k < m).toBe(true);
  });
  it("positionFuerIndex und Gleichstand nach ID", () => {
    const l = [{ position: "a0" }, { position: "a1" }, { position: "a2" }];
    expect(positionFuerIndex(l, 0) < "a0").toBe(true);
    const mitte = positionFuerIndex(l, 1);
    expect(mitte > "a0" && mitte < "a1").toBe(true);
    expect(positionFuerIndex(l, 99) > "a2").toBe(true);
    expect(positionFuerIndex([], 0)).toBe("a0");
    expect(vergleichePosition({ position: "a0", id: "b" }, { position: "a0", id: "a" })).toBe(1);
    expect(vergleichePosition({ position: "a0", id: "a" }, { position: "a1", id: "a" })).toBe(-1);
  });
});
