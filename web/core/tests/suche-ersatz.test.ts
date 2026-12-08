import { describe, expect, it } from "./harness.ts";
import { equipment, katalog, ladeGolden, muskelNamen } from "./suche-daten.ts";
import { begruendungText, ersatzuebungen, equipmentLogik, STATUS_RANG, statusVon } from "../src/suche/index.ts";
import type { Bewertungsstatus, BewertungsQuelle } from "../src/suche/index.ts";

interface Fall { profil: string; ort: string | null; uebung: string; bewertung: string | null; n: number; anzahl: number; treffer: { id: string; gruende: string[] }[] }
const G = ladeGolden<{ profile: { id: string; ort: string | null }[]; faelle: Fall[] }>("ersatz.json");
const EQ = ladeGolden<{ profile: { id: string; have: string[] }[] }>("equipment.json");
const have = new Map(EQ.profile.map((p) => [p.id, p.have]));
const by = new Map(katalog.map((x) => [x.id, x]));
const { expand, available } = equipmentLogik(equipment);

/** Eingabe aus der Golden-Bewertungsdatei: dieselbe Form, die die Beschwerden-Engine (WP4) liefern wird. */
function status(datei: string | null): Map<string, Bewertungsstatus> | undefined {
  if (datei === null) return undefined;
  const d = ladeGolden<{ ergebnisse: BewertungsQuelle[] }>(datei);
  return new Map(d.ergebnisse.map((e) => [e.id, statusVon(e)]));
}

describe("Ersatzübungen: Golden", () => {
  it(`alle ${G.faelle.length} Fälle identisch (Treffer, Reihenfolge, Begründungscodes, Anzahl)`, () => {
    expect(G.faelle.length).toBeGreaterThan(199);
    const cache = new Map<string, Map<string, Bewertungsstatus> | undefined>();
    const abw: string[] = [];
    for (const f of G.faelle) {
      if (f.bewertung && !cache.has(f.bewertung)) cache.set(f.bewertung, status(f.bewertung));
      const r = ersatzuebungen(katalog, equipment, f.uebung, {
        have: have.get(f.profil)!, status: f.bewertung ? cache.get(f.bewertung) : undefined, ort: f.ort ?? undefined, n: f.n,
      });
      if (r.anzahl !== f.anzahl || JSON.stringify(r.treffer.map((t) => [t.id, t.gruende])) !== JSON.stringify(f.treffer.map((t) => [t.id, t.gruende]))) abw.push(`${f.profil}/${f.uebung}/${f.bewertung}`);
    }
    expect(abw.slice(0, 5)).toEqual([]);
  });
  it("Invarianten (Regel gilt für jeden Golden-Treffer)", () => {
    let n = 0;
    for (const f of G.faelle) {
      const st = status(f.bewertung);
      const x = by.get(f.uebung)!;
      const h = expand(have.get(f.profil)!);
      for (const t of f.treffer) {
        const c = by.get(t.id)!;
        n++;
        expect(c.id === x.id).toBe(false);
        expect(c.muster).toBe(x.muster);
        expect(c.typ).toBe(x.typ);
        expect(c.bewegung.some((b) => x.bewegung.includes(b))).toBe(true);
        expect(c.muscles_hint.primary.some((m) => x.muscles_hint.primary.includes(m))).toBe(true);
        expect(available(c, h)).toBe(true);
        if (f.ort) expect(c.orte.includes(f.ort)).toBe(true);
        const s = st?.get(t.id) ?? "ok";
        expect(s === "ok" || s === "vorsicht").toBe(true);
        expect(STATUS_RANG[s] <= STATUS_RANG[st?.get(x.id) ?? "ok"]).toBe(true);
        expect(t.gruende.length).toBe(5);
      }
    }
    expect(n).toBeGreaterThan(500);
  });
});

describe("Ersatzübungen: Verhalten", () => {
  it("unbekannte Übung → Fehler", () => {
    expect(() => ersatzuebungen(katalog, equipment, "gibt-es-nicht", { have: [] })).toThrow("unbekannte");
  });
  it("Status nicht schlechter: ok-Original bekommt keinen vorsicht-Ersatz", () => {
    const alle = new Map<string, Bewertungsstatus>(katalog.map((x) => [x.id, "vorsicht"]));
    alle.set("liegestuetz", "ok");
    const r = ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, status: alle });
    expect(r.anzahl).toBe(0);
    alle.set("liegestuetz", "vorsicht");
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, status: alle }).anzahl).toBeGreaterThan(0);
  });
  it("ausblenden-Kandidaten nie; ausgeblendetes Original darf ersetzt werden", () => {
    const st = new Map<string, Bewertungsstatus>(katalog.map((x) => [x.id, "ausblenden"]));
    st.set("kniebeuge", "ausblenden");
    st.set("sitz-steh", "ok");
    const r = ersatzuebungen(katalog, equipment, "kniebeuge", { have: have.get("alles")!, status: st, n: 50 });
    expect(r.treffer.map((t) => t.id)).toEqual(["sitz-steh"]);
  });
  it("Begründungstext", () => {
    const t = begruendungText(["gleiche-familie", "bewegung-gleich", "hauptmuskel-gleich", "schwierigkeit-gleich", "belastung-ok"], ["brust"], muskelNamen);
    expect(t).toMatch(/gleiche Übungsfamilie/);
    expect(t).toMatch(/Belastung unbedenklich/);
  });
});
