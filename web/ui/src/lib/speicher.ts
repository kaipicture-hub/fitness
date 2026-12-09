// Dauerhafter Speicher des Stores im Browser/Add-on: ein JSON-Dokument in localStorage (synchron geschrieben, damit ein
// Prozess-Kill nach „Satz fertig“ nichts verliert). Gedacht für die Web-/Add-on-Variante und die Entwicklung; die
// Android-Hülle bringt SQLite über denselben `PersistenceAdapter` (WP11, Core-Port) und ersetzt diese Datei dort.
import type { CommitBatch, GespeicherterZustand, PersistenceAdapter, Row } from "@fitness/core";

const SCHLUESSEL = "fit.store.v1";
const CACHE_PRAEFIX = "fit.cache.v1.";

const leer = (): GespeicherterZustand => ({ rows: [], oplog: [], inbox: [], kv: {} });

function lies(): GespeicherterZustand {
  try {
    const roh = localStorage.getItem(SCHLUESSEL);
    if (!roh) return leer();
    const z = JSON.parse(roh) as Partial<GespeicherterZustand>;
    return { rows: z.rows ?? [], oplog: z.oplog ?? [], inbox: z.inbox ?? [], kv: z.kv ?? {} };
  } catch {
    return leer(); // beschädigt oder gesperrt: leer starten statt abstürzen
  }
}

export function createWebSpeicher(): PersistenceAdapter {
  const zeilen = new Map<string, Row>();
  let zustand = lies();
  for (const r of zustand.rows) zeilen.set(`${r.tbl}\u0000${r.id}`, r);

  const schreibe = (): void => {
    zustand.rows = [...zeilen.values()];
    localStorage.setItem(SCHLUESSEL, JSON.stringify(zustand));
  };

  return {
    laden: () => Promise.resolve(structuredClone(zustand)),
    commit: (b: CommitBatch) => {
      try {
        for (const r of b.rows) zeilen.set(`${r.tbl}\u0000${r.id}`, r);
        zustand.oplog.push(...b.oplogNeu);
        if (b.oplogBis !== undefined) zustand.oplog = zustand.oplog.filter((e) => e.seq > b.oplogBis!);
        if (b.inboxBis !== undefined) zustand.inbox = zustand.inbox.filter((e) => e.seq > b.inboxBis!);
        Object.assign(zustand.kv, b.kv ?? {});
        schreibe();
        return Promise.resolve();
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new Error(String(e)));
      }
    },
    cacheLesen: (k) => {
      try {
        const roh = localStorage.getItem(CACHE_PRAEFIX + k);
        return Promise.resolve(roh ? (JSON.parse(roh) as { wert: string; quelleHash: string | null }) : undefined);
      } catch {
        return Promise.resolve(undefined);
      }
    },
    cacheSchreiben: (k, wert, quelleHash) => {
      try {
        localStorage.setItem(CACHE_PRAEFIX + k, JSON.stringify({ wert, quelleHash }));
      } catch {
        /* Cache ist jederzeit neu berechenbar */
      }
      return Promise.resolve();
    },
    cacheLeeren: (praefix = "") => {
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE_PRAEFIX + praefix)) localStorage.removeItem(k);
      } catch {
        /* egal */
      }
      return Promise.resolve();
    },
  };
}
