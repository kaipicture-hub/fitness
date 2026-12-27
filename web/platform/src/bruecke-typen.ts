/**
 * Typisierter Vertrag der JSON-RPC-Brücke (Kotlin: android/app/src/main/kotlin/de/kaipicture/fitness/BrueckenMethoden.kt,
 * Protokoll: kern/Rpc.kt). Jede Methode hat genau einen Eintrag; Kotlin lehnt alles Unbekannte ab.
 * Rückgabe `null` = Methode ohne Ergebnis. Fehler kommen als abgelehntes Promise (`Error(text)`).
 */
import type { CommitBatch, GespeicherterZustand, InboxEintrag, OplogEintrag, Row } from "@fitness/core";

interface M<P, R> {
  params: P;
  result: R;
}

export type SeitenArt = "rows" | "oplog" | "inbox";

export interface Seite<T> {
  items: T[];
  /** Wert für `nach` der nächsten Seite; null = Ende. */
  weiter: number | null;
}

export interface GeraetInfo {
  id: string;
  name: string;
  plattform: "android";
  appVersion: string;
  sdk: number;
}

export interface HuelleInfo {
  version: string;
  sdk: number;
  webview: string | null;
  /** Darf die App exakte Alarme setzen (Pausentimer)? Sonst Ausweich: ungefähr. */
  exaktAlarm: boolean;
  benachrichtigungen: boolean;
}

export interface HaStatus {
  angemeldet: boolean;
  modus: "ingress" | "direkt";
  haUrl: string | null;
  slug: string | null;
  /** Variante B (eigener Port) eingerichtet. */
  direkt: boolean;
  direktBasis: string | null;
}

export interface PausenParameter {
  dauerS: number;
  endeMs: number;
  uebung?: string;
  naechster?: string;
  /** Endsignal im Hintergrund (Standard: beide an). */
  signal?: { ton: boolean; vibration: boolean };
  /** false = Übungsname nicht auf dem Sperrbildschirm (`sperrbildschirm_details`). Standard false. */
  sperrbildschirmDetails?: boolean;
}

export interface NetzErgebnis {
  status: number;
  json: unknown;
  retryNachS?: number;
}

export interface BrueckenMethoden {
  ping: M<undefined, string>;
  "geraet.info": M<undefined, GeraetInfo>;
  "huelle.info": M<undefined, HuelleInfo>;

  "persistenz.seite": M<{ art: SeitenArt; nach: number; limit: number }, Seite<Row> | Seite<OplogEintrag> | Seite<InboxEintrag>>;
  "persistenz.kv": M<undefined, Record<string, string>>;
  "persistenz.commit": M<CommitBatch, null>;
  "persistenz.cacheLesen": M<{ k: string }, { wert: string; quelleHash: string | null } | null>;
  "persistenz.cacheSchreiben": M<{ k: string; wert: string; quelleHash: string | null }, null>;
  "persistenz.cacheLeeren": M<{ praefix?: string }, null>;
  /** Lokale Sicherungen vor einem Rücksprung (abgelegt über `persistenz.commit` mit `leeren.sicherung`), neueste zuerst. */
  "persistenz.sicherungen": M<undefined, { name: string; groesse: number }[]>;
  "persistenz.sicherungLesen": M<{ name: string }, { inhalt: string } | null>;

  "netz.anfrage": M<{ methode: "GET" | "POST"; pfad: string; body?: unknown }, NetzErgebnis>;

  "ha.status": M<undefined, HaStatus>;
  "ha.loginStart": M<{ haUrl: string }, { gestartet: true }>;
  "ha.loginToken": M<{ haUrl: string; token: string }, { slugs: number; slugGesetzt: boolean }>;
  "ha.slugs": M<undefined, { slugs: string[] }>;
  "ha.setzeSlug": M<{ slug: string }, null>;
  "ha.direktSetzen": M<{ basis: string; schluessel: string }, null>;
  "ha.direktEntfernen": M<undefined, null>;
  "ha.abmelden": M<undefined, null>;

  "sync.planen": M<{ aktiv: boolean }, null>;
  "sync.jetzt": M<undefined, null>;

  "timer.starte": M<PausenParameter, { exakt: boolean }>;
  "timer.aendere": M<PausenParameter, { exakt: boolean }>;
  "timer.stoppe": M<undefined, null>;
  "timer.signal": M<{ ton: boolean; vibration: boolean }, null>;
  "timer.status": M<undefined, { aktiv: false } | { aktiv: true; endeMs: number; dauerS: number }>;
  haptik: M<{ art: "satz" | "pr" | "pause_ende" }, null>;
  sprich: M<{ text: string }, { ok: boolean }>;

  "huelle.thema": M<{ dunkel: boolean; hintergrund?: string }, null>;
  "huelle.benachrichtigungen": M<undefined, { erlaubt: boolean }>;
  "huelle.exaktAlarmEinstellung": M<undefined, null>;
  "sperre.status": M<undefined, { aktiv: boolean; moeglich: boolean }>;
  "sperre.setze": M<{ aktiv: boolean }, { aktiv: boolean }>;

  "datei.exportiere": M<{ name: string; mime: "application/json" | "text/csv"; inhalt: string }, { ok: boolean }>;
  "datei.importiere": M<undefined, { inhalt: string } | null>;
  "foto.waehle": M<{ quelle: "galerie" | "kamera" }, { base64: string } | null>;
  "foto.speichere": M<{ base64: string }, { ref: string }>;
  "foto.lade": M<{ ref: string }, { base64: string } | null>;
  "foto.loesche": M<{ ref: string }, null>;
  "extern.oeffne": M<{ url: string }, null>;
  "update.vergleiche": M<{ serverVersion: string }, { neuer: boolean; appVersion: string; releasesUrl: string }>;
}

/** Ereignisse der Hülle (ohne Anfrage). `ts` = Zeitpunkt in der Hülle (ms); Ältere als ein paar Sekunden ignorieren. */
export interface BrueckenEreignisse {
  "ha.login": { ok: boolean; fehler?: string; slugs?: number; slugGesetzt?: boolean };
  "sync.hintergrund": { ok: boolean; empfangen?: number; art?: string };
  "timer.ende": { ts: number };
  "timer.geaendert": { endeMs: number; ts: number };
  "timer.aktion": { aktion: "weiter"; ts: number };
}

export type { GespeicherterZustand };
