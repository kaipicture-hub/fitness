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

/** Lokale Sicherung (Export-JSON) vor einem Rücksprung: bleibt auf dem Gerät, die neuesten `LOKALE_SICHERUNGEN_MAX` werden behalten. */
export interface LokaleSicherung {
  /** Nur `[A-Za-z0-9_.-]`, höchstens 80 Zeichen; lexikografisch = zeitlich sortierbar. */
  name: string;
  inhalt: string;
}

export const LOKALE_SICHERUNGEN_MAX = 3;
export const LOKALE_SICHERUNG_NAME = /^[A-Za-z0-9_.-]{1,80}$/;

/** Eine atomare Schreibeinheit (eine SQLite-Transaktion). */
export interface CommitBatch {
  /**
   * Rücksprung (sync.md §2): VOR allem anderen in dieser Transaktion alle Zeilen, den Oplog und die Inbox löschen. `sicherung`
   * wird in derselben Transaktion abgelegt (nie verwerfen ohne Sicherung). `kv`, `rows` und `oplogNeu` gelten danach.
   */
  leeren?: { sicherung?: LokaleSicherung };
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
  /** Lokale Sicherungen (neueste zuerst). Fehlt bei Adaptern ohne dauerhafte Ablage. */
  lokaleSicherungen?(): Promise<{ name: string; groesse: number }[]>;
  lokaleSicherungLesen?(name: string): Promise<string | undefined>;
}
