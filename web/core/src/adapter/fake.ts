/** Fake-Adapter für Tests: im Arbeitsspeicher, mit Serialisierungsrundreise und Fehlerinjektion. */
import type { Row } from "../store/merge.ts";
import type { CommitBatch, GespeicherterZustand, InboxEintrag, OplogEintrag, PersistenceAdapter } from "./persistence.ts";
import { LOKALE_SICHERUNGEN_MAX } from "./persistence.ts";

export interface FakePersistence extends PersistenceAdapter {
  /** Die nächsten `n` Commits schlagen fehl. */
  scheitereNaechste(n: number): void;
  /** Zugriff auf den „Plattenzustand“ (tiefe Kopie). */
  zustand(): GespeicherterZustand;
  /** Legt eine Inbox-Nachricht ab (wie der Hintergrund-Worker). */
  legeInboxAb(payload: string): void;
  readonly commits: number;
}

export function createFakePersistence(start?: Partial<GespeicherterZustand>): FakePersistence {
  const rows = new Map<string, Row>();
  let oplog: OplogEintrag[] = [];
  let inbox: InboxEintrag[] = [];
  const kv = new Map<string, string>();
  const cache = new Map<string, { wert: string; quelleHash: string | null }>();
  const sicherungen = new Map<string, string>();
  let fehler = 0;
  let commits = 0;
  let inboxSeq = 0;
  const kopie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

  for (const r of start?.rows ?? []) rows.set(r.tbl + "\u0000" + r.id, kopie(r));
  oplog = kopie(start?.oplog ?? []);
  inbox = kopie(start?.inbox ?? []);
  inboxSeq = inbox.reduce((m, e) => Math.max(m, e.seq), 0);
  for (const [k, v] of Object.entries(start?.kv ?? {})) kv.set(k, v);

  const zustand = (): GespeicherterZustand => ({
    rows: kopie([...rows.values()]),
    oplog: kopie(oplog),
    inbox: kopie(inbox),
    kv: Object.fromEntries(kv),
  });

  return {
    get commits() {
      return commits;
    },
    scheitereNaechste: (n) => void (fehler = n),
    zustand,
    legeInboxAb: (payload) => void inbox.push({ seq: ++inboxSeq, payload }),
    laden: () => Promise.resolve(zustand()),
    commit: (b: CommitBatch) => {
      if (fehler > 0) {
        fehler--;
        return Promise.reject(new Error("Fake: Commit fehlgeschlagen"));
      }
      commits++;
      if (b.leeren) {
        if (b.leeren.sicherung) {
          sicherungen.set(b.leeren.sicherung.name, b.leeren.sicherung.inhalt);
          for (const n of [...sicherungen.keys()].sort().reverse().slice(LOKALE_SICHERUNGEN_MAX)) sicherungen.delete(n);
        }
        rows.clear();
        oplog = [];
        inbox = [];
      }
      for (const r of kopie(b.rows)) rows.set(r.tbl + "\u0000" + r.id, r);
      oplog.push(...kopie(b.oplogNeu));
      if (b.oplogBis !== undefined) oplog = oplog.filter((e) => e.seq > b.oplogBis!);
      if (b.inboxBis !== undefined) inbox = inbox.filter((e) => e.seq > b.inboxBis!);
      for (const [k, v] of Object.entries(b.kv ?? {})) kv.set(k, v);
      return Promise.resolve();
    },
    cacheLesen: (k) => Promise.resolve(cache.get(k)),
    cacheSchreiben: (k, wert, quelleHash) => {
      cache.set(k, { wert, quelleHash });
      return Promise.resolve();
    },
    cacheLeeren: (praefix = "") => {
      for (const k of [...cache.keys()]) if (k.startsWith(praefix)) cache.delete(k);
      return Promise.resolve();
    },
    lokaleSicherungen: () => Promise.resolve([...sicherungen.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).map(([name, inhalt]) => ({ name, groesse: inhalt.length }))),
    lokaleSicherungLesen: (name) => Promise.resolve(sicherungen.get(name)),
  };
}
