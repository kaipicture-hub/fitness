import { describe, expect, it } from "./harness.ts";
import { idUmleitungsMigration, migriereStore, pruefeMigrationen } from "../src/migrations/index.ts";
import type { Migration } from "../src/migrations/index.ts";
import { Store } from "../src/store/store.ts";
import { formatHlc, geraeteHash } from "../src/hlc.ts";
import { U2 } from "./beispiele.ts";

const h = formatHlc(Date.now() - 60_000, 0, geraeteHash("alt"));
const ALT = (id: string, extra: Record<string, unknown> = {}) => ({
  tbl: "workout_uebungen", id, v: 1,
  f: { workout_id: [U2, h], uebung_id: ["alte-id", h], position: ["a0", h], ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, [v, h]])) },
});

describe("Migrationsgerüst", () => {
  it("Migrationen müssen lückenlos ab 2 nummeriert sein", () => {
    const m = (nach: number): Migration => ({ nach, name: `m${nach}`, migriereZeile: () => undefined });
    expect(() => pruefeMigrationen([m(2), m(3)])).not.toThrow();
    expect(() => pruefeMigrationen([m(3)])).toThrow();
    expect(() => pruefeMigrationen([m(2), m(4)])).toThrow();
  });
  it("user_schema 1 ohne Migrationen: nichts zu tun", () => {
    const s = Store.erzeuge({ geraetId: "a" });
    expect(migriereStore(s, [])).toEqual({ geprueft: 0, geschrieben: 0 });
  });
  it("fehlende Migrationen bis zum Ziel werden erkannt", () => {
    const s = Store.erzeuge({ geraetId: "a", userSchema: 2 });
    expect(() => migriereStore(s, [])).toThrow();
  });
  it("Umbenennung 1 → 2: Zeilen mit v < 2 werden migriert, als normale Änderung (Oplog, neue HLC) geschrieben, idempotent", () => {
    const s = Store.erzeuge({ geraetId: "a", userSchema: 2 });
    s.wendeRemoteAn([ALT("w1", { notiz: "bleibt" }), ALT("w2"), { ...ALT("w3"), v: 2 }]);
    const umbenennen: Migration = {
      nach: 2,
      name: "002_pause_umbenennen",
      migriereZeile: (z) => (z.data["notiz"] !== undefined ? { notiz_neu: z.data["notiz"] as string, notiz: null } : undefined),
    };
    const b = migriereStore(s, [umbenennen]);
    expect(b).toEqual({ geprueft: 2, geschrieben: 1 }); // w2 ohne Feldänderung: nur v angehoben
    const w1 = s.exportiere().find((r) => r.id === "w1")!;
    expect(w1.data["notiz_neu"]).toBe("bleibt");
    expect(w1.data["notiz"]).toBeNull();
    expect(w1.v).toBe(2);
    expect(w1.hlc["notiz_neu"]! > h).toBe(true);
    expect(s.oplogLaenge).toBe(1);
    expect(s.ausstehendeAenderungen().changes[0]!.v).toBe(2);
    expect(s.exportiere().every((r) => r.v === 2)).toBe(true);
    expect(migriereStore(s, [umbenennen])).toEqual({ geprueft: 0, geschrieben: 0 });
  });
  it("zwei Geräte migrieren unabhängig und konvergieren", () => {
    const a = Store.erzeuge({ geraetId: "a", userSchema: 2 });
    const b = Store.erzeuge({ geraetId: "b", userSchema: 2 });
    for (const s of [a, b]) s.wendeRemoteAn([ALT("w1", { notiz: "x" })]);
    const m: Migration = { nach: 2, name: "m", migriereZeile: (z) => ({ notiz_neu: z.data["notiz"] as string }) };
    migriereStore(a, [m]);
    migriereStore(b, [m]);
    a.wendeRemoteAn(b.ausstehendeAenderungen().changes);
    b.wendeRemoteAn(a.ausstehendeAenderungen().changes);
    expect(a.snapshot()).toEqual(b.snapshot());
  });
  it("Zeilen neuerer Clients (v > Ziel) bleiben unangetastet", () => {
    const s = Store.erzeuge({ geraetId: "a", userSchema: 2 });
    s.wendeRemoteAn([{ ...ALT("w9"), v: 5 }]);
    expect(migriereStore(s, [{ nach: 2, name: "m", migriereZeile: () => ({ x: 1 }) }])).toEqual({ geprueft: 0, geschrieben: 0 });
    expect(s.exportiere()[0]!.v).toBe(5);
  });
  it("ID-Umleitung aus id_umleitungen.json", () => {
    const s = Store.erzeuge({ geraetId: "a", userSchema: 2 });
    s.wendeRemoteAn([ALT("w1"), ALT("w2", { uebung_id: "bleibt" })]);
    migriereStore(s, [idUmleitungsMigration(2, { "alte-id": "neue-id" })]);
    expect(s.hole("workout_uebungen", "w1")?.uebung_id).toBe("neue-id");
  });
});
