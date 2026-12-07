import { describe, expect, it } from "./harness.ts";
import { U2, U3 } from "./beispiele.ts";
import { createFakePersistence } from "../src/adapter/fake.ts";
import { createFakePlattform } from "../src/adapter/ports.ts";
import { formatHlc, geraeteHash } from "../src/hlc.ts";
import { positionFuerIndex } from "../src/fractional-index.ts";
import { Store, ValidierungsFehler } from "../src/store/store.ts";
import type { Change } from "../src/store/merge.ts";

function neu(geraet = "a", t = { ms: 1_800_000_000_000 }): Store {
  return Store.erzeuge({ geraetId: geraet, jetzt: () => t.ms });
}
const workout = { gestartet_am: 1_800_000_000_000, datum: "2027-01-15", zeitzone: "Europe/Berlin", status: "aktiv" } as const;

describe("Store: lokale Schreibzugriffe", () => {
  it("einfuegen erzeugt UUIDv7, Zeile, Oplog; hole liefert Ansicht mit id", () => {
    const s = neu();
    const id = s.einfuegen("workouts", workout);
    expect(s.hole("workouts", id)).toEqual({ ...workout, id });
    expect(s.oplogLaenge).toBe(1);
    const { changes } = s.ausstehendeAenderungen();
    expect(changes).toHaveLength(1);
    expect(Object.keys(changes[0]!.f).sort()).toEqual(["datum", "gestartet_am", "status", "zeitzone"]);
    expect(changes[0]!.v).toBe(1);
  });
  it("nur geänderte Felder erzeugen Oplog; gleicher Wert = keine Änderung", () => {
    const s = neu();
    const id = s.einfuegen("workouts", workout);
    s.aendere("workouts", id, { status: "aktiv" });
    expect(s.oplogLaenge).toBe(1);
    s.aendere("workouts", id, { status: "beendet", beendet_am: 1_800_000_100_000 });
    expect(s.oplogLaenge).toBe(2);
    const ch = s.ausstehendeAenderungen().changes;
    expect(ch).toHaveLength(1); // zusammengefasst je Zeile
    expect(ch[0]!.f["status"]![0]).toBe("beendet");
  });
  it("Transaktion ist atomar: Fehler → nichts übernommen", () => {
    const s = neu();
    const id = s.einfuegen("workouts", workout);
    const vorher = JSON.stringify(s.exportiere());
    expect(() =>
      s.transaktion((tx) => {
        tx.aendere("workouts", id, { notiz: "x" });
        tx.einfuegen("orte", { name: "", art: "gym", equipment: [] }); // ungültig (name leer)
      }),
    ).toThrow();
    expect(() =>
      s.transaktion((tx) => {
        tx.aendere("workouts", id, { notiz: "y" });
        throw new Error("Abbruch");
      }),
    ).toThrow("Abbruch");
    expect(JSON.stringify(s.exportiere())).toBe(vorher);
    expect(s.oplogLaenge).toBe(1);
  });
  it("Transaktion mit mehreren Zeilen: Lesen innerhalb sieht eigene Änderungen, ein Ereignis", () => {
    const s = neu();
    const ereignisse: number[] = [];
    s.abonniere((e) => ereignisse.push(e.geaendert.length));
    s.transaktion((tx) => {
      const w = tx.einfuegen("workouts", workout);
      expect(tx.hole("workouts", w)?.status).toBe("aktiv");
      tx.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "kniebeuge", position: "a0" });
    });
    expect(ereignisse).toEqual([2]);
    expect(s.oplogLaenge).toBe(2);
  });
  it("Validierung: unbekannte Tabelle/Feld, Pflichtfeld, ID-Regel, Server-Tabelle", () => {
    const s = neu();
    expect(() => s.einfuegen("workouts", { ...workout, gibts_nicht: 1 } as never)).toThrow(ValidierungsFehler);
    expect(() => s.einfuegen("workouts", { datum: "2027-01-15" } as never)).toThrow(ValidierungsFehler);
    expect(() => s.einfuegen("workouts", workout, "keine-uuid")).toThrow(ValidierungsFehler);
    expect(() => s.einfuegen("geraete" as never, { name: "x", plattform: "web" } as never, "g1")).toThrow("Server");
    expect(() => s.einfuegen("nix" as never, {} as never)).toThrow("Unbekannte Tabelle");
    expect(() => s.einfuegen("fasten_tage", { datum: "2027-01-02" })).toThrow("ID muss angegeben");
    expect(() => s.einfuegen("workouts", {})).toThrow(ValidierungsFehler);
    expect(s.oplogLaenge).toBe(0);
  });
  it("Einstellungen: deterministische ID, Wertprüfung", () => {
    const s = neu();
    s.setze("settings", "einheit", { wert: "lb" });
    expect(() => s.setze("settings", "einheit", { wert: "stone" })).toThrow(ValidierungsFehler);
    expect(() => s.setze("settings", "unbekannt", { wert: 1 })).toThrow(ValidierungsFehler);
    expect(s.hole("settings", "einheit")?.wert).toBe("lb");
  });
  it("Satz: erledigt nur mit Pflichtwerten des Tracking-Typs", () => {
    const s = neu();
    const basis = { workout_uebung_id: U2, workout_id: U3, position: "a0", satz_typ: "arbeit", tracking: "gewicht_wdh" } as const;
    const id = s.einfuegen("saetze", basis);
    expect(() => s.aendere("saetze", id, { erledigt: true })).toThrow(ValidierungsFehler);
    s.aendere("saetze", id, { gewicht_kg: 60, wdh: 8, erledigt: true });
    expect(s.hole("saetze", id)?.erledigt).toBe(true);
  });
  it("Weiches Löschen: Tombstone, Wiederherstellen, Kinder ausgeblendet ohne Kaskade", () => {
    const s = neu();
    const w = s.einfuegen("workouts", workout);
    const wu = s.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "kniebeuge", position: "a0" });
    const sa = s.einfuegen("saetze", { workout_uebung_id: wu, workout_id: w, position: "a0", satz_typ: "arbeit", tracking: "zeit" });
    s.loesche("workouts", w);
    expect(s.hole("workouts", w)).toBeUndefined();
    expect(s.hole("workouts", w, { mitGeloeschten: true })?.geloescht).toBe(true);
    expect(s.alle("saetze")).toHaveLength(1); // Kind selbst nicht gelöscht
    expect(s.alle("saetze", { sichtbar: true })).toHaveLength(0);
    expect(s.hole("saetze", sa, { sichtbar: true })).toBeUndefined();
    s.stelleWiederHer("workouts", w);
    expect(s.alle("saetze", { sichtbar: true })).toHaveLength(1);
  });
  it("Position: Umordnen nur über Fractional-Index, Liste nach Position sortiert", () => {
    const s = neu();
    const p = s.einfuegen("plaene", { name: "P" });
    const ids = [0, 1, 2].map((i) => s.einfuegen("plan_einheiten", { plan_id: p, name: `E${i}`, position: s.positionAmEnde("plan_einheiten", (z) => z.plan_id === p) }));
    expect(s.nachPosition("plan_einheiten").map((z) => z.name)).toEqual(["E0", "E1", "E2"]);
    const rest = s.nachPosition("plan_einheiten").filter((z) => z.id !== ids[2]);
    s.aendere("plan_einheiten", ids[2]!, { position: positionFuerIndex(rest, 0) });
    expect(s.nachPosition("plan_einheiten").map((z) => z.name)).toEqual(["E2", "E0", "E1"]);
    expect(s.oplogLaenge).toBe(4 + 1); // 1 Plan + 3 Einheiten + 1 Umordnung (nur position-Feld)
  });
  it("Zeilenversion v wird mit user_schema geführt", () => {
    const s = Store.erzeuge({ geraetId: "a", userSchema: 3 });
    const id = s.einfuegen("workouts", workout);
    expect(s.exportiere()[0]!.v).toBe(3);
    expect(s.ausstehendeAenderungen().changes[0]!.v).toBe(3);
    expect(id).toBeTruthy();
  });
});

describe("Store: Remote-Änderungen (Feld-LWW)", () => {
  it("verschiedene Felder bleiben beide, gleiches Feld: spätere HLC gewinnt", () => {
    const t = { ms: 1_800_000_000_000 };
    const a = neu("a", t);
    const b = neu("b", { ms: t.ms + 5 });
    const id = a.einfuegen("workouts", workout);
    b.wendeRemoteAn(a.ausstehendeAenderungen().changes);
    a.aendere("workouts", id, { notiz: "von a", gefuehl: 3 });
    b.aendere("workouts", id, { notiz: "von b", name: "Beine" });
    a.wendeRemoteAn(b.ausstehendeAenderungen().changes);
    b.wendeRemoteAn(a.ausstehendeAenderungen().changes);
    expect(a.snapshot()).toEqual(b.snapshot());
    const z = a.hole("workouts", id)!;
    expect(z.notiz).toBe("von b"); // b hat die spätere HLC (Uhr +5 ms)
    expect(z.gefuehl).toBe(3);
    expect(z.name).toBe("Beine");
  });
  it("idempotent: zweites Anwenden ändert nichts und erzeugt kein Ereignis", () => {
    const a = neu("a");
    const b = neu("b");
    a.einfuegen("workouts", workout);
    const ch = a.ausstehendeAenderungen().changes;
    expect(b.wendeRemoteAn(ch).angewendet).toBe(1);
    let n = 0;
    b.abonniere(() => n++);
    const r = b.wendeRemoteAn(ch);
    expect(r).toEqual({ angewendet: 0, unveraendert: 1, abgelehnt: [], maxSeq: null });
    expect(n).toBe(0);
    expect(b.oplogLaenge).toBe(0); // Remote erzeugt keinen Oplog
  });
  it("lokale HLC läuft nach Empfang über die fremde (kausale Ordnung)", () => {
    const a = neu("a", { ms: 1_800_000_000_000 + 2 * 3600_000 });
    const b = neu("b", { ms: 1_800_000_000_000 }); // Uhr von b geht 2 h nach
    const id = a.einfuegen("workouts", workout);
    b.wendeRemoteAn(a.ausstehendeAenderungen().changes);
    b.aendere("workouts", id, { notiz: "danach" });
    a.wendeRemoteAn(b.ausstehendeAenderungen().changes);
    expect(a.hole("workouts", id)?.notiz).toBe("danach");
  });
  it("Unbekannte Felder und Tabellen bleiben erhalten und werden weitergegeben", () => {
    const a = neu("a");
    const hlc = formatHlc(1_800_000_000_000, 0, geraeteHash("neu"));
    a.wendeRemoteAn([
      { tbl: "workouts", id: U2, f: { zukunftsfeld: [{ x: [1, 2] }, hlc], status: ["beendet", hlc] }, v: 2 },
      { tbl: "neue_tabelle", id: "x", f: { a: [1, hlc] } },
    ]);
    const row = a.exportiere().find((r) => r.id === U2)!;
    expect(row.data["zukunftsfeld"]).toEqual({ x: [1, 2] });
    expect(row.v).toBe(2);
    expect(a.hole("neue_tabelle", "x")).toEqual({ a: 1, id: "x" });
    // Lokale Änderung an bekanntem Feld darf unbekanntes nicht verwerfen
    a.aendere("workouts", U2, { notiz: "hi" });
    expect(a.exportiere().find((r) => r.id === U2)!.data["zukunftsfeld"]).toEqual({ x: [1, 2] });
  });
  it("lehnt Ungültiges ab: Form, HLC-Format, Zukunft > 24 h, gefährliche Feldnamen", () => {
    const t = { ms: 1_800_000_000_000 };
    const a = neu("a", t);
    const gut = formatHlc(t.ms, 0, "00000001");
    const zukunft = formatHlc(t.ms + 25 * 3600 * 1000, 0, "00000001");
    const r = a.wendeRemoteAn([
      { tbl: "workouts", id: "1", f: { notiz: ["ok", gut] } },
      { tbl: "workouts", id: "2", f: { notiz: ["spät", zukunft] } },
      { tbl: "workouts", id: "3", f: { notiz: ["x", "kaputt"] } },
      { tbl: "workouts", id: "4", f: { __proto__x: ["x", gut] } },
      JSON.parse('{"tbl":"workouts","id":"5","f":{"__proto__":["x","' + gut + '"]}}') as Change,
      { tbl: "Workouts!", id: "6", f: {} },
      null,
    ]);
    expect(r.angewendet).toBe(1);
    expect(r.abgelehnt.map((x) => x.i)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(a.zaehle("workouts")).toBe(1);
    expect(({} as Record<string, unknown>)["x"]).toBeUndefined(); // kein Prototype-Pollution
  });
  it("Gleiche HLC, verschiedener Wert (Hash-Kollision): deterministische Entscheidung", () => {
    const h = formatHlc(1_800_000_000_000, 0, "deadbeef");
    const x = neu("x");
    const y = neu("y");
    const c1: Change = { tbl: "workouts", id: U2, f: { notiz: ["eins", h] } };
    const c2: Change = { tbl: "workouts", id: U2, f: { notiz: ["zwei", h] } };
    x.wendeRemoteAn([c1, c2]);
    y.wendeRemoteAn([c2, c1]);
    expect(x.snapshot()).toEqual(y.snapshot());
  });
  it("Deterministische ID: zwei Geräte legen offline denselben Fastentag an → eine Zeile, Felder gemischt", () => {
    const a = neu("a", { ms: 1_800_000_000_000 });
    const b = neu("b", { ms: 1_800_000_000_100 });
    a.setze("fasten_tage", "ft-2027-01-02", { datum: "2027-01-02", geschafft: true });
    b.setze("fasten_tage", "ft-2027-01-02", { datum: "2027-01-02", kcal: 480 });
    a.wendeRemoteAn(b.ausstehendeAenderungen().changes);
    b.wendeRemoteAn(a.ausstehendeAenderungen().changes);
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.alle("fasten_tage")).toEqual([{ id: "ft-2027-01-02", datum: "2027-01-02", geschafft: true, kcal: 480 }]);
  });
  it("Löschen gegen paralleles Ändern: LWW je Feld; Wiederherstellen mit neuerer HLC gewinnt", () => {
    const t = { ms: 1_800_000_000_000 };
    const a = neu("a", t);
    const b = neu("b", t);
    const id = a.einfuegen("workouts", workout);
    b.wendeRemoteAn(a.ausstehendeAenderungen().changes);
    a.loesche("workouts", id);
    t.ms += 10;
    b.aendere("workouts", id, { notiz: "noch benutzt" });
    a.wendeRemoteAn(b.ausstehendeAenderungen().changes);
    b.wendeRemoteAn(a.ausstehendeAenderungen().changes);
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.hole("workouts", id)).toBeUndefined(); // gelöscht bleibt gelöscht, Notiz trotzdem erhalten
    expect(a.hole("workouts", id, { mitGeloeschten: true })?.notiz).toBe("noch benutzt");
    t.ms += 10;
    b.stelleWiederHer("workouts", id);
    a.wendeRemoteAn(b.ausstehendeAenderungen().changes);
    expect(a.hole("workouts", id)?.notiz).toBe("noch benutzt");
  });
  it("Export/Import = Merge", () => {
    const a = neu("a");
    const b = neu("b");
    a.einfuegen("workouts", workout);
    b.importiere(a.exportiere());
    expect(b.snapshot()).toEqual(a.snapshot());
    expect(b.importiere(a.exportiere()).angewendet).toBe(0);
  });
});

describe("Store: Persistenz über Adapter", () => {
  it("Neustart: Zeilen, Oplog, HLC-Zustand und Zähler bleiben", async () => {
    const p = createFakePersistence();
    const t = { ms: 1_800_000_000_000 };
    const s = await Store.oeffne({ geraetId: "a", adapter: p, jetzt: () => t.ms });
    const id = s.einfuegen("workouts", workout);
    s.aendere("workouts", id, { notiz: "n" });
    await s.flush();
    const z = p.zustand();
    expect(z.rows).toHaveLength(1);
    expect(z.oplog).toHaveLength(2);
    expect(z.kv["hlc"]).toMatch(/^[0-9a-f]{12}-/);
    // Neustart mit zurückgesetzter Uhr: neue HLCs dürfen nicht kleiner werden
    t.ms -= 3_600_000;
    const s2 = await Store.oeffne({ geraetId: "a", adapter: createFakePersistence(z), jetzt: () => t.ms });
    expect(s2.hole("workouts", id)?.notiz).toBe("n");
    expect(s2.oplogLaenge).toBe(2);
    const alt = s2.exportiere()[0]!.hlc["notiz"]!;
    s2.aendere("workouts", id, { notiz: "neu" });
    expect(s2.exportiere()[0]!.hlc["notiz"]! > alt).toBe(true);
  });
  it("Oplog-Bestätigung wird persistiert; Bestätigung nur bis seq", async () => {
    const p = createFakePersistence();
    const s = await Store.oeffne({ geraetId: "a", adapter: p });
    s.einfuegen("workouts", workout);
    const { bisSeq } = s.ausstehendeAenderungen();
    s.einfuegen("workouts", workout); // nach dem Senden entstanden
    s.bestaetigeOplog(bisSeq);
    await s.flush();
    expect(s.oplogLaenge).toBe(1);
    expect(p.zustand().oplog).toHaveLength(1);
  });
  it("Commit-Fehler: Daten bleiben im Speicher, Wiederholung per flush, Reihenfolge erhalten", async () => {
    const p = createFakePersistence();
    const fehler: string[] = [];
    const s = await Store.oeffne({ geraetId: "a", adapter: p, beiPersistenzFehler: (e) => fehler.push(e.message) });
    p.scheitereNaechste(2);
    const id = s.einfuegen("workouts", workout);
    s.aendere("workouts", id, { notiz: "zweite Änderung" });
    await new Promise((r) => setTimeout(r, 0));
    expect(fehler.length).toBeGreaterThan(0);
    expect(s.persistenzFehler).toBeTruthy();
    expect(s.hole("workouts", id)?.notiz).toBe("zweite Änderung");
    expect(p.zustand().rows).toHaveLength(0);
    p.scheitereNaechste(0);
    await s.flush();
    expect(s.ausstehendeCommits).toBe(0);
    expect(p.zustand().rows[0]!.data["notiz"]).toBe("zweite Änderung");
    expect(p.zustand().oplog).toHaveLength(2);
  });
  it("Inbox wird beim Öffnen gemischt und geleert", async () => {
    const quelle = Store.erzeuge({ geraetId: "server-seite" });
    const id = quelle.einfuegen("workouts", workout);
    const p = createFakePersistence();
    p.legeInboxAb(JSON.stringify({ changes: quelle.ausstehendeAenderungen().changes }));
    p.legeInboxAb("kein json");
    const s = await Store.oeffne({ geraetId: "a", adapter: p });
    expect(s.hole("workouts", id)?.status).toBe("aktiv");
    expect(s.oplogLaenge).toBe(0);
    await s.flush();
    expect(p.zustand().inbox).toHaveLength(0);
    expect(p.zustand().rows).toHaveLength(1);
  });
  it("Rows im Adapter sind Kopien: spätere Änderungen verändern den gespeicherten Stand nicht rückwirkend", async () => {
    const p = createFakePersistence();
    const s = await Store.oeffne({ geraetId: "a", adapter: p });
    const id = s.einfuegen("workouts", workout);
    await s.flush();
    const v1 = JSON.stringify(p.zustand().rows);
    s.aendere("workouts", id, { notiz: "x" });
    expect(JSON.stringify(p.zustand().rows)).toBe(v1);
    await s.flush();
    expect(JSON.stringify(p.zustand().rows)).not.toBe(v1);
  });
});

describe("Fake-Plattform", () => {
  it("zeichnet Aufrufe auf und liefert deterministische Zufallswerte", async () => {
    const pl = createFakePlattform();
    await pl.timer.starte("pause", 90_000, "Pause");
    pl.feedback.vibriere([0, 50]);
    pl.netzAntworten.set("GET /api/v1/info", { status: 200, json: { api: 1 } });
    expect((await pl.netz.anfrage("GET", "/api/v1/info")).status).toBe(200);
    expect(await pl.netz.anfrage("GET", "/x").then(() => "ok", () => "fehler")).toBe("fehler");
    expect(pl.aufrufe).toEqual(["timer.starte pause 90000", "vibriere 0,50", "netz GET /api/v1/info", "netz GET /x"]);
    expect(createFakePlattform(0, 5).zufallsBytes(4)).toEqual(createFakePlattform(0, 5).zufallsBytes(4));
  });
});
