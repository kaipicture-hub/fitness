/**
 * Sync erst später eingerichtet: Der Oplog wird ohne Sync nur je Zeile verdichtet, nie verworfen (sync.md §2: Einträge entfallen erst
 * nach Serverbestätigung). Der erste Abgleich nach Verdichten und Neustart muss deshalb den ganzen Bestand übertragen.
 */
import { describe, expect, it } from "./harness.ts";
import { Store } from "../src/store/store.ts";
import type { CommitBatch, OplogEintrag, PersistenceAdapter } from "../src/adapter/persistence.ts";
import type { Row } from "../src/store/merge.ts";
import { canonical } from "../src/util/json.ts";
import { ADMIN_HEADER, neuesReplikat, starteServer } from "./sync-hilfen.ts";

function speicher(): PersistenceAdapter {
  const rows = new Map<string, Row>();
  const oplog = new Map<number, OplogEintrag>();
  let kv: Record<string, string> = {};
  return {
    ueberlappend: true,
    laden: () => Promise.resolve(structuredClone({ rows: [...rows.values()], oplog: [...oplog.values()].sort((a, b) => a.seq - b.seq), inbox: [], kv })),
    commit: (b: CommitBatch) => {
      for (const r of b.rows) rows.set(`${r.tbl}/${r.id}`, structuredClone(r));
      for (const e of b.oplogNeu) oplog.set(e.seq, structuredClone(e));
      if (b.oplogBis !== undefined) for (const s of [...oplog.keys()]) if (s <= b.oplogBis) oplog.delete(s);
      kv = { ...kv, ...b.kv };
      return Promise.resolve();
    },
    cacheLesen: () => Promise.resolve(undefined),
    cacheSchreiben: () => Promise.resolve(),
    cacheLeeren: () => Promise.resolve(),
  };
}

describe("Erst-Sync nach späterer Einrichtung", () => {
  it("überträgt nach Verdichten und Neustart alle Daten", async () => {
    const srv = await starteServer();
    try {
      const adapter = speicher();
      const s = await Store.oeffne({ geraetId: "spaet", adapter });
      const ids: string[] = [];
      for (let i = 0; i < 700; i++) ids.push(s.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" }));
      for (const id of ids) s.aendere("koerperwerte", id, { gewicht_kg: 81 });
      s.loesche("koerperwerte", ids[0]!);
      expect(s.verdichteOplog()).toBeGreaterThan(0);
      expect(s.oplogLaenge).toBe(700);
      await s.flush();

      const neu = await Store.oeffne({ geraetId: "spaet", adapter });
      const r = neuesReplikat(srv, "spaet", { store: neu, seitenGroesse: 200 });
      expect((await r.client.sync()).ok).toBeTruthy();
      expect(neu.oplogLaenge).toBe(0);
      const antwort = await fetch(srv.basis + "/api/v1/export", { headers: ADMIN_HEADER });
      const server = ((await antwort.json()) as { rows: Row[] }).rows.filter((z) => z.tbl === "koerperwerte");
      const stand = (l: { id: string; data: unknown }[]) => canonical(l.map((z) => [z.id, z.data]).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)) as never);
      expect(server).toHaveLength(700);
      expect(stand(server)).toBe(stand(neu.snapshot().filter((z) => z.tbl === "koerperwerte")));
    } finally {
      await srv.stoppe();
    }
  });
});
