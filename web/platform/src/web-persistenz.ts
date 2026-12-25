// Core-Port `PersistenceAdapter` auf IndexedDB (Browser/Add-on; Android nutzt SQLite). Jeder `commit` ist genau eine Transaktion
// und schreibt nur die übergebenen Zeilen/Oplog-Einträge. Beim Öffnen wird die frühere localStorage-Ablage übernommen.
import type { CommitBatch, GespeicherterZustand, InboxEintrag, OplogEintrag, PersistenceAdapter, Row } from "@fitness/core";
import { mergeChange, rowToChange } from "@fitness/core";

export const IDB_NAME = "fitness";
/** localStorage-Schlüssel der früheren Ablage (ui/lib/speicher.ts) und Merker „IndexedDB ist in Gebrauch“. */
export const LS_ALT = "fit.store.v1";
export const LS_PRAEFIX = "fit.s2.";
export const LS_CACHE = "fit.cache.v1.";
export const LS_MERKER = "fit.idb";

const DATEN = ["rows", "oplog", "inbox", "kv"] as const;
type Kv = Record<string, string>;

const anfrage = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error ?? new Error("IndexedDB-Fehler")); });
const fertig = (tx: IDBTransaction): Promise<void> =>
  new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onabort = () => rej(tx.error ?? new Error("IndexedDB: Transaktion abgebrochen")); });

function oeffneDb(name: string, zeitMs: number): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    let aufgegeben = false;
    const uhr = setTimeout(() => { aufgegeben = true; rej(new Error("IndexedDB: Zeitüberschreitung beim Öffnen")); }, zeitMs);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore("rows", { keyPath: ["tbl", "id"] });
      db.createObjectStore("oplog", { keyPath: "seq" });
      db.createObjectStore("inbox", { keyPath: "seq" });
      db.createObjectStore("kv");
      db.createObjectStore("cache");
    };
    r.onsuccess = () => { clearTimeout(uhr); if (aufgegeben) r.result.close(); else res(r.result); };
    r.onerror = () => { clearTimeout(uhr); rej(r.error ?? new Error("IndexedDB nicht verfügbar")); };
  });
}

async function liesAlles(tx: IDBTransaction): Promise<GespeicherterZustand> {
  const kvStore = tx.objectStore("kv");
  const [rows, oplog, inbox, schluessel, werte] = await Promise.all([
    anfrage(tx.objectStore("rows").getAll() as IDBRequest<Row[]>),
    anfrage(tx.objectStore("oplog").getAll() as IDBRequest<OplogEintrag[]>),
    anfrage(tx.objectStore("inbox").getAll() as IDBRequest<InboxEintrag[]>),
    anfrage(kvStore.getAllKeys()),
    anfrage(kvStore.getAll() as IDBRequest<string[]>),
  ]);
  const kv: Kv = {};
  schluessel.forEach((k, i) => { kv[String(k)] = werte[i]!; });
  return { rows, oplog, inbox, kv };
}

// ---------------------------------------------------------------- Übernahme aus localStorage
interface AltBestand extends GespeicherterZustand {
  /** Gelesene Schlüssel mit Rohtext: nur diese (und nur unverändert) werden später entfernt. */
  gelesen: Map<string, string>;
}

/** Liest die alte Ablage streng: ein beschädigter Schlüssel wird nicht übernommen und bleibt deshalb auch liegen. */
function liesAltbestand(): AltBestand | null {
  let schluessel: string[];
  try {
    schluessel = Object.keys(localStorage).filter((k) => k === LS_ALT || k.startsWith(LS_PRAEFIX));
  } catch {
    return null;
  }
  if (schluessel.length === 0) return null;
  const aus: AltBestand = { rows: [], oplog: [], inbox: [], kv: {}, gelesen: new Map() };
  const hatShards = schluessel.includes(`${LS_PRAEFIX}kv`);
  const liste = <T>(x: unknown): T[] => { if (!Array.isArray(x)) throw new Error("keine Liste"); return x as T[]; };
  for (const k of schluessel) {
    const roh = localStorage.getItem(k);
    if (roh === null) continue;
    try {
      const j = JSON.parse(roh) as unknown;
      if (k === LS_ALT) {
        // Wie bisher: das alte Einzeldokument zählt nur, solange die Shard-Ablage nicht vollständig ist.
        if (!hatShards) {
          const d = j as Partial<GespeicherterZustand>;
          aus.rows.push(...liste<Row>(d.rows ?? []));
          aus.oplog.push(...liste<OplogEintrag>(d.oplog ?? []));
          aus.inbox.push(...liste<InboxEintrag>(d.inbox ?? []));
          Object.assign(aus.kv, d.kv ?? {});
        }
      } else if (k.startsWith(`${LS_PRAEFIX}z.`)) aus.rows.push(...liste<Row>(j));
      else if (k.startsWith(`${LS_PRAEFIX}o.`)) aus.oplog.push(...liste<OplogEintrag>(j));
      else if (k === `${LS_PRAEFIX}inbox`) aus.inbox.push(...liste<InboxEintrag>(j));
      else if (k === `${LS_PRAEFIX}kv`) Object.assign(aus.kv, j as Kv);
      else continue;
      aus.gelesen.set(k, roh);
    } catch {
      /* beschädigt: liegen lassen */
    }
  }
  aus.oplog.sort((a, b) => a.seq - b.seq);
  return aus;
}

/** Feld-LWW-Mischung in IndexedDB (eine Transaktion): beliebig oft wiederholbar, überschreibt nie Neueres. */
async function mische(db: IDBDatabase, alt: AltBestand): Promise<void> {
  const tx = db.transaction(DATEN, "readwrite", { durability: "strict" });
  const ende = fertig(tx);
  const da = await liesAlles(tx);
  const zeilen = new Map(da.rows.map((r) => [`${r.tbl}\u0000${r.id}`, r]));
  const rows = tx.objectStore("rows");
  for (const r of alt.rows) {
    const k = `${r.tbl}\u0000${r.id}`;
    const v = zeilen.get(k);
    if (v) {
      if (mergeChange(v, rowToChange(r)) === 0) continue;
      v.seq = Math.max(v.seq, r.seq);
    } else zeilen.set(k, r);
    rows.put(v ?? r);
  }
  const bekannt = new Set(da.oplog.map((e) => JSON.stringify(e.change)));
  const belegt = new Set(da.oplog.map((e) => e.seq));
  let max = [...da.oplog, ...alt.oplog].reduce((m, e) => Math.max(m, e.seq), 0);
  const oplog = tx.objectStore("oplog");
  for (const e of alt.oplog) {
    if (bekannt.has(JSON.stringify(e.change))) continue;
    const seq = belegt.has(e.seq) ? ++max : e.seq;
    belegt.add(seq);
    oplog.put({ ...e, seq });
  }
  const inbox = tx.objectStore("inbox");
  for (const e of alt.inbox) if (!da.inbox.some((x) => x.seq === e.seq)) inbox.put(e);
  const kv = tx.objectStore("kv");
  for (const [k, w] of Object.entries(alt.kv)) {
    const vorher = da.kv[k];
    if (vorher === undefined || (k === "hlc" && w > vorher)) kv.put(w, k);
  }
  await ende;
}

/** Liegt wirklich alles aus der alten Ablage (oder Neueres) in IndexedDB? */
async function pruefe(db: IDBDatabase, alt: AltBestand): Promise<void> {
  const da = await liesAlles(db.transaction(DATEN, "readonly"));
  const zeilen = new Map(da.rows.map((r) => [`${r.tbl}\u0000${r.id}`, r]));
  const changes = new Set(da.oplog.map((e) => JSON.stringify(e.change)));
  const inbox = new Set(da.inbox.map((e) => e.seq));
  const ok =
    alt.rows.every((r) => {
      const v = zeilen.get(`${r.tbl}\u0000${r.id}`);
      return !!v && Object.entries(r.hlc).every(([f, h]) => v.hlc[f]! > h || (v.hlc[f] === h && f in v.data));
    }) &&
    alt.oplog.every((e) => changes.has(JSON.stringify(e.change))) &&
    alt.inbox.every((e) => inbox.has(e.seq)) &&
    Object.keys(alt.kv).every((k) => k in da.kv);
  if (!ok) throw new Error("Übernahme nach IndexedDB unvollständig");
}

function raeumeAlt(alt: AltBestand | null): void {
  try {
    localStorage.setItem(LS_MERKER, "1");
  } catch {
    /* voll: Merker folgt beim nächsten Start */
  }
  try {
    for (const [k, roh] of alt?.gelesen ?? []) if (localStorage.getItem(k) === roh) localStorage.removeItem(k);
    for (const k of Object.keys(localStorage)) if (k.startsWith(LS_CACHE)) localStorage.removeItem(k);
    localStorage.setItem(LS_MERKER, "1");
  } catch {
    /* gesperrt: Übernahme wiederholt sich gefahrlos */
  }
}

// ---------------------------------------------------------------- Adapter
/**
 * Öffnet die Datenbank, übernimmt ggf. die localStorage-Ablage (erst nach erfolgreicher Prüfung entfernt) und liefert den Adapter.
 * Wirft, wenn IndexedDB nicht nutzbar ist oder die Übernahme scheitert; die alte Ablage bleibt dann unangetastet.
 */
export async function oeffneWebPersistenz(name = IDB_NAME, zeitMs = 15000): Promise<PersistenceAdapter> {
  let db: Promise<IDBDatabase> | null = null;
  const hole = (): Promise<IDBDatabase> => {
    if (!db) {
      const p: Promise<IDBDatabase> = oeffneDb(name, zeitMs).then((d) => {
        const vergiss = (): void => { if (db === p) db = null; };
        d.onversionchange = () => { d.close(); vergiss(); };
        d.onclose = vergiss;
        return d;
      });
      p.catch(() => { if (db === p) db = null; });
      db = p;
    }
    return db;
  };

  const erste = await hole();
  const alt = liesAltbestand();
  if (alt) {
    await mische(erste, alt);
    await pruefe(erste, alt);
  }
  raeumeAlt(alt);

  /** Eine Transaktion; scheitert auch nur eine Anweisung, wird alles verworfen. */
  async function schreibe(stores: string[], fn: (tx: IDBTransaction) => void, durability: IDBTransactionDurability): Promise<void> {
    const tx = (await hole()).transaction(stores, "readwrite", { durability });
    const ende = fertig(tx);
    try {
      fn(tx);
      // Sofort abschließen: die Transaktion läuft dann auch zu Ende, wenn die Seite gleich danach neu lädt oder geschlossen wird.
      tx.commit?.();
    } catch (e) {
      ende.catch(() => undefined);
      try { tx.abort(); } catch { /* schon beendet */ }
      throw e instanceof Error ? e : new Error(String(e));
    }
    await ende;
  }
  const cacheBereich = (praefix: string): IDBKeyRange => IDBKeyRange.bound(praefix, `${praefix}\uffff`);

  return {
    ueberlappend: true,
    async laden() {
      return liesAlles((await hole()).transaction(DATEN, "readonly"));
    },
    commit(b: CommitBatch) {
      const stores = ["rows", "oplog"];
      if (b.inboxBis !== undefined) stores.push("inbox");
      const kv = Object.entries(b.kv ?? {});
      if (kv.length) stores.push("kv");
      // strict: „gespeichert“ erst, wenn der Browser die Daten auf den Datenträger übergeben hat
      return schreibe(stores, (tx) => {
        const rows = tx.objectStore("rows");
        for (const r of b.rows) rows.put(r);
        const oplog = tx.objectStore("oplog");
        for (const e of b.oplogNeu) oplog.put(e);
        if (b.oplogBis !== undefined) oplog.delete(IDBKeyRange.upperBound(b.oplogBis));
        if (b.inboxBis !== undefined) tx.objectStore("inbox").delete(IDBKeyRange.upperBound(b.inboxBis));
        for (const [k, w] of kv) tx.objectStore("kv").put(w, k);
      }, "strict");
    },
    async cacheLesen(k) {
      try {
        const tx = (await hole()).transaction("cache", "readonly");
        return await anfrage(tx.objectStore("cache").get(k) as IDBRequest<{ wert: string; quelleHash: string | null } | undefined>);
      } catch {
        return undefined; // Cache ist jederzeit neu berechenbar
      }
    },
    async cacheSchreiben(k, wert, quelleHash) {
      await schreibe(["cache"], (tx) => { tx.objectStore("cache").put({ wert, quelleHash }, k); }, "relaxed").catch(() => undefined);
    },
    async cacheLeeren(praefix = "") {
      await schreibe(["cache"], (tx) => {
        const s = tx.objectStore("cache");
        if (praefix) s.delete(cacheBereich(praefix));
        else s.clear();
      }, "relaxed").catch(() => undefined);
    },
  };
}
