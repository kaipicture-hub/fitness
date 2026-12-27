/**
 * Vertragstests WP7: dieselben JSON-Fixtures (schema/vertrag/) wie addon/tests/test_sync_vertrag.py.
 * Der Client wird gegen skriptierte Serverantworten geprüft, die der Python-Server für genau diese Anfragen erzeugt hat.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "./harness.ts";
import { pruefeZeile } from "../src/model/tables.ts";
import { mergeChange, neueZeile } from "../src/store/merge.ts";
import type { Change, Row } from "../src/store/merge.ts";
import { Store } from "../src/store/store.ts";
import { SyncClient } from "../src/sync/client.ts";
import { kvImSpeicher } from "../src/sync/zustand.ts";
import { canonical } from "../src/util/json.ts";
import type { Json } from "../src/util/json.ts";
import { SkriptTransport, VERTRAG, zeilenOhneGeraete } from "./sync-hilfen.ts";
import type { Skript } from "./sync-hilfen.ts";

const lade = <T>(n: string): T => JSON.parse(readFileSync(join(VERTRAG, n), "utf-8")) as T;
const EPOCH = "0123456789abcdef";
const ersetzeEpoch = <T>(x: T): T => JSON.parse(JSON.stringify(x).replaceAll("<epoch>", EPOCH)) as T;

describe("Vertrag: kanonisches JSON", () => {
  it("entspricht dem Python-Server", () => {
    const f = lade<{ faelle: { wert: unknown; erwartet: string }[] }>("canonical.json").faelle;
    expect(f.length).toBeGreaterThan(10);
    for (const c of f) expect(canonical(c.wert)).toBe(c.erwartet);
  });
});

describe("Vertrag: Feld-LWW", () => {
  it("alle Fälle aus merge.json", () => {
    const faelle = lade<{ faelle: {
      name: string;
      start: { data: Record<string, Json>; hlc: Record<string, string>; v: number } | null;
      change: { f: Record<string, [Json, string]>; v?: number };
      erwartet: { data: Record<string, Json>; hlc: Record<string, string>; v: number };
      geaendert: number;
    }[] }>("merge.json").faelle;
    for (const c of faelle) {
      const row: Row = c.start ? { tbl: "t", id: "i", data: structuredClone(c.start.data), hlc: { ...c.start.hlc }, v: c.start.v, seq: 0 } : neueZeile("t", "i", c.change.v ?? 1);
      const ch: Change = { tbl: "t", id: "i", f: c.change.f, ...(c.change.v !== undefined ? { v: c.change.v } : {}) };
      const n = mergeChange(row, ch);
      expect({ n, data: row.data, hlc: row.hlc, v: row.v }).toEqual({ n: c.geaendert, data: c.erwartet.data, hlc: c.erwartet.hlc, v: c.erwartet.v });
      expect(mergeChange(row, ch)).toBe(0);
    }
  });
});

describe("Vertrag: Feldprüfung (Server-Schema ↔ lokale Validierung)", () => {
  it("alle Fälle aus validierung.json", () => {
    const faelle = lade<{ faelle: { name: string; tbl: string; id: string; felder: Record<string, Json>; ok: boolean }[] }>("validierung.json").faelle;
    expect(faelle.length).toBeGreaterThan(20);
    for (const c of faelle) {
      const fehler = pruefeZeile(c.tbl, c.id, c.felder, { streng: true, pflicht: false });
      expect({ name: c.name, ok: fehler.length === 0 }).toEqual({ name: c.name, ok: c.ok });
    }
  });
});

interface Szenario {
  name: string;
  geraet: { id: string; name: string; plattform: "android" | "web"; app_version: string };
  client_jetzt_ms: number;
  client_optionen: { seitenGroesse?: number };
  /** Anfangszustand des Client-kv (z. B. alte Epoche + Cursor beim Rücksprung). */
  client_start_kv?: Record<string, string>;
  ops: ({ setze: [string, string, Record<string, Json>] } | { roh: [string, string, Record<string, Json>] })[];
  schritte: { pfad: string; request: unknown; status: number; antwort: unknown }[];
  erwartet_client: {
    oplog: number;
    cursor: number;
    abgelehnt: { tbl: string; id: string; feld: string | null; code: string }[];
    fehler: { art: string; status?: number; wiederholbar: boolean } | null;
    offset_ms?: number;
    zeilen: { tbl: string; id: string; data: Record<string, unknown>; hlc: Record<string, string> }[];
  };
}

describe("Vertrag: Sync-Szenarien (Client gegen aufgezeichnete Serverantworten)", () => {
  const doc = lade<{ szenarien: Szenario[] }>("sync_szenarien.json");
  expect(doc.szenarien.length).toBeGreaterThan(5);
  for (const s of doc.szenarien) {
    it(s.name, async () => {
      const jetzt = (): number => s.client_jetzt_ms;
      const store = Store.erzeuge({ geraetId: s.geraet.id, jetzt });
      for (const op of s.ops) {
        if ("setze" in op) store.setze(op.setze[0] as "settings", op.setze[1], op.setze[2] as never);
        else store.transaktion((tx) => tx.migriere(op.roh[0], op.roh[1], op.roh[2]));
      }
      const schritte: Skript[] = s.schritte.map((x) => ({ methode: "POST", pfad: x.pfad, request: ersetzeEpoch(x.request), status: x.status, antwort: ersetzeEpoch(x.antwort) }));
      const transport = new SkriptTransport(schritte, (erwartet, ist, nr) => {
        expect({ schritt: nr, body: canonical(ist) }).toEqual({ schritt: nr, body: canonical(erwartet) });
      });
      const kv = kvImSpeicher(s.client_start_kv ?? {});
      const client = new SyncClient({
        store, transport, kv, jetzt, geraet: { id: s.geraet.id, name: s.geraet.name, plattform: s.geraet.plattform, appVersion: s.geraet.app_version },
        ...(s.client_optionen.seitenGroesse ? { seitenGroesse: s.client_optionen.seitenGroesse } : {}),
        warte: () => Promise.resolve(),
      });
      const erg = await client.sync();
      const e = s.erwartet_client;
      expect(transport.verbraucht).toBe(true);
      expect(store.oplogLaenge).toBe(e.oplog);
      expect(kv.daten.get("sync_cursor") ?? "0").toBe(String(e.cursor));
      expect(canonical(zeilenOhneGeraete(store))).toBe(canonical(e.zeilen));
      const abg = (await client.abgelehnte()).map((a) => ({ tbl: a.tbl, id: a.id, feld: a.feld, code: a.code }));
      expect(abg).toEqual(e.abgelehnt);
      if (e.fehler === null) expect(erg.ok).toBe(true);
      else {
        expect(erg.ok).toBe(false);
        expect({ art: erg.fehler?.art, status: erg.fehler?.status, wiederholbar: erg.fehler?.wiederholbar }).toEqual(e.fehler);
      }
      if (e.offset_ms !== undefined) expect(store.uhr.offset).toBe(e.offset_ms);
    });
  }
});
