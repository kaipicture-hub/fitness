import type { NetzAnschluss, PersistenceAdapter, sync } from "@fitness/core";
import type { Aufruf, EreignisHoerer } from "./android.ts";
import { createAndroidNetz, createAndroidPersistenz } from "./android-persistenz.ts";
import type { GeraetInfo, HaStatus, HuelleInfo } from "./bruecke-typen.ts";

/** Foto-Speicher der Hülle (App-privates Verzeichnis); strukturell gleich `FotoSpeicher` der UI (`setzeFotoSpeicher`). */
export interface FotoAnschluss {
  verfuegbar(): boolean;
  /** Galerie (Photo-Picker); `null` = abgebrochen. */
  waehle(): Promise<Blob | null>;
  waehleKamera(): Promise<Blob | null>;
  speichere(bild: Blob): Promise<string>;
  lade(ref: string): Promise<Blob | null>;
  loesche(ref: string): Promise<void>;
}

/** Alles Systemnahe der Android-Hülle außer dem Pausentimer (`PlatformAdapter.pausenTimer`). Nur vorhanden, wenn die Hülle läuft. */
export interface Huelle {
  readonly persistenz: PersistenceAdapter;
  readonly netz: NetzAnschluss & sync.Transport;
  /** `kv` für den Sync-Client: immer frisch gelesen (der Hintergrund-Worker schreibt parallel Cursor und Epoche). */
  readonly syncKv: sync.SyncKv;
  geraet(): Promise<GeraetInfo>;
  info(): Promise<HuelleInfo>;
  readonly ha: {
    status(): Promise<HaStatus>;
    /** Öffnet den Login von Home Assistant im Custom Tab; das Ergebnis kommt als Ereignis `ha.login`. */
    loginStart(haUrl: string): Promise<void>;
    loginToken(haUrl: string, token: string): Promise<{ slugs: number; slugGesetzt: boolean }>;
    slugs(): Promise<string[]>;
    setzeSlug(slug: string): Promise<void>;
    /** Variante B: eigener Add-on-Port mit Geräteschlüssel (nur HTTPS). */
    direktSetzen(basis: string, schluessel: string): Promise<void>;
    direktEntfernen(): Promise<void>;
    abmelden(): Promise<void>;
  };
  readonly sync: {
    /** Stündlichen Hintergrund-Sync (WorkManager, bei Netz) ein-/ausschalten. */
    planen(aktiv: boolean): Promise<void>;
    jetzt(): Promise<void>;
  };
  /** Systemleisten und Hintergrund an das App-Design anpassen (`hintergrund` als `#rrggbb`). */
  setzeThema(dunkel: boolean, hintergrund?: string): Promise<void>;
  benachrichtigungen(): Promise<boolean>;
  exaktAlarmEinstellung(): Promise<void>;
  readonly sperre: {
    status(): Promise<{ aktiv: boolean; moeglich: boolean }>;
    setze(aktiv: boolean): Promise<boolean>;
  };
  readonly datei: {
    /** Speichert Text über die Systemdateiauswahl (SAF); false = abgebrochen. */
    exportiere(name: string, mime: "application/json" | "text/csv", inhalt: string): Promise<boolean>;
    importiere(): Promise<string | null>;
  };
  readonly foto: FotoAnschluss;
  sprich(text: string): Promise<boolean>;
  timerStatus(): Promise<{ aktiv: false } | { aktiv: true; endeMs: number; dauerS: number }>;
  /** Öffnet eine freigegebene Adresse (Home Assistant oder Release-Seite) im Custom Tab. */
  oeffneExtern(url: string): Promise<void>;
  /** Vergleicht die Add-on-Version mit der App („Neue Version verfügbar“). */
  updateVergleiche(serverVersion: string): Promise<{ neuer: boolean; appVersion: string; releasesUrl: string }>;
  readonly beiEreignis: EreignisHoerer;
}

function base64ZuBlob(b64: string, typ: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: typ });
}

export async function blobZuBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  const teil = 0x8000;
  for (let i = 0; i < bytes.length; i += teil) s += String.fromCharCode(...bytes.subarray(i, i + teil));
  return btoa(s);
}

export function createAndroidHuelle(aufruf: Aufruf, beiEreignis: EreignisHoerer): Huelle {
  const leer = async (p: Promise<unknown>): Promise<void> => void (await p);
  return {
    persistenz: createAndroidPersistenz(aufruf),
    netz: createAndroidNetz(aufruf),
    syncKv: {
      lies: async (k) => (await aufruf("persistenz.kv"))[k],
      schreibe: async (k, v) => void (await aufruf("persistenz.commit", { rows: [], oplogNeu: [], kv: { [k]: v } })),
    },
    geraet: () => aufruf("geraet.info"),
    info: () => aufruf("huelle.info"),
    ha: {
      status: () => aufruf("ha.status"),
      loginStart: (haUrl) => leer(aufruf("ha.loginStart", { haUrl })),
      loginToken: (haUrl, token) => aufruf("ha.loginToken", { haUrl, token }),
      slugs: async () => (await aufruf("ha.slugs")).slugs,
      setzeSlug: (slug) => leer(aufruf("ha.setzeSlug", { slug })),
      direktSetzen: (basis, schluessel) => leer(aufruf("ha.direktSetzen", { basis, schluessel })),
      direktEntfernen: () => leer(aufruf("ha.direktEntfernen")),
      abmelden: () => leer(aufruf("ha.abmelden")),
    },
    sync: {
      planen: (aktiv) => leer(aufruf("sync.planen", { aktiv })),
      jetzt: () => leer(aufruf("sync.jetzt")),
    },
    setzeThema: (dunkel, hintergrund) => leer(aufruf("huelle.thema", hintergrund === undefined ? { dunkel } : { dunkel, hintergrund })),
    benachrichtigungen: async () => (await aufruf("huelle.benachrichtigungen")).erlaubt,
    exaktAlarmEinstellung: () => leer(aufruf("huelle.exaktAlarmEinstellung")),
    sperre: {
      status: () => aufruf("sperre.status"),
      setze: async (aktiv) => (await aufruf("sperre.setze", { aktiv })).aktiv,
    },
    datei: {
      exportiere: async (name, mime, inhalt) => (await aufruf("datei.exportiere", { name, mime, inhalt })).ok,
      importiere: async () => (await aufruf("datei.importiere"))?.inhalt ?? null,
    },
    foto: {
      verfuegbar: () => true,
      waehle: async () => {
        const r = await aufruf("foto.waehle", { quelle: "galerie" });
        return r ? base64ZuBlob(r.base64, "image/jpeg") : null;
      },
      waehleKamera: async () => {
        const r = await aufruf("foto.waehle", { quelle: "kamera" });
        return r ? base64ZuBlob(r.base64, "image/jpeg") : null;
      },
      speichere: async (bild) => (await aufruf("foto.speichere", { base64: await blobZuBase64(bild) })).ref,
      lade: async (ref) => {
        const r = await aufruf("foto.lade", { ref });
        return r ? base64ZuBlob(r.base64, "image/jpeg") : null;
      },
      loesche: (ref) => leer(aufruf("foto.loesche", { ref })),
    },
    sprich: async (text) => (await aufruf("sprich", { text })).ok,
    timerStatus: () => aufruf("timer.status"),
    oeffneExtern: (url) => leer(aufruf("extern.oeffne", { url })),
    updateVergleiche: (serverVersion) => aufruf("update.vergleiche", { serverVersion }),
    beiEreignis,
  };
}
