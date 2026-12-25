// Persistenz-Warteschlange mit überlappenden Commits (IndexedDB) und Erst-Sync nach späterer Einrichtung.
import { describe, expect, it } from "./harness.ts";
import { Store } from "../src/store/store.ts";
import type { CommitBatch, PersistenceAdapter } from "../src/adapter/persistence.ts";

function adapter(): PersistenceAdapter & { zeilen: Map<string, unknown>; aufrufe: number; offen: (() => void)[]; scheitere: boolean[] } {
  const a = {
    ueberlappend: true,
    zeilen: new Map<string, unknown>(),
    aufrufe: 0,
    offen: [] as (() => void)[],
    scheitere: [] as boolean[],
    laden: () => Promise.resolve({ rows: [], oplog: [], inbox: [], kv: {} }),
    commit: (b: CommitBatch) => {
      a.aufrufe++;
      const fehl = a.scheitere.shift() === true;
      return new Promise<void>((res, rej) => {
        a.offen.push(() => {
          if (fehl) return rej(new Error("voll"));
          for (const r of b.rows) a.zeilen.set(r.id, r.data["gewicht_kg"]);
          res();
        });
      });
    },
    cacheLesen: () => Promise.resolve(undefined),
    cacheSchreiben: () => Promise.resolve(),
    cacheLeeren: () => Promise.resolve(),
  };
  return a;
}
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const abarbeiten = async (a: ReturnType<typeof adapter>) => {
  while (a.offen.length) {
    a.offen.shift()!();
    await tick();
  }
};

describe("Store: überlappende Commits", () => {
  it("gibt jede Änderung sofort ab und wiederholt nach einem Fehler in Reihenfolge", async () => {
    const a = adapter();
    const s = await Store.oeffne({ geraetId: "t", adapter: a });
    a.scheitere = [false, true, false];
    const id = s.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" });
    s.aendere("koerperwerte", id, { gewicht_kg: 81 });
    s.aendere("koerperwerte", id, { gewicht_kg: 82 });
    expect(a.aufrufe).toBe(3);
    await abarbeiten(a); // die von den weiteren Änderungen schon angestoßenen Wiederholungen laufen mit
    await s.flush();
    expect(s.ausstehendeCommits).toBe(0);
    expect(a.aufrufe).toBe(5); // 3 + Wiederholung des gescheiterten und des nachfolgenden Commits
    expect(a.zeilen.get(id)).toBe(82);
  });
});
