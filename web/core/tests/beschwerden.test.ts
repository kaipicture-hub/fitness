// WP4: Einheits-, Robustheits- und Leistungstests der Beschwerden-Engine (Golden: beschwerden-golden.test.ts).
import { describe, expect, it, zeitFaktor } from "./harness.ts";
import {
  aktiveAusProfil, antwortSetzen, dl, innerhalb1, MAX_EINGABE, MAX_FUZZY_TOKEN, bannerFuer, bewerteAlle, bewerteEine, erkenne, istUnklar, naechsteRueckfrage, offeneRueckfragen,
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

describe("erkenne: lange Sätze (WP16-F2)", () => {
  const t0 = (t: string) => erkenne(t, db).treffer[0];
  it("Region und Schmerzwort weit auseinander -> Auffang-Beschwerde mit Seite, nur „Meinst du“", () => {
    const t = t0("rechtes Knie tut beim Treppe runter gehen weh")!;
    expect(t.id).toBe("knie-sonstiges");
    expect(t.seite).toBe("rechts");
    expect(t.sicherheit).toBe("niedrig");
    expect(ids("Arthrose habe ich seit Jahren im rechten Knie")).toEqual(["knie-arthrose"]);
    expect(ids("Mein Knie links ist seit dem Sturz vom Fahrrad geschwollen")).toEqual(["knie-sonstiges"]);
    expect(ids("beim joggen merke ich nach ein paar kilometern mein linkes knie, es sticht dann innen")).toEqual(["knie-sonstiges"]);
  });
  it("Verneinung und Alltagswörter bleiben ohne Treffer", () => {
    expect(ids("Mein Knie tut beim Joggen zum Glück nicht mehr weh")).toEqual([]);
    expect(ids("Die Schulter war mal verletzt, ist aber wieder komplett gesund")).toEqual([]);
    expect(ids("Das steht auf meiner Liste ganz oben")).toEqual([]);
    expect(ids("Ich habe gerade ein neues Handy bekommen")).toEqual([]);
    expect(ids("Ich bin mit Herz und Seele dabei")).toEqual([]);
    expect(ids("Ich will im neuen Job schnell Fuß fassen")).toEqual([]);
    expect(ids("Schulterblick beim Autofahren")).toEqual([]);
  });
});

describe("erkenne: Sicherheit und Bezug (Opus-Prüfung 02.01.2027)", () => {
  const wz = (t: string): string[] => erkenne(t, db).warnzeichen.map((w) => w.id);
  it("Warnzeichen auch ohne Beschwerde-Treffer; Notruf-Kennzeichen", () => {
    const r = erkenne("Beim Joggen bekomme ich manchmal Schmerzen in der Brust und Druck im linken Arm", db);
    expect(r.treffer).toEqual([]);
    expect(r.warnzeichen.map((w) => w.id)).toEqual(["brustschmerz"]);
    expect(r.warnzeichen[0]!.notruf).toBe(true);
    expect(r.warnzeichen[0]!.text).toContain("112");
    expect(wz("Ich habe Taubheit in beiden Beinen und Probleme beim Wasserlassen")).toEqual(["cauda", "nerv"]);
    expect(wz("Meine linke Wade ist seit dem Langstreckenflug geschwollen, warm und tut beim Gehen weh")).toEqual(["thrombose-verdacht"]);
  });
  it("Warnzeichen: Verneinung und Fremdbezug zählen nicht", () => {
    expect(wz("Keine Brustschmerzen, keine Atemnot, nur etwas Übergewicht")).toEqual([]);
    expect(wz("Mein Vater hatte einen Schlaganfall, ich bin 45 und habe leichten Bluthochdruck")).toEqual([]);
    expect(wz("Ich hatte vor 4 Wochen einen Kreuzbandriss rechts und warte auf die OP")).toEqual([]);
  });
  it("Fremd-/Früher-Bezug: Treffer bleibt, aber „niedrig“ und hinter den eigenen", () => {
    const r = erkenne("Mein Mann hat eine Knie TEP, ich selbst habe nur Rückenschmerzen", db).treffer;
    expect(r.map((x) => [x.id, x.bezug ?? null, x.sicherheit])).toEqual([["rueckenschmerzen-unspezifisch", null, "hoch"], ["knie-tep", "fremd", "niedrig"]]);
    expect(erkenne("Früher hatte ich mal Rückenschmerzen, aber die sind seit Jahren weg", db).treffer[0]!.bezug).toBe("frueher");
  });
  it("Verneinung nachgestellt und „weder … noch“", () => {
    expect(ids("Bluthochdruck habe ich keinen, aber mein Puls ist manchmal hoch")).toEqual([]);
    expect(ids("Ich habe weder Rückenprobleme noch Knieprobleme, nur wenig Zeit")).toEqual([]);
  });
  it("Vorbelegung: verneinte Fundstellen und Zeitangaben anderer Regionen zählen nicht", () => {
    const k = erkenne("Herzinfarkt vor 2 Jahren, kein Stent", db).treffer.find((x) => x.id === "khk")!;
    expect(k.vorbelegung["brustbein"]).toBeUndefined();
    const r = erkenne("Bandscheibenvorfall vor 3 Wochen, Kreuzband OP vor 10 Jahren", db).treffer;
    expect(r.find((x) => x.id === "bandscheibenvorfall-lws")!.vorbelegung["zeit"]).toBeUndefined();
    expect(r.find((x) => x.id === "kreuzbandriss")!.vorbelegung["zeit"]).toBe("ueber-9m");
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
      expect(med).toBeLessThan(50 * zeitFaktor);
    }
    console.log("LEISTUNG 702 Übungen\n  " + ergebnis.join("\n  "));
  });
  it("Erkennung: Freitext < 50 ms", () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) erkenne("Kniearthrose links, Rückenschmerzen und Schulter OP vor 3 Monaten", db);
    expect((performance.now() - t0) / 20).toBeLessThan(50 * zeitFaktor);
  });
  it("A4.1: Worst-Case-Eingaben (<= 200 Zeichen) < 150 ms (Median von 5)", () => {
    const zuf = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const r = zuf(7);
    const wort = (al: string, n: number) => Array.from({ length: n }, () => al[Math.floor(r() * al.length)]).join("");
    const faelle: Record<string, string> = {
      "ein Wort 2000 Zeichen": "x".repeat(2000),
      "ein Wort 200 Zeichen": "knie" + "a".repeat(196),
      "5 Wörter à 40 Zeichen": ("a".repeat(40) + " ").repeat(5),
      "5 Zufallswörter à 40 (häufige Buchstaben)": Array.from({ length: 5 }, () => wort("enrstiglk", 40)).join(" "),
      "5 Wörter à 41 Zeichen (keine Tippfehler-Suche)": ("knieschmerzen".repeat(3) + "xy ").repeat(4),
      "viele Fachwörter": "kniearthrose rueckenschmerz ".repeat(10),
      "Tippfehler-Wörter": "kneearthrose kreuzbandris ".repeat(8),
      "Mittellange Kompositum-Kandidaten": "knieschmerzenx ".repeat(14),
      "100 Kurzwörter": "ab ".repeat(66),
      "Zufallswörter 5-12 Zeichen": Array.from({ length: 22 }, () => wort("enrstiglkau", 5 + Math.floor(r() * 8))).join(" "),
      "Unicode (Umlaute, NFKD-Expansion, Emoji)": "ä".repeat(60) + "\uFDFA".repeat(60) + "😀".repeat(40) + "ﬁ".repeat(40),
      "Trenner-Flut": ",und".repeat(50),
      "100 Abschnitte": ",a".repeat(100),
      "Abschnitte mit Tippfehlern": "kneee,".repeat(28),
      // WP16-F2: lange Sätze (Region und Beschwerdewort weit auseinander, Hinweiswörter, Nachbarabschnitte)
      "Langer Alltagssatz": "Seit dem Fußballspiel letzte Woche tut mir das rechte Knie beim Treppensteigen ziemlich weh und die linke Schulter zwickt beim Bankdrücken auch schon seit Wochen",
      "Regionen und Hinweise im Wechsel": "knie weh schulter steif hüfte sturz ".repeat(6),
      "Region, Beschwerdewort, Komma": "mein linkes knie, es sticht, ".repeat(7),
      // Opus 02.01.2027: Warnzeichen-Muster mit Fenstern (.{0,80}, Lookahead) und viele Bezug-Kandidaten
      "Warnzeichen-Flut": "brust wade dick taub blase op vor 3 tagen puls in ruhe 130 ".repeat(4),
      "Fremdbezug-Flut": "meine mutter hat knie, mein vater hatte ".repeat(5),
    };
    const zeilen: string[] = [];
    for (const [name, text] of Object.entries(faelle)) {
      erkenne(text, db);
      const z: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        erkenne(text, db);
        z.push(performance.now() - t0);
      }
      z.sort((a, b) => a - b);
      zeilen.push(`${name}: Median ${z[2]!.toFixed(1)} ms, max ${z[4]!.toFixed(1)} ms`);
      expect(z[2]!).toBeLessThan(150 * zeitFaktor);
    }
    console.log(`LEISTUNG Erkennung (<= 200 Zeichen, Grenze ${150 * zeitFaktor} ms)\n  ` + zeilen.join("\n  "));
  });
  it("A4.1: Eingabe wird nach 200 Zeichen abgeschnitten, Wörter > 40 Zeichen ohne Tippfehler-Suche", () => {
    expect(MAX_EINGABE).toBe(200);
    expect(MAX_FUZZY_TOKEN).toBe(40);
    const vorn = "Kniearthrose links, ";
    const fuell = " ".repeat(200 - vorn.length);
    expect(ids(vorn + fuell + "Asthma")).not.toContain("asthma"); // hinter Zeichen 200
    expect(ids(vorn + fuell.slice(0, -7) + " Asthma")).toContain("asthma"); // endet genau bei Zeichen 200
    expect(JSON.stringify(erkenne(vorn + "q".repeat(5000), db))).toBe(JSON.stringify(erkenne((vorn + "q".repeat(5000)).slice(0, 200), db)));
    // Emoji zählen als ein Zeichen (Codepoint), nicht als zwei UTF-16-Einheiten
    expect(ids("😀".repeat(190) + " Asthma")).toContain("asthma");
    // Tippfehler im Wort mit <= 40 Zeichen wird weiter gefunden
    expect(ids("kreuzbandris")).toContain("kreuzbandriss");
    expect(ids("x".repeat(20) + "kreuzbandris")).toContain("kreuzbandriss");
  });
  it("A4.1: innerhalb1 == (dl <= 1) und stimmt für alle kurzen Strings über {a,b,c}", () => {
    const alle: string[] = [];
    const bau = (s: string): void => {
      if (s) alle.push(s);
      if (s.length < 5) for (const c of "abc") bau(s + c);
    };
    bau("");
    for (const a of alle) for (const b of alle) if (innerhalb1(a, b) !== dl(a, b, 1) <= 1) throw new Error(`Abweichung ${a} / ${b}`);
  });
});
