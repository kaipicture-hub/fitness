import exercises from "../../../data/exercises.json" with { type: "json" };
import { describe, expect, it } from "./harness.ts";
import { TRACKING_TYPEN } from "../src/model/tracking.ts";
import type { TrackingTyp } from "../src/model/types.ts";
import { anstrengungText, anzeigeSatz, effektiveLast, satzVolumen, validiereSatz } from "../src/training/index.ts";
import type { SatzWerte, UebungsProfil } from "../src/training/index.ts";

describe("Validierung je Tracking-Typ (alle 9)", () => {
  // [Typ, gültiger erledigter Satz, Pflichtfeld, das fehlen darf -> Fehler]
  const gueltig: [TrackingTyp, SatzWerte][] = [
    ["gewicht_wdh", { gewicht_kg: 47.5, wdh: 10 }],
    ["wdh", { wdh: 12 }],
    ["koerpergewicht_plus", { wdh: 8, zusatz_kg: 10 }],
    ["assistiert", { wdh: 6, hilfe_kg: 23 }],
    ["zeit", { zeit_s: 45, ziel_s: 60 }],
    ["zeit_gewicht", { gewicht_kg: 16, zeit_s: 40 }],
    ["distanz_zeit", { distanz_m: 5000, zeit_s: 1500, kcal: 320, puls_avg: 148 }],
    ["distanz_gewicht", { distanz_m: 40, gewicht_kg: 32 }],
    ["zeit_cardio", { zeit_s: 1200, intervall: { arbeit_s: 30, pause_s: 15, runden: 8 } }],
  ];
  it("deckt alle Tracking-Typen ab", () => {
    expect(gueltig.map((g) => g[0]).sort()).toEqual([...TRACKING_TYPEN].sort());
  });
  for (const [t, s] of gueltig) {
    it(`${t}: gültiger erledigter Satz`, () => {
      expect(validiereSatz(t, { ...s, erledigt: true })).toEqual({ ok: true, fehler: [], hinweise: [] });
    });
  }
  const pflicht: [TrackingTyp, string][] = [
    ["gewicht_wdh", "gewicht_kg"], ["gewicht_wdh", "wdh"], ["wdh", "wdh"], ["koerpergewicht_plus", "wdh"], ["assistiert", "hilfe_kg"],
    ["assistiert", "wdh"], ["zeit", "zeit_s"], ["zeit_gewicht", "gewicht_kg"], ["zeit_gewicht", "zeit_s"], ["distanz_zeit", "distanz_m"],
    ["distanz_zeit", "zeit_s"], ["distanz_gewicht", "distanz_m"], ["distanz_gewicht", "gewicht_kg"], ["zeit_cardio", "zeit_s"],
  ];
  for (const [t, f] of pflicht) {
    it(`${t}: erledigt ohne ${f} -> fehlt`, () => {
      const s: Record<string, unknown> = { ...gueltig.find((g) => g[0] === t)![1], erledigt: true };
      delete s[f];
      const p = validiereSatz(t, s as SatzWerte);
      expect(p.ok).toBe(false);
      expect(p.fehler).toContain(p.fehler.find((x) => x.feld === f && x.code === "fehlt"));
      expect(p.fehler.some((x) => x.feld === f && x.code === "fehlt")).toBe(true);
    });
    it(`${t}: offener Satz ohne ${f} ist ok`, () => {
      const s: Record<string, unknown> = { ...gueltig.find((g) => g[0] === t)![1] };
      delete s[f];
      expect(validiereSatz(t, s as SatzWerte).ok).toBe(true);
    });
  }
  const bereiche: [string, TrackingTyp, SatzWerte, string, string][] = [
    ["negatives Gewicht", "gewicht_wdh", { gewicht_kg: -1, wdh: 5 }, "gewicht_kg", "zu_klein"],
    ["Gewicht 1001", "gewicht_wdh", { gewicht_kg: 1001, wdh: 5 }, "gewicht_kg", "zu_gross"],
    ["Wdh 0 erledigt", "gewicht_wdh", { gewicht_kg: 50, wdh: 0, erledigt: true }, "wdh", "zu_klein"],
    ["Wdh 7,5", "gewicht_wdh", { gewicht_kg: 50, wdh: 7.5 }, "wdh", "nicht_ganzzahlig"],
    ["Wdh NaN", "wdh", { wdh: Number.NaN }, "wdh", "keine_zahl"],
    ["Zeit 0 erledigt", "zeit", { zeit_s: 0, erledigt: true }, "zeit_s", "zu_klein"],
    ["Zeit 25 h", "zeit", { zeit_s: 90_000 }, "zeit_s", "zu_gross"],
    ["Distanz 0 erledigt", "distanz_zeit", { distanz_m: 0, zeit_s: 60, erledigt: true }, "distanz_m", "zu_klein"],
    ["Puls 20", "distanz_zeit", { distanz_m: 100, zeit_s: 60, puls_avg: 20 }, "puls_avg", "zu_klein"],
    ["Hilfe negativ", "assistiert", { wdh: 5, hilfe_kg: -5 }, "hilfe_kg", "zu_klein"],
    ["Zusatz -300", "koerpergewicht_plus", { wdh: 5, zusatz_kg: -300 }, "zusatz_kg", "zu_klein"],
    ["Zusatz negativ ok (Band) -15", "koerpergewicht_plus", { wdh: 5, zusatz_kg: -15 }, "", ""],
    ["Hilfe 0 ok", "assistiert", { wdh: 5, hilfe_kg: 0, erledigt: true }, "", ""],
    ["Gewicht 0 ok (leere Stange)", "gewicht_wdh", { gewicht_kg: 0, wdh: 5, erledigt: true }, "", ""],
    ["RIR 11", "gewicht_wdh", { gewicht_kg: 50, wdh: 5, rir: 11 }, "rir", "zu_gross"],
    ["RIR 1,5", "gewicht_wdh", { gewicht_kg: 50, wdh: 5, rir: 1.5 }, "rir", "nicht_ganzzahlig"],
    ["RPE 8,5 ok", "gewicht_wdh", { gewicht_kg: 50, wdh: 5, rpe: 8.5 }, "", ""],
    ["RPE 8,3", "gewicht_wdh", { gewicht_kg: 50, wdh: 5, rpe: 8.3 }, "rpe", "falscher_schritt"],
    ["RPE 0,5", "gewicht_wdh", { gewicht_kg: 50, wdh: 5, rpe: 0.5 }, "rpe", "zu_klein"],
    ["Intervall Runden 0", "zeit_cardio", { zeit_s: 60, intervall: { arbeit_s: 30, pause_s: 10, runden: 0 } }, "intervall", "intervall_ungueltig"],
  ];
  for (const [name, t, s, feld, code] of bereiche) {
    it(`Bereich: ${name}`, () => {
      const p = validiereSatz(t, s);
      if (!feld) expect(p.ok).toBe(true);
      else expect(p.fehler.some((x) => x.feld === feld && x.code === code)).toBe(true);
    });
  }
  it("fremde Werte nur als Hinweis", () => {
    const p = validiereSatz("wdh", { wdh: 10, gewicht_kg: 20 });
    expect(p.ok).toBe(true);
    expect(p.hinweise).toEqual([{ feld: "gewicht_kg", code: "nicht_fuer_typ" }]);
  });
  it("RIR/RPE-Widerspruch als Hinweis", () => {
    expect(validiereSatz("gewicht_wdh", { gewicht_kg: 50, wdh: 5, rir: 2, rpe: 6 }).hinweise).toEqual([{ feld: "rpe", code: "rir_rpe_abweichend" }]);
    expect(validiereSatz("gewicht_wdh", { gewicht_kg: 50, wdh: 5, rir: 2, rpe: 8 }).hinweise).toEqual([]);
  });
  it("null zählt als leer", () => {
    expect(validiereSatz("gewicht_wdh", { gewicht_kg: 50, wdh: 5, rir: null, zusatz_kg: null }).ok).toBe(true);
  });
});

describe("Anzeige", () => {
  const P = (tracking: TrackingTyp, extra: Partial<UebungsProfil> = {}): UebungsProfil => ({ tracking, ...extra });
  const tab: [string, UebungsProfil, SatzWerte, object, string, unknown][] = [
    ["gewicht_wdh gesamt", P("gewicht_wdh", { gewicht_eingabe: "gesamt" }), { gewicht_kg: 47.5, wdh: 10 }, {}, "47,5 kg × 10", undefined],
    ["gewicht_wdh pro-hand", P("gewicht_wdh", { gewicht_eingabe: "pro-hand" }), { gewicht_kg: 20, wdh: 10 }, {}, "20 kg × 10", { art: "je_hand", wert: "40 kg" }],
    ["gewicht_wdh pro-hand einseitig", P("gewicht_wdh", { gewicht_eingabe: "pro-hand", unilateral: true }), { gewicht_kg: 20, wdh: 10 }, {}, "20 kg × 10", { art: "je_hand", wert: "40 kg" }],
    ["gewicht_wdh pro-seite", P("gewicht_wdh", { gewicht_eingabe: "pro-seite" }), { gewicht_kg: 30, wdh: 8 }, {}, "30 kg × 8", { art: "je_seite", wert: "60 kg" }],
    ["gewicht_wdh stange+scheiben", P("gewicht_wdh", { gewicht_eingabe: "stange+scheiben" }), { gewicht_kg: 100, wdh: 5 }, {}, "100 kg × 5", { art: "inkl_stange" }],
    ["gewicht_wdh scheiben-einseitig", P("gewicht_wdh", { gewicht_eingabe: "scheiben-einseitig" }), { gewicht_kg: 25, wdh: 8 }, {}, "25 kg × 8", { art: "scheiben_einseitig" }],
    ["gewicht_wdh lb", P("gewicht_wdh"), { gewicht_kg: 100, wdh: 5 }, { einheit: "lb" }, "220,5 lb × 5", undefined],
    ["gewicht_wdh mit Widerstand", P("gewicht_wdh"), { gewicht_kg: 0, wdh: 12, widerstand: "stark" }, {}, "0 kg × 12 · stark", undefined],
    ["wdh", P("wdh"), { wdh: 12 }, {}, "12 Wdh", undefined],
    ["wdh mit Zusatz", P("wdh"), { wdh: 12, zusatz_kg: 5 }, {}, "+5 kg × 12", undefined],
    ["k_plus ohne Zusatz", P("koerpergewicht_plus", { koerpergewicht_anteil: 0.64 }), { wdh: 15 }, { koerpergewicht_kg: 80 }, "15 Wdh", { art: "effektiv", wert: "51,2 kg" }],
    ["k_plus Zusatz", P("koerpergewicht_plus", { koerpergewicht_anteil: 1 }), { wdh: 5, zusatz_kg: 20 }, { koerpergewicht_kg: 80 }, "+20 kg × 5", { art: "effektiv", wert: "100 kg" }],
    ["k_plus ohne KG", P("koerpergewicht_plus", { koerpergewicht_anteil: 1 }), { wdh: 5, zusatz_kg: -10 }, {}, "−10 kg × 5", undefined],
    ["assistiert", P("assistiert", { koerpergewicht_anteil: 1 }), { wdh: 8, hilfe_kg: 23 }, { koerpergewicht_kg: 80 }, "−23 kg × 8", { art: "effektiv", wert: "57 kg" }],
    ["zeit", P("zeit"), { zeit_s: 45 }, {}, "0:45", undefined],
    ["zeit mit Ziel", P("zeit"), { zeit_s: 45, ziel_s: 60 }, {}, "0:45 / 1:00", undefined],
    ["zeit_gewicht", P("zeit_gewicht"), { gewicht_kg: 16, zeit_s: 40 }, {}, "16 kg · 0:40", undefined],
    ["distanz_zeit", P("distanz_zeit"), { distanz_m: 5000, zeit_s: 1500 }, {}, "5 km · 25:00", { art: "tempo", wert: "5:00 /km" }],
    ["distanz_zeit kurz", P("distanz_zeit"), { distanz_m: 400, zeit_s: 100 }, {}, "400 m · 1:40", { art: "tempo", wert: "4:10 /km" }],
    ["distanz_gewicht pro-hand", P("distanz_gewicht", { gewicht_eingabe: "pro-hand" }), { gewicht_kg: 32, distanz_m: 40 }, {}, "32 kg · 40 m", { art: "je_hand", wert: "64 kg" }],
    ["zeit_cardio", P("zeit_cardio"), { zeit_s: 3725 }, {}, "1:02:05", undefined],
    ["zeit_cardio Intervall", P("zeit_cardio"), { zeit_s: 600, intervall: { arbeit_s: 30, pause_s: 15, runden: 8 } }, {}, "10:00", { art: "intervall", wert: "8 × 0:30/0:15" }],
  ];
  for (const [name, prof, satz, opt, text, hinweis] of tab) {
    it(name, () => {
      const a = anzeigeSatz(prof, satz, opt);
      expect(a.text).toBe(text);
      expect(a.hinweis).toEqual(hinweis);
    });
  }
  it("Anstrengung RIR/RPE umschaltbar", () => {
    const tabelle: [SatzWerte, "rir" | "rpe" | "aus", string | null][] = [
      [{ rir: 2 }, "rir", "RIR 2"], [{ rir: 2 }, "rpe", "RPE 8"], [{ rpe: 8.5 }, "rpe", "RPE 8,5"], [{ rpe: 8.5 }, "rir", "RIR 2"],
      [{ rir: 0 }, "rpe", "RPE 10"], [{}, "rir", null], [{ rir: 2 }, "aus", null],
    ];
    for (const [s, skala, e] of tabelle) expect(anstrengungText(s, skala)).toBe(e);
  });
});

describe("Gegen den Übungsbestand (702 Übungen)", () => {
  const liste = exercises as unknown as (UebungsProfil & { id: string; gewicht_eingabe: UebungsProfil["gewicht_eingabe"] })[];
  it("jeder Tracking-Typ der Daten ist bekannt, jeder Modus liefert Faktor-Logik ohne Ausnahme", () => {
    expect(liste.length).toBeGreaterThan(600);
    for (const u of liste) {
      expect(TRACKING_TYPEN).toContain(u.tracking);
      const satz: SatzWerte = { gewicht_kg: 20, wdh: 10, zeit_s: 30, distanz_m: 100, hilfe_kg: 10, zusatz_kg: 0 };
      const l = effektiveLast(u, satz, 80);
      if (["zeit", "zeit_cardio", "distanz_zeit"].includes(u.tracking)) expect(l.last_kg).toBeNull();
      else if (l.last_kg !== null) expect(l.last_kg).toBeGreaterThan(-1);
      satzVolumen(u, satz, 80);
      anzeigeSatz(u, satz, { koerpergewicht_kg: 80 });
    }
  });
  it("Übungen mit Körpergewichtsanteil: Typ wdh/koerpergewicht_plus/assistiert; ohne KG keine Last", () => {
    const mitAnteil = liste.filter((u) => u.koerpergewicht_anteil);
    expect(mitAnteil.length).toBeGreaterThan(100);
    for (const u of mitAnteil) {
      expect(["wdh", "koerpergewicht_plus", "assistiert"]).toContain(u.tracking);
      expect(effektiveLast(u, { wdh: 5, hilfe_kg: 0 }, null).last_kg).toBeNull();
      expect(effektiveLast(u, { wdh: 5, hilfe_kg: 0 }, 80).last_kg).toBe(Math.round(80 * u.koerpergewicht_anteil! * 1000) / 1000);
    }
  });
  it("Einseitige Übung: Faktor nur nach Gewichtsmodus (pro-hand = zwei Hanteln, gesamt = eine)", () => {
    const u = liste.find((x) => x.gewicht_eingabe === "pro-hand" && x.unilateral);
    expect(u).toBeTruthy();
    expect(effektiveLast(u!, { gewicht_kg: 20, wdh: 10 }).last_kg).toBe(40);
    const u1 = liste.find((x) => x.gewicht_eingabe === "gesamt" && x.unilateral && x.tracking === "gewicht_wdh");
    expect(effektiveLast(u1!, { gewicht_kg: 20, wdh: 10 }).last_kg).toBe(20);
    const u2 = liste.find((x) => x.gewicht_eingabe === "pro-hand" && !x.unilateral && x.tracking === "gewicht_wdh");
    expect(effektiveLast(u2!, { gewicht_kg: 20, wdh: 10 }).last_kg).toBe(40);
  });
});
