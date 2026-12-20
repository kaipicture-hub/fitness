// Opus-Abnahme Kernlogik (08.12.2026): Tests zu den bei der Abnahme direkt behobenen Fehlern (WP3–WP6).
import { describe, expect, it } from "./harness.ts";
import { BEISPIELE } from "./beispiele.ts";
import { db, quelle, seitenmodell, uebungen } from "./beschwerden-daten.ts";
import { equipment, katalog, ladeGolden } from "./suche-daten.ts";
import { pruefeZeile } from "../src/model/tables.ts";
import { Store, ValidierungsFehler } from "../src/store/store.ts";
import { formatHlc, geraeteHash } from "../src/hlc.ts";
import {
  aktiveAusProfil, bewerteAlle, ladeBeschwerdenDb, offeneRueckfragen, unbekannteAusProfil,
} from "../src/beschwerden/index.ts";
import type { BeschwerdenQuelle } from "../src/beschwerden/index.ts";
import { ersatzuebungen, hotelTauglich, uebungenMitEquipment } from "../src/suche/index.ts";
import type { Bewertungsstatus } from "../src/suche/index.ts";
import {
  effektiveLast, esstagZiel, fastenKonflikte, pruefeAusnahme, pruefeAusnahmeEntfernen, pruefeFastenPlan, tagestyp, wochenHinweise,
} from "../src/training/index.ts";
import type { FastenPlanEin } from "../src/training/index.ts";
import type { Json } from "../src/util/json.ts";
/** A6.1: Fasttage nur mit erfülltem Gate. */
const GATE_OK = { version: 2, geprueft_am: "2026-01-01", ergebnis: "frei", naechste_pruefung: "2099-01-01" } as const;

const T0 = 1_800_000_000_000;
const neu = (g = "a"): Store => Store.erzeuge({ geraetId: g, jetzt: () => T0 });

describe("Abnahme WP3: Datenschutz Beschwerden, Upsert auf Tombstone", () => {
  const B = BEISPIELE.beschwerden;
  it("Freitext als Frage-ID wird auch bei Teil-Zeilen aus dem Sync abgelehnt (Schlüssel auf Schema-Ebene)", () => {
    const s = neu();
    // Teil-Zeile: nur `antworten` kam per Sync an (Pflichtfelder fehlen lokal noch).
    s.wendeRemoteAn([{ tbl: "beschwerden", id: B.id, f: { antworten: [{ q1: "o1" }, formatHlc(T0 - 1000, 0, geraeteHash("b"))] } }]);
    expect(() => s.aendere("beschwerden", B.id, { antworten: { "Mein Knie tut seit Montag weh": "o1" } })).toThrow(ValidierungsFehler);
    s.aendere("beschwerden", B.id, { antworten: { q1: "o2" } });
    expect(s.hole("beschwerden", B.id)?.antworten).toEqual({ q1: "o2" });
    expect(() => s.aendere("beschwerden", B.id, { stopp_bestaetigt: { "freier text": 1 } })).toThrow(ValidierungsFehler);
  });
  it("content_version nur im ID-Format", () => {
    const d = { ...(B.daten as Record<string, Json>) };
    expect(pruefeZeile("beschwerden", B.id, { ...d, content_version: "2026.12.07-1" })).toEqual([]);
    expect(pruefeZeile("beschwerden", B.id, { ...d, content_version: "Knie tut weh" })).not.toHaveLength(0);
  });
  it("setze() auf gelöschte deterministische Zeile legt sie wieder an", () => {
    const s = neu();
    s.setze("fasten_ausnahmen", "fa-2027-01-05", { datum: "2027-01-05", typ: "essen" });
    s.loesche("fasten_ausnahmen", "fa-2027-01-05");
    expect(s.hole("fasten_ausnahmen", "fa-2027-01-05")).toBeUndefined();
    s.setze("fasten_ausnahmen", "fa-2027-01-05", { datum: "2027-01-05", typ: "essen" });
    expect(s.hole("fasten_ausnahmen", "fa-2027-01-05")?.typ).toBe("essen");
    // ausdrücklich gelöscht setzen bleibt möglich
    s.setze("fasten_ausnahmen", "fa-2027-01-05", { geloescht: true });
    expect(s.hole("fasten_ausnahmen", "fa-2027-01-05")).toBeUndefined();
  });
  it("Fastenplan: Rhythmus 1 und benachbarte 5:2-Tage werden abgelehnt", () => {
    const id = BEISPIELE.fasten_plaene.id;
    expect(pruefeZeile("fasten_plaene", id, { typ: "adf", gueltig_ab: "2027-01-01", adf: { start_datum: "2027-01-01", rhythmus: 1 } })).not.toHaveLength(0);
    expect(pruefeZeile("fasten_plaene", id, { typ: "fiveTwo", gueltig_ab: "2027-01-01", fiveTwo: { wochentage: [1, 4] } })).toEqual([]);
    expect(pruefeZeile("fasten_plaene", id, { typ: "fiveTwo", gueltig_ab: "2027-01-01", fiveTwo: { wochentage: [7, 1] } })).not.toHaveLength(0);
  });
});

describe("Abnahme WP4: fail-safe bei unerwarteten Daten", () => {
  const kopie = (): BeschwerdenQuelle => JSON.parse(JSON.stringify(quelle)) as BeschwerdenQuelle;
  const status = (d: typeof db, akt: Parameters<typeof bewerteAlle>[1]): string[] => bewerteAlle(d, akt, uebungen).map((r) => r.status);

  it("unbekannter Sperr-Status zählt wie „ausblenden“ (nie NaN → ok)", () => {
    const q = kopie();
    const c = q.conditions.find((x) => x.id === "rotatorenmanschette")!;
    const r = c.regeln.find((x) => x.sperre && x.sperre.length)!;
    const akt: Parameters<typeof bewerteAlle>[1] = [["rotatorenmanschette", { ...Object.fromEntries(Object.entries(r.wenn).map(([k, v]) => [k, v[0]!])) }, null]];
    const vorher = status(ladeBeschwerdenDb(q, seitenmodell), akt);
    for (const sp of r.sperre!) (sp as { status?: string }).status = "unbekannt";
    const nachher = status(ladeBeschwerdenDb(q, seitenmodell), akt);
    expect(nachher.filter((s) => s === "ausblenden").length).toBeGreaterThan(vorher.filter((s) => s === "ausblenden").length - 1);
    expect(nachher.every((s) => s === "ok" || s === "vorsicht" || s === "ausblenden")).toBe(true);
    // jede Übung mindestens so streng wie mit dem echten Status
    const R: Record<string, number> = { ok: 0, vorsicht: 1, ausblenden: 2 };
    expect(nachher.every((s, i) => R[s]! >= R[vorher[i]!]!)).toBe(true);
  });
  it("unbekannter max_status einer Empfehlung senkt nicht", () => {
    const q = kopie();
    const c = q.conditions.find((x) => x.id === "knie-arthrose")!;
    for (const e of c.empfohlen ?? []) (e as { max_status?: string }).max_status = "unbekannt";
    const ohne = kopie();
    ohne.conditions.find((x) => x.id === "knie-arthrose")!.empfohlen = [];
    const akt: Parameters<typeof bewerteAlle>[1] = [["knie-arthrose", { grad: "4" }, null]];
    expect(status(ladeBeschwerdenDb(q, seitenmodell), akt)).toEqual(status(ladeBeschwerdenDb(ohne, seitenmodell), akt));
  });
  it("unbekannte Antwort-Option = unbeantwortet (Standard), Frage wieder offen", () => {
    const c = db.cond.get("knie-arthrose")!;
    expect(status(db, [["knie-arthrose", { grad: "5" }, null]])).toEqual(status(db, [["knie-arthrose", {}, null]]));
    expect(status(db, [["knie-arthrose", { grad: 4 as unknown as string }, null]])).toEqual(status(db, [["knie-arthrose", {}, null]]));
    expect(offeneRueckfragen(c, { grad: "5" }).map((f) => f.id)).toContain("grad");
    expect(offeneRueckfragen(c, { grad: "4" }).map((f) => f.id)).not.toContain("grad");
  });
  it("Profil: gelöschte Einträge entfallen, unbekannte werden gemeldet", () => {
    const zeilen = [
      { condition_id: "knie-arthrose", aktiv: true, geloescht: true, antworten: {}, seite: "links" as const },
      { condition_id: "gibt-es-nicht", aktiv: true, antworten: {} },
      { condition_id: "asthma", aktiv: true, antworten: "kaputt" as unknown as Record<string, string> },
    ];
    expect(aktiveAusProfil(db, zeilen)).toEqual([["asthma", null, null]]);
    expect(unbekannteAusProfil(db, zeilen)).toEqual(["gibt-es-nicht"]);
  });
});

describe("Abnahme WP5: Ersatz fail-safe, Status vor Familie, Hotelmodus", () => {
  const EQ = ladeGolden<{ profile: { id: string; have: string[] }[] }>("equipment.json");
  const alles = EQ.profile.find((p) => p.id === "alles")!.have;
  it("fehlende Bewertung bei aktiven Beschwerden = „unbewertet“ (kein Ersatz)", () => {
    const st = new Map<string, Bewertungsstatus>([["liegestuetz", "vorsicht"]]);
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: alles, status: st }).anzahl).toBe(0);
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: alles, status: { liegestuetz: "vorsicht" } }).anzahl).toBe(0);
    expect(ersatzuebungen(katalog, equipment, "liegestuetz", { have: alles }).anzahl).toBeGreaterThan(0);
  });
  it("ok-Kandidaten vor vorsicht-Kandidaten, auch aus anderer Familie", () => {
    const st = new Map<string, Bewertungsstatus>(katalog.map((x) => [x.id, x.familie === "liegestuetz" ? "vorsicht" : "ok"]));
    const r = ersatzuebungen(katalog, equipment, "liegestuetz", { have: alles, status: st, n: 50 });
    const codes = r.treffer.map((t) => t.gruende[4]);
    expect(codes.indexOf("belastung-vorsicht") === -1 || codes.lastIndexOf("belastung-ok") < codes.indexOf("belastung-vorsicht")).toBe(true);
    expect(r.treffer[0]!.gruende[4]).toBe("belastung-ok");
  });
  it("Hotelmodus: nur unterwegs, klein, leise, drinnen", () => {
    const h = uebungenMitEquipment(katalog, equipment, alles, undefined, true);
    expect(h.length).toBeGreaterThan(50);
    expect(h.every((x) => x.orte.includes("unterwegs") && x.umgebung.platz === "klein" && x.umgebung.leise && !x.umgebung.draussen)).toBe(true);
    const r = ersatzuebungen(katalog, equipment, "liegestuetz", { have: alles, hotel: true, n: 50 });
    expect(r.treffer.every((t) => hotelTauglich(katalog.find((x) => x.id === t.id)!))).toBe(true);
  });
});

describe("Abnahme WP6: Last einseitig, Fasten vollständig", () => {
  it("einseitig + pro-hand (zwei Hanteln) zählt doppelt, gesamt einfach", () => {
    expect(effektiveLast({ tracking: "gewicht_wdh", gewicht_eingabe: "pro-hand", unilateral: true }, { gewicht_kg: 20, wdh: 8 }).last_kg).toBe(40);
    expect(effektiveLast({ tracking: "gewicht_wdh", gewicht_eingabe: "gesamt", unilateral: true }, { gewicht_kg: 20, wdh: 8 }).last_kg).toBe(20);
  });
  const adf: FastenPlanEin = { typ: "adf", gate: GATE_OK, gueltig_ab: "2027-01-01", adf: { start_datum: "2027-01-04" } }; // Fasttage 04., 06., 08. …
  it("Ausnahme entfernen darf keine zwei Fasttage hintereinander erzeugen", () => {
    const aus = [{ datum: "2027-01-06", typ: "essen" as const }, { datum: "2027-01-08", typ: "essen" as const }];
    expect(pruefeAusnahme(adf, aus, { datum: "2027-01-07", typ: "fasten" }).ok).toBe(true);
    const beide = [...aus, { datum: "2027-01-07", typ: "fasten" as const }];
    const r = pruefeAusnahmeEntfernen(adf, beide, "2027-01-06");
    expect(r.ok).toBe(false);
    expect(r.konflikt_datum).toBe("2027-01-07");
    expect(pruefeAusnahmeEntfernen(adf, beide, "2027-01-07").ok).toBe(true);
    expect(tagestyp("2027-01-06", adf, beide)).toBe("esstag");
  });
  it("Planprüfung: 5:2 benachbart, Rhythmus, Konflikte mit Ausnahmen", () => {
    expect(pruefeFastenPlan({ typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [1, 2] } }, [], "2027-01-01").fehler).toContain("wochentage_benachbart");
    expect(pruefeFastenPlan({ typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [7, 1] } }, [], "2027-01-01").fehler).toContain("wochentage_benachbart");
    expect(pruefeFastenPlan({ typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [1, 4] } }, [], "2027-01-01").ok).toBe(true);
    expect(pruefeFastenPlan({ typ: "adf", gate: GATE_OK, adf: { start_datum: "2027-01-01", rhythmus: 1 } }, [], "2027-01-01").fehler).toContain("rhythmus_ungueltig");
    // bestehende fasten-Ausnahme am Dienstag + neuer 5:2-Plan Montag/Donnerstag → Konflikt
    const p: FastenPlanEin = { typ: "fiveTwo", gate: GATE_OK, fiveTwo: { wochentage: [1, 4] } };
    const r = pruefeFastenPlan(p, [{ datum: "2027-01-05", typ: "fasten" }], "2027-01-01");
    expect(r.ok).toBe(false);
    expect(r.konflikte).toEqual(fastenKonflikte(p, [{ datum: "2027-01-05", typ: "fasten" }], "2027-01-01", "2028-01-02"));
    expect(r.konflikte).toContain("2027-01-04");
  });
  it("Esstag-Regel B6: ADF halten Standard, bis +25 %, abnehmen höchstens −10 %", () => {
    expect(esstagZiel({ bedarf_kcal: 2000, modus: "halten", plan_typ: "adf" })).toEqual({ ok: true, kcal: 2000, prozent: 0, begrenzt: false });
    expect(esstagZiel({ bedarf_kcal: 2000, modus: "aufbauen", prozent: 40, plan_typ: "adf" })).toEqual({ ok: true, kcal: 2500, prozent: 25, begrenzt: true });
    expect(esstagZiel({ bedarf_kcal: 2000, modus: "abnehmen", prozent: -20, plan_typ: "adf" })).toEqual({ ok: true, kcal: 1800, prozent: -10, begrenzt: true });
    expect(esstagZiel({ bedarf_kcal: 2000, modus: "abnehmen", prozent: -20 }).kcal).toBe(1600);
    expect(esstagZiel({ bedarf_kcal: 2000, modus: "abnehmen", abnehmen_gesperrt: true }).fehler).toBe("abnehmen_gesperrt");
  });
  it("Wochen-Ø unter Grundumsatz → Hinweis (Beispiel FACHGRUNDLAGEN: ADF 500/1962, GU 1402)", () => {
    const h = wochenHinweise({ typ: "adf", gate: GATE_OK, adf: { start_datum: "2027-01-01" } }, 1962, 500, 1402, "w");
    expect(h.durchschnitt_kcal).toBe(1231);
    expect(h.unter_grundumsatz).toBe(true);
    expect(h.esstag_unter_schwelle).toBe(false);
    expect(wochenHinweise({ typ: "adf", gate: GATE_OK, adf: { start_datum: "2027-01-01" } }, 1350, 500, 1402, "w").esstag_unter_schwelle).toBe(true);
  });
});
