import type { CommitBatch, GespeicherterZustand, InboxEintrag, NetzAnschluss, OplogEintrag, PersistenceAdapter, Row } from "@fitness/core";
import { sync } from "@fitness/core";
import type { Aufruf } from "./android.ts";
import type { Seite, SeitenArt } from "./bruecke-typen.ts";

/** Seitengröße beim Laden: ~1 MB je Seite, damit 10 Jahre Daten nicht als eine Riesen-Nachricht über die Brücke gehen. */
const SEITE = 2000;

/**
 * Core-Port `PersistenceAdapter` auf SQLite in der Hülle (`rows`, `oplog`, `inbox`, `kv`, `cache`). Jeder `commit` ist dort genau
 * eine Transaktion. Der Hintergrund-Worker (Kotlin) schreibt `inbox`/`kv` parallel; der Store mischt die Inbox beim Start.
 */
export function createAndroidPersistenz(aufruf: Aufruf, seite = SEITE): PersistenceAdapter {
  async function alle<T>(art: SeitenArt): Promise<T[]> {
    const aus: T[] = [];
    let nach = 0;
    for (;;) {
      const s = (await aufruf("persistenz.seite", { art, nach, limit: seite })) as Seite<T>;
      for (const e of s.items) aus.push(e);
      if (s.weiter === null) return aus;
      if (s.weiter <= nach) throw new Error("Persistenz: Seitenzähler läuft nicht vorwärts");
      nach = s.weiter;
    }
  }
  return {
    async laden(): Promise<GespeicherterZustand> {
      const rows = await alle<Row>("rows");
      const oplog = await alle<OplogEintrag>("oplog");
      const inbox = await alle<InboxEintrag>("inbox");
      const kv = await aufruf("persistenz.kv");
      return { rows, oplog, inbox, kv };
    },
    async commit(batch: CommitBatch): Promise<void> {
      await aufruf("persistenz.commit", batch);
    },
    async cacheLesen(schluessel) {
      const r = await aufruf("persistenz.cacheLesen", { k: schluessel });
      return r ?? undefined;
    },
    async cacheSchreiben(schluessel, wert, quelleHash) {
      await aufruf("persistenz.cacheSchreiben", { k: schluessel, wert, quelleHash });
    },
    async cacheLeeren(praefix) {
      await aufruf("persistenz.cacheLeeren", praefix === undefined ? {} : { praefix });
    },
    async lokaleSicherungen() {
      return await aufruf("persistenz.sicherungen");
    },
    async lokaleSicherungLesen(name) {
      return (await aufruf("persistenz.sicherungLesen", { name }))?.inhalt;
    },
  };
}

/** Netz über die Hülle: Tokens und Ingress-Session bleiben in Kotlin; TS sieht nur Pfad, Status und JSON. */
export function createAndroidNetz(aufruf: Aufruf): NetzAnschluss & sync.Transport {
  return {
    async anfrage(methode, pfad, body) {
      try {
        const r = await aufruf("netz.anfrage", body === undefined ? { methode, pfad } : { methode, pfad, body });
        return { status: r.status, json: r.json, ...(typeof r.retryNachS === "number" ? { retryNachS: r.retryNachS } : {}) };
      } catch (e) {
        // Nur der Fehlertyp (Meldungen können Adressen enthalten, sync.md §6).
        const zeit = e instanceof Error && e.message.includes("Zeitüberschreitung");
        throw new sync.TransportFehler(zeit ? "zeitueberschreitung" : "netz", zeit ? "Zeitüberschreitung" : "Netzwerkfehler");
      }
    },
  };
}
