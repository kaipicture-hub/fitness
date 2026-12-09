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

interface BevFall extends Fall {
  hotel: boolean; bevorzugt: string; status_ueberschreibt: Record<string, Bewertungsstatus | null> | null;
  bevorzugt_ergebnis: { id: string; verwendet: boolean; grund: string | null };
}
const GB = ladeGolden<{ bevorzugt_faelle: BevFall[] }>("ersatz.json").bevorzugt_faelle;

describe("Ersatzübungen: bevorzugte Übung (A5.1), Golden", () => {
  it(`alle ${GB.length} Fälle identisch zur Python-Referenz (Treffer, 6. Code, Grund, Anzahl)`, () => {
    expect(GB.length).toBeGreaterThan(199);
    const abw: string[] = [];
    const gruende = new Set<string>();
    for (const f of GB) {
      let st = status(f.bewertung);
      if (f.status_ueberschreibt && st) {
        st = new Map(st);
        for (const [k, v] of Object.entries(f.status_ueberschreibt)) { if (v === null) st.delete(k); else st.set(k, v); }
      }
      const r = ersatzuebungen(katalog, equipment, f.uebung, { have: have.get(f.profil)!, status: st, ort: f.ort ?? undefined, hotel: f.hotel, n: f.n, bevorzugt: f.bevorzugt });
      gruende.add(r.bevorzugt?.grund ?? "verwendet");
      const gleich = r.anzahl === f.anzahl && JSON.stringify(r.treffer.map((t) => [t.id, t.gruende])) === JSON.stringify(f.treffer.map((t) => [t.id, t.gruende]))
        && r.bevorzugt?.id === f.bevorzugt_ergebnis.id && r.bevorzugt.verwendet === f.bevorzugt_ergebnis.verwendet && r.bevorzugt.grund === f.bevorzugt_ergebnis.grund;
      if (!gleich) abw.push(`${f.profil}/${f.uebung}/${f.bevorzugt}`);
    }
    expect(abw.slice(0, 5)).toEqual([]);
    // alle acht Gründe und der Erfolgsfall sind im Golden vertreten
    expect([...gruende].sort()).toEqual(["belastung-ausgeblendet", "belastung-schlechter", "belastung-unbewertet", "falscher-ort", "gleiche-uebung", "nicht-hoteltauglich", "nicht-verfuegbar", "unbekannt", "verwendet"]);
  });
  it("Invarianten: verwendet = Platz 1 mit 6 Codes, sonst nirgends; nie unverfügbar/schlechter", () => {
    for (const f of GB) {
      const e = f.bevorzugt_ergebnis;
      if (e.verwendet) {
        expect(f.treffer[0]!.id).toBe(f.bevorzugt);
        expect(f.treffer[0]!.gruende.length).toBe(6);
        expect(f.treffer[0]!.gruende[5]).toBe("bevorzugt");
        expect(f.treffer.filter((t) => t.id === f.bevorzugt).length).toBe(1);
      } else {
        expect(f.treffer.some((t) => t.id === f.bevorzugt)).toBe(false);
        expect(e.grund === null).toBe(false);
      }
    }
  });
});

describe("Ersatzübungen: bevorzugte Übung (A5.1), Verhalten", () => {
  it("nicht passendes Muster zählt nicht: Platz 1, Begründung mit 6. Code", () => {
    const r = ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, bevorzugt: "kniebeuge" });
    expect(r.treffer[0]!.id).toBe("kniebeuge");
    expect(r.treffer[0]!.gruende.length).toBe(6);
    expect(r.treffer.length).toBe(5);
    expect(r.bevorzugt).toEqual({ id: "kniebeuge", verwendet: true, grund: null });
    expect(begruendungText(r.treffer[0]!.gruende)).toMatch(/bevorzugt/);
  });
  it("nicht verfügbar, ausgeblendet, schlechter: erscheint nicht, mit Grund", () => {
    const ohne = ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("ohne-geraete")!, bevorzugt: "lh-bankdruecken" });
    expect(ohne.bevorzugt).toEqual({ id: "lh-bankdruecken", verwendet: false, grund: "nicht-verfuegbar" });
    expect(ohne.treffer.some((t) => t.id === "lh-bankdruecken")).toBe(false);
    const st = new Map<string, Bewertungsstatus>(katalog.map((x) => [x.id, "ok"]));
    st.set("kniebeuge", "ausblenden");
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, status: st, bevorzugt: "kniebeuge" }).bevorzugt?.grund).toBe("belastung-ausgeblendet");
    st.set("kniebeuge", "vorsicht");
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, status: st, bevorzugt: "kniebeuge" }).bevorzugt?.grund).toBe("belastung-schlechter");
    st.delete("kniebeuge");
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, status: st, bevorzugt: "kniebeuge" }).bevorzugt?.grund).toBe("belastung-unbewertet");
  });
  it("ohne bevorzugt unverändert; unbekannt/gleiche Übung ohne Wirkung", () => {
    const a = ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")! });
    expect(a.bevorzugt).toBeUndefined();
    const b = ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, bevorzugt: "gibt-es-nicht" });
    expect(b.treffer).toEqual(a.treffer);
    expect(b.bevorzugt?.grund).toBe("unbekannt");
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, bevorzugt: "liegestuetz" }).bevorzugt?.grund).toBe("gleiche-uebung");
  });
  it("bereits passende Übung rückt auf Platz 1, Anzahl bleibt", () => {
    const a = ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, n: 50 });
    const zweite = a.treffer[3]!.id;
    const b = ersatzuebungen(katalog, equipment, "liegestuetz", { have: have.get("alles")!, n: 50, bevorzugt: zweite });
    expect(b.treffer[0]!.id).toBe(zweite);
    expect(b.anzahl).toBe(a.anzahl);
    expect(b.treffer.length).toBe(a.treffer.length);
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
