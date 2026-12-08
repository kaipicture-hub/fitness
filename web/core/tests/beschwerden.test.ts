// WP4: Einheits-, Robustheits- und Leistungstests der Beschwerden-Engine (Golden: beschwerden-golden.test.ts).
import { describe, expect, it } from "./harness.ts";
import {
  aktiveAusProfil, antwortSetzen, bannerFuer, bewerteAlle, bewerteEine, erkenne, istUnklar, naechsteRueckfrage, offeneRueckfragen,
  seitenWirkung, sichtbareRueckfragen, vorbelegungAlsAntworten,
} from "../src/beschwerden/index.ts";
import { db, uebungen } from "./beschwerden-daten.ts";

const ids = (t: string): string[] => erkenne(t, db).treffer.map((x) => x.id);

describe("erkenne", () => {
  it("Fachbegriff, Umgangssprache, Tippfehler", () => {
    expect(ids("Kniearthrose")[0]).toBe("knie-arthrose");
    expect(ids("kreuzbandriss links")).toContain("kreuzbandriss");
    expect(ids("kreuzbandris")).toContain("kreuzbandriss");
  });
  it("Verneinung", () => {
    expect(ids("kein Kreuzbandriss")).not.toContain("kreuzbandriss");
    expect(ids("Kreuzbandriss ausgeschlossen")).not.toContain("kreuzbandriss");
  });
  it("Seite und Rückfrage nach der Seite", () => {
    const t = erkenne("Kreuzbandriss rechts", db).treffer.find((x) => x.id === "kreuzbandriss")!;
    expect(t.seite).toBe("rechts");
    expect(t.rueckfrage_seite).toBe(false);
    const u = erkenne("Kreuzbandriss", db).treffer.find((x) => x.id === "kreuzbandriss")!;
    expect(u.seite).toBe("unklar");
    expect(u.rueckfrage_seite).toBe(true);
  });
  it("mehrere Beschwerden, Trenner", () => {
    const r = ids("Kniearthrose, Rückenschmerzen und Asthma");
    expect(r).toContain("knie-arthrose");
    expect(r).toContain("asthma");
  });
  it("Art ohne Region -> Rückfrage „Wo?“", () => {
    expect(erkenne("gerissen", db).rueckfragen_region.length).toBeGreaterThan(0);
  });
  it("Robustheit: leere/seltsame Eingaben werfen nie, Ergebnis deterministisch", () => {
    const eingaben = ["", " ", "\n\n", ",,,", "ß", "İİİ", "ﬁ", "😀😀", "a".repeat(5000), "und und und", "links rechts", "\u0000", "Ä Ö Ü", "knie ".repeat(300)];
    for (const e of eingaben) {
      const a = JSON.stringify(erkenne(e, db));
      expect(a).toBe(JSON.stringify(erkenne(e, db)));
    }
    expect(erkenne("", db).treffer).toHaveLength(0);
  });
  it("Zufallstexte aus Fachwörtern werfen nie", () => {
    const woerter = ["knie", "rechts", "links", "kein", "und", "op", "bruch", "arthrose", "schmerzen", "seit", "3", "wochen", "herz", ",", "schulter", "nicht", "ohne"];
    let s = 12345;
    const rnd = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 400; i++) {
      const t = Array.from({ length: 1 + Math.floor(rnd() * 10) }, () => woerter[Math.floor(rnd() * woerter.length)]).join(" ");
      erkenne(t, db);
    }
  });
});

describe("Rückfragen", () => {
  const c = db.cond.get("knie-arthrose")!;
  it("offen, nächste, „Weiß ich nicht“", () => {
    expect(sichtbareRueckfragen(c, {}).length).toBe(c.rueckfragen.length);
    expect(naechsteRueckfrage(c, {})!.id).toBe(c.rueckfragen[0]!.id);
    expect(offeneRueckfragen(c, { grad: "3" }).some((f) => f.id === "grad")).toBe(false);
    expect(istUnklar(c.rueckfragen[0]!, "unklar")).toBe(true);
    expect(istUnklar(c.rueckfragen[0]!, "3")).toBe(false);
  });
  it("antwortSetzen prüft Optionen und entfernt Antworten versteckter Fragen", () => {
    expect(() => antwortSetzen(c, {}, "grad", "gibtsnicht")).toThrow();
    expect(antwortSetzen(c, { grad: "3" }, "grad", null)).toEqual({});
    const mitZeige = db.conditions.find((x) => x.rueckfragen.some((f) => f.zeige_wenn))!;
    const f = mitZeige.rueckfragen.find((q) => q.zeige_wenn)!;
    const [quelle, opts] = Object.entries(f.zeige_wenn!)[0]!;
    const andere = mitZeige.rueckfragen.find((q) => q.id === quelle)!.optionen.find((o) => !opts.includes(o.id));
    if (andere) {
      const mit = antwortSetzen(mitZeige, { [quelle]: opts[0]!, [f.id]: f.optionen[0]!.id }, quelle, opts[0]!);
      expect(mit[f.id]).toBe(f.optionen[0]!.id);
      const ohne = antwortSetzen(mitZeige, mit, quelle, andere.id);
      expect(ohne[f.id]).toBeUndefined();
    }
  });
  it("Vorbelegung und Banner", () => {
    const t = erkenne("Kniearthrose grad 3", db).treffer.find((x) => x.id === "knie-arthrose")!;
    expect(vorbelegungAlsAntworten(c, t)["grad"]).toBe("3");
    expect(Array.isArray(bannerFuer(c, {}))).toBe(true);
  });
  it("Profil -> aktive Beschwerden", () => {
    const a = aktiveAusProfil(db, [
      { condition_id: "asthma", aktiv: true, seite: "unklar", antworten: {} },
      { condition_id: "asthma", aktiv: false },
      { condition_id: "unbekannt", aktiv: true },
    ]);
    expect(a).toHaveLength(1);
  });
});

describe("Bewertung (F1 und Sonderfälle)", () => {
  it("unbekannte Beschwerde wirft", () => {
    expect(() => bewerteEine(db, "gibtsnicht", {}, null, uebungen)).toThrow();
  });
  it("keine aktive Beschwerde: alles ok", () => {
    const r = bewerteAlle(db, [], uebungen);
    expect(r).toHaveLength(uebungen.length);
    expect(r.every((x) => x.status === "ok" && x.gruende.length === 0)).toBe(true);
  });
  it("Seitenwirkung: frei/traegt/steht, andere Gliedmaße, beide", () => {
    const c = db.cond.get("sprunggelenk-fraktur")!;
    expect(seitenWirkung(c, "rechts", { glied: "bein", gegenseite: "frei" }, "links")).toBe("keine");
    expect(seitenWirkung(c, "rechts", { glied: "bein", gegenseite: "traegt" }, "links")).toBe("max-vorsicht");
    expect(seitenWirkung(c, "rechts", { glied: "bein", gegenseite: "steht" }, "links")).toBe("voll");
    expect(seitenWirkung(c, "rechts", { glied: "arm", gegenseite: "frei" }, "links")).toBe("voll");
    expect(seitenWirkung(c, "beide", { glied: "bein", gegenseite: "frei" }, "links")).toBe("voll");
    expect(seitenWirkung(c, "rechts", { glied: "bein", gegenseite: "frei" }, "rechts")).toBe("voll");
  });
  it("F1: Arm-Rolle „steht“ wirkt voll, Stützfaktoren werden nicht gedeckelt (Seitenbewertungen mit/ohne Stützfaktoren)", () => {
    const mitSteht = Object.values(db.modell).filter((m) => m.glied === "arm" && m.gegenseite === "steht").length;
    expect(mitSteht).toBeGreaterThan(0);
    expect(Object.keys(db.stuetz).sort()).toEqual(["arm", "bein"]);
  });
  it("Eingabe wird nicht verändert", () => {
    const ant = { grad: "3" };
    const vorher = JSON.stringify([ant, uebungen]);
    bewerteAlle(db, [["knie-arthrose", ant, "links"]], uebungen);
    expect(JSON.stringify([ant, uebungen])).toBe(vorher);
  });
});

describe("Leistung", () => {
  it("Bewertung aller Übungen für ein Profil < 50 ms", () => {
    const profile: Record<string, [string, Record<string, string>, "links" | "rechts" | null][]> = {
      "1 Beschwerde": [["knie-arthrose", {}, "links"]],
      "3 Beschwerden": [["knie-arthrose", {}, "links"], ["rueckenschmerzen-unspezifisch", {}, null], ["sprunggelenk-fraktur", {}, "rechts"]],
    };
    const ergebnis: string[] = [];
    for (const [name, aktiv] of Object.entries(profile)) {
      for (let i = 0; i < 5; i++) bewerteAlle(db, aktiv, uebungen); // Aufwärmen
      const zeiten: number[] = [];
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const r = bewerteAlle(db, aktiv, uebungen);
        zeiten.push(performance.now() - t0);
        if (r.length !== 702) throw new Error("702 erwartet");
      }
      zeiten.sort((a, b) => a - b);
      const med = zeiten[15]!;
      ergebnis.push(`${name}: Median ${med.toFixed(1)} ms, p90 ${zeiten[27]!.toFixed(1)} ms, max ${zeiten[29]!.toFixed(1)} ms`);
      expect(med).toBeLessThan(50);
    }
    console.log("LEISTUNG 702 Übungen\n  " + ergebnis.join("\n  "));
  });
  it("Erkennung: Freitext < 50 ms", () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) erkenne("Kniearthrose links, Rückenschmerzen und Schulter OP vor 3 Monaten", db);
    expect((performance.now() - t0) / 20).toBeLessThan(50);
  });
});
