/** Wire-Format der Add-on-API v1 (sync.md §2). Muss mit addon/fitsync/api.py übereinstimmen (Vertragstests: schema/vertrag/). */
import type { Change } from "../store/merge.ts";

export const API_VERSION = 1;

export interface SyncAnfrage {
  device_id: string;
  user_schema: number;
  cursor: number;
  limit: number;
  /** Epoche des Servers, wie der Client sie zuletzt gesehen hat (null = noch nie). */
  epoch: string | null;
  changes: Change[];
}

export interface AbgelehntEintrag {
  /** Index in `changes` der Anfrage. */
  i: number;
  tbl: string | null;
  id: string | null;
  /** null = ganze Änderung abgelehnt. */
  feld: string | null;
  code: string;
  grund: string;
}

export interface SyncAntwort {
  applied: number;
  rejected: AbgelehntEintrag[];
  cursor: number;
  has_more: boolean;
  changes: Change[];
  server_time_ms: number;
  epoch?: string;
  /** Server-DB ist eine andere/ältere als beim letzten Sync: Cursor ab 0, Client schickt alle Zeilen erneut. */
  reset?: boolean;
  /**
   * Bewusster Rücksprung auf eine Sicherung: Der Server hat nichts aus dieser Anfrage übernommen. Der Client legt eine lokale
   * Sicherung an, verwirft seinen gesamten Stand (auch Ungesendetes) und holt den Serverstand neu (epoch=null, cursor=0).
   * Hat Vorrang vor `reset`. Ältere Clients ignorieren das Feld; ihre Änderungen lehnt der Server mit Code `rueckspruch` ab.
   */
  verwerfen?: boolean;
  rueckspruch?: { am_ms?: number | null; sicherung_s?: number | null };
}

export const CODE_RUECKSPRUCH = "rueckspruch";

/** Hinweis nach einem Rücksprung (bleibt, bis der Nutzer ihn schließt). */
export interface RueckspruchInfo {
  /** Zeitpunkt des Verwerfens auf diesem Gerät (lokale Uhr, ms). */
  am: number;
  /** Name der lokalen Sicherung des vorherigen Stands; null = es gab nichts zu sichern. */
  sicherung: string | null;
  /** Zeitpunkt der Server-Sicherung, auf die zurückgesprungen wurde (s, UTC), falls bekannt. */
  standS: number | null;
  /** Verworfene Zeilen bzw. ungesendete Änderungen. */
  zeilen: number;
  ungesendet: number;
}

export interface InfoAntwort {
  api: number;
  server_version: string;
  user_schema: number;
  min_client_schema: number;
  content_version: string | null;
  server_time_ms: number;
  besitzer_ok: boolean | null;
  epoch: string;
  warnung?: string;
  rueckspruch?: { am_ms?: number | null; sicherung_s?: number | null };
}

/** Fehlercodes des Servers, die eine Neustempelung der HLC rechtfertigen (A3.1). Alle anderen sind endgültig. */
export const CODE_HLC_ZUKUNFT = "hlc_zukunft";

export interface GeraeteInfo {
  id: string;
  name: string;
  plattform: "android" | "web";
  appVersion: string;
}

/** Vom Server abgelehnte Änderung, die nicht durch Neustempeln zu retten ist (z. B. Schemaverstoß). Bleibt lokal sichtbar. */
export interface Abgelehnte {
  tbl: string;
  id: string;
  feld: string | null;
  code: string;
  grund: string;
  /** Zeitpunkt (lokale Uhr, ms). */
  am: number;
}

export type FehlerArt = "netz" | "http" | "protokoll" | "auth" | "update" | "serverdaten";

export interface SyncFehler {
  art: FehlerArt;
  status?: number;
  code?: string;
  wiederholbar: boolean;
  /** Vorgabe des Servers (Retry-After) in ms. */
  retryNachMs?: number;
}

export interface SyncErgebnis {
  ok: boolean;
  gesendet: number;
  empfangen: number;
  /** Vom Server (teilweise) abgelehnte Änderungen dieses Laufs. */
  abgelehnt: number;
  /** Davon durch neue HLC erneut gesendet. */
  neuGestempelt: number;
  /** Davon endgültig abgelehnt (siehe `abgelehnte()`). */
  endgueltigAbgelehnt: number;
  /** Zeilen aus Serverantworten, die der Client selbst abgelehnt hat (sollte immer 0 sein). */
  serverdatenAbgelehnt: number;
  /** In diesem Lauf wurde der lokale Stand wegen eines Rücksprungs verworfen. */
  verworfen?: boolean;
  fehler?: SyncFehler;
}

export type SyncPhase = "bereit" | "laeuft" | "wartet" | "pausiert" | "fehler";

export interface SyncStatus {
  phase: SyncPhase;
  letzterErfolgMs: number | null;
  /** Noch nicht bestätigte lokale Änderungen (Oplog). */
  ausstehend: number;
  fehler?: SyncFehler;
  /** Anzahl endgültig abgelehnter Änderungen (Banner „Nicht synchronisiert“). */
  abgelehnt: number;
  /** Nach einem Rücksprung: Hinweis bis zum Schließen (`quittiereRueckspruch`). */
  rueckspruch?: RueckspruchInfo | null;
}
