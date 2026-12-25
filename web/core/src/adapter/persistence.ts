/**
 * Persistenz-Schnittstelle des Stores (datenmodell.md §1: rows, oplog, inbox, kv, cache). Die Hülle (SQLite) und der
 * Fake implementieren sie; der Store selbst hält alles im Arbeitsspeicher und schreibt nur über `commit`.
 */
import type { Change, Row } from "../store/merge.ts";

export interface OplogEintrag {
  seq: number;
  change: Change;
  erstellt: number;
}

export interface InboxEintrag {
  seq: number;
  /** JSON-String der Serverantwort-`changes` (oder {changes:[…]}); undurchsichtig für Kotlin. */
  payload: string;
}

export interface GespeicherterZustand {
  rows: Row[];
  oplog: OplogEintrag[];
  inbox: InboxEintrag[];
  kv: Record<string, string>;
}

/** Eine atomare Schreibeinheit (eine SQLite-Transaktion). */
export interface CommitBatch {
  /** Zu schreibende/ersetzende Zeilen. */
  rows: Row[];
  oplogNeu: OplogEintrag[];
  /** Alle Oplog-Einträge mit seq ≤ Wert entfernen (bestätigt). */
  oplogBis?: number;
  /** Alle Inbox-Einträge mit seq ≤ Wert entfernen (gemischt). */
  inboxBis?: number;
  kv?: Record<string, string>;
}

export interface PersistenceAdapter {
  /**
   * true: `commit` darf erneut aufgerufen werden, bevor der vorige fertig ist; geschrieben wird in Aufrufreihenfolge (IndexedDB).
   * Der Store gibt dann jede Änderung sofort ab, statt auf den vorigen Commit zu warten (nichts hängt beim Neuladen in der Schlange).
   */
  readonly ueberlappend?: boolean;
  laden(): Promise<GespeicherterZustand>;
  commit(batch: CommitBatch): Promise<void>;
  /** Ableitungs-Cache (datenmodell.md §5), jederzeit neu berechenbar, nie synchronisiert. */
  cacheLesen(schluessel: string): Promise<{ wert: string; quelleHash: string | null } | undefined>;
  cacheSchreiben(schluessel: string, wert: string, quelleHash: string | null): Promise<void>;
  /** Löscht Schlüssel mit Präfix (leer = alles). */
  cacheLeeren(praefix?: string): Promise<void>;
}
