// UX-Fix: Nebenindex `alleMit`, Oplog-Verdichtung und Import mit Oplog.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "../src/index.ts";
import type { Row } from "../src/index.ts";

const neu = (): Store => Store.erzeuge({ geraetId: "t1" });

test("alleMit: Index liefert dieselben Zeilen wie der Vollscan und folgt Änderungen/Löschen", () => {
  const s = neu();
  const w = s.einfuegen("workouts", { gestartet_am: 1, datum: "2026-01-01", zeitzone: "Europe/Berlin", status: "aktiv" } as never);
  const w2 = s.einfuegen("workouts", { gestartet_am: 2, datum: "2026-01-02", zeitzone: "Europe/Berlin", status: "aktiv" } as never);
  const a = s.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "x", position: "a0" } as never);
  s.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "y", position: "a1" } as never);
  s.einfuegen("workout_uebungen", { workout_id: w2, uebung_id: "z", position: "a0" } as never);
  const ids = (l: { id: string }[]): string[] => l.map((z) => z.id);
  assert.deepEqual(ids(s.nachPositionMit("workout_uebungen", "workout_id", w)), ids(s.nachPosition("workout_uebungen", (z) => (z as never as Record<string, unknown>)["workout_id"] === w)));
  assert.equal(s.alleMit("workout_uebungen", "workout_id", w).length, 2);
  s.aendere("workout_uebungen", a, { workout_id: w2 } as never); // Umhängen: Index folgt
  assert.equal(s.alleMit("workout_uebungen", "workout_id", w).length, 1);
  assert.equal(s.alleMit("workout_uebungen", "workout_id", w2).length, 2);
  s.loesche("workout_uebungen", a);
  assert.equal(s.alleMit("workout_uebungen", "workout_id", w2).length, 1);
  assert.equal(s.alleMit("workout_uebungen", "workout_id", "gibt-es-nicht").length, 0);
  assert.equal(s.positionAmEndeMit("workout_uebungen", "workout_id", w) > "a1", true);
});

test("verdichteOplog: höchstens ein Eintrag je Zeile, gleicher gesendeter Stand, Wachstum begrenzt", () => {
  const s = neu();
  const id = s.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" } as never);
  for (let i = 0; i < 50; i++) s.aendere("koerperwerte", id, { gewicht_kg: 80 + i / 10 } as never);
  assert.ok(s.oplogLaenge >= 49);
  const vorher = JSON.stringify(s.ausstehendeAenderungen().changes);
  const gespart = s.verdichteOplog();
  assert.ok(gespart >= 49);
  assert.equal(s.oplogLaenge, 1);
  assert.equal(JSON.stringify(s.ausstehendeAenderungen().changes), vorher);
  // nach Verdichten weiter normal bestätigen
  const { bisSeq } = s.ausstehendeAenderungen();
  s.bestaetigeOplog(bisSeq);
  assert.equal(s.oplogLaenge, 0);
});

test("verdichteOplog wird persistiert (Adapter bekommt Ersetzung) und übersteht Neuöffnen", async () => {
  const zeilen = new Map<string, Row>();
  let oplog: { seq: number; change: unknown; erstellt: number }[] = [];
  const adapter = {
    laden: () => Promise.resolve({ rows: [...zeilen.values()], oplog: structuredClone(oplog), inbox: [], kv: {} }),
    commit: (b: { rows: Row[]; oplogNeu: typeof oplog; oplogBis?: number }) => {
      for (const r of b.rows) zeilen.set(`${r.tbl}/${r.id}`, r);
      oplog.push(...b.oplogNeu);
      if (b.oplogBis !== undefined) oplog = oplog.filter((e) => e.seq > b.oplogBis!);
      return Promise.resolve();
    },
    cacheLesen: () => Promise.resolve(undefined), cacheSchreiben: () => Promise.resolve(), cacheLeeren: () => Promise.resolve(),
  };
  const s = await Store.oeffne({ geraetId: "t1", adapter: adapter as never });
  const id = s.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" } as never);
  for (let i = 0; i < 20; i++) s.aendere("koerperwerte", id, { gewicht_kg: 81 + i } as never);
  s.verdichteOplog();
  await s.flush();
  assert.equal(oplog.length, 1);
  const s2 = await Store.oeffne({ geraetId: "t1", adapter: adapter as never });
  assert.equal(s2.oplogLaenge, 1);
  assert.equal((s2.hole("koerperwerte", id) as { gewicht_kg: number }).gewicht_kg, 100);
});

test("importiere schreibt geänderte Felder in den Oplog (erreicht den Server), unveränderte nicht", () => {
  const a = neu();
  const id = a.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" } as never);
  const rows = a.exportiere();
  const b = Store.erzeuge({ geraetId: "t2" });
  assert.equal(b.oplogLaenge, 0);
  const r = b.importiere(rows);
  assert.equal(r.angewendet, 1);
  assert.equal(b.oplogLaenge, 1);
  const ch = b.ausstehendeAenderungen().changes;
  assert.equal(ch[0]!.id, id);
  assert.ok(Object.keys(ch[0]!.f).includes("gewicht_kg"));
  const r2 = b.importiere(rows); // erneut: nichts Neues → kein weiterer Oplog
  assert.equal(r2.angewendet, 0);
  assert.equal(b.oplogLaenge, 1);
  // Gegenseite übernimmt den Import aus dem Oplog (Konvergenz)
  const c = Store.erzeuge({ geraetId: "t3" });
  c.wendeRemoteAn(ch);
  assert.deepEqual(c.snapshot(), a.snapshot());
});
