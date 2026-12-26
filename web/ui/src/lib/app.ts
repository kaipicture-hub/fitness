// App-Zustand für die Übungsseiten: Store (Arbeitsspeicher, bis WP7/WP11 die Persistenz anbinden), Beschwerden-Sicht,
// „Was ich habe“ je Ort, Übungs-Einstellungen. Alles Ableitungen aus Store + Inhaltspaket; nichts wird doppelt gehalten.
import { Store, beschwerden, suche, type Ort, type PersistenceAdapter, type StoreEreignis, type UebungEinstellung } from "@fitness/core";
import type { Inhalt, UiUebung } from "./inhalt.ts";
import { setzeSpeicherStatus, speicherStatus } from "./speicherstatus.ts";

export type Status = suche.Bewertungsstatus;
const RANG = suche.STATUS_RANG;
export const schlechter = (a: Status, b: Status): Status => (RANG[a] >= RANG[b] ? a : b);

let _store: Store | null = null;
export function appStore(): Store {
  _store ??= Store.erzeuge({ geraetId: "web-ui" });
  return _store;
}
/** Öffnet den Store mit dauerhaftem Speicher (WP10c: Wiederherstellung nach App-Kill). Vor jeder Nutzung von `appStore()` aufrufen. */
export async function oeffneAppStore(adapter: PersistenceAdapter, geraetId = "web-ui"): Promise<Store> {
  _store = await Store.oeffne({ geraetId, adapter, beiPersistenzFehler: () => setzeSpeicherStatus("fehler") });
  ueberwacheSpeicher(_store);
  return _store;
}

/** Oplog ohne Sync begrenzen (Verdichten je Zeile) und nach einem Schreibfehler die Erholung erkennen. */
const OPLOG_SCHWELLE = 400;
function ueberwacheSpeicher(s: Store): void {
  s.abonniere(() => {
    // Erst bei spürbar vielen Doppelten (≥ 25 % der Zeilen, mindestens 400): sonst würde bei großem Bestand nach jedem
    // Neustart die erste Änderung den ganzen Oplog neu schreiben.
    const zeilen = s.zeilenZahl;
    if (s.oplogLaenge > zeilen + Math.max(OPLOG_SCHWELLE, zeilen >> 2)) s.verdichteOplog();
    if (speicherStatus() === "fehler") s.flush().then(() => setzeSpeicherStatus("ok"), () => undefined);
  });
}

/** Wird true, sobald alle Änderungen wirklich im dauerhaften Speicher liegen (sonst false). Nur danach „gespeichert“ melden. */
export function speicherBestaetigt(): Promise<boolean> {
  if (speicherStatus() === "nurRam") return Promise.resolve(false);
  return appStore().flush().then(() => true, () => false);
}

type Listener = () => void;
const hoerer = new Set<Listener>();
let abonniert = false;
let versionBeschwerden = 0;
let versionOrte = 0;
let eigeneHaken: (() => void) | null = null;
/** Läuft bei Änderungen an eigenen Übungen VOR allen Seiten-Hörern (lib/inhalt.ts führt den Katalog nach). */
export function beiEigenen(f: () => void): void {
  sichereAbo();
  eigeneHaken = f;
}
/** Ruft `f` bei jeder Änderung an Beschwerden, Orten, Einstellungen oder Trainingsdaten. */
function sichereAbo(): void {
  if (abonniert) return;
  abonniert = true;
  appStore().abonniere((e: StoreEreignis) => {
    let eigene = false;
    for (const g of e.geaendert) {
      if (g.tbl === "eigene_uebungen") eigene = true;
      if (g.tbl === "beschwerden") versionBeschwerden++;
      if (g.tbl === "orte") versionOrte++;
    }
    if (eigene) {
      eigeneHaken?.();
      versionBeschwerden++; // Sicht neu: eigene Übungen sind „nicht geprüft“
    }
    for (const l of [...hoerer]) l();
  });
}
export function beiAenderung(f: Listener): () => void {
  sichereAbo();
  hoerer.add(f);
  return () => hoerer.delete(f);
}

// ------------------------------------------------------------------ Beschwerden-Sicht
export interface Sicht {
  /** mindestens eine aktive (oder unbekannte) Beschwerde → Status wird angezeigt */
  aktiv: boolean;
  /** Engine konnte nicht laden: alles „ungeprüft“ */
  nichtVerfuegbar: boolean;
  /** Beschwerde-IDs im Profil, die der Inhalt nicht kennt (A4.3) */
  unbekannte: string[];
  namen: Map<string, string>;
  bewertung: (id: string) => beschwerden.UebungsBewertung | undefined;
  /** wirksamer Status für Liste/Filter (bei einseitigen Übungen: bessere Seite – die Übung bleibt sichtbar) */
  status: (id: string) => Status;
  /** schlechtere Seite: gilt für Ersatz */
  statusSchlecht: (id: string) => Status;
  statusKarte: Map<string, Status>;
  /** Namen der Beschwerden (mit Seite), die diese Übung ohne Anpassung über „ok“ heben – auch wenn eine Anpassung sie entschärft */
  betroffen: (x: UiUebung) => string[];
  zaehler: { vorsicht: number; ausblenden: number; ungeprueft: number };
}

let sichtCache: { inh: Inhalt; v: number; sicht: Sicht } | null = null;
export function beschwerdenSicht(inh: Inhalt): Sicht {
  sichereAbo(); // Cache-Version muss auch ohne Seiten-Abonnenten mitlaufen (sonst veraltete Sicht nach Änderung der Beschwerden)
  if (sichtCache && sichtCache.inh === inh && sichtCache.v === versionBeschwerden) return sichtCache.sicht;
  const zeilen = appStore().alle("beschwerden").map((z) => ({ condition_id: z.condition_id, seite: z.seite, antworten: z.antworten, aktiv: z.aktiv }));
  const db = inh.db;
  const nichtVerfuegbar = db === null;
  let aktive: beschwerden.AktiveBeschwerde[] = [];
  let unbekannte: string[] = [];
  const namen = new Map<string, string>();
  if (db) {
    aktive = beschwerden.aktiveAusProfil(db, zeilen);
    unbekannte = beschwerden.unbekannteAusProfil(db, zeilen);
    for (const c of db.conditions) namen.set(c.id, c.name_kurz ?? c.name);
  }
  const aktiv = aktive.length > 0 || unbekannte.length > 0;
  const bew = new Map<string, beschwerden.UebungsBewertung>();
  // Eigene Übungen haben keine Belastungsdaten: nie durch die Engine (sie ergäbe „ok“), immer „nicht geprüft“.
  const eigen = new Set(inh.katalog.filter((x) => x.eigen).map((x) => x.id));
  if (db && aktive.length > 0) for (const b of beschwerden.bewerteAlle(db, aktive, inh.katalog.filter((x) => !x.eigen))) bew.set(b.id, b);
  // Fail-safe: Engine fehlt → „unbewertet“; unbekannte Beschwerde → mindestens „unbewertet“ (A4.3); nie still „ok“.
  const mind: Status | null = nichtVerfuegbar ? "unbewertet" : unbekannte.length > 0 ? "unbewertet" : null;
  const stat = (id: string, schlecht: boolean): Status => {
    const b = bew.get(id);
    let s: Status = b ? (schlecht ? suche.statusVon(b) : b.status) : "ok";
    if (mind) s = schlechter(s, mind);
    if (aktiv && eigen.has(id)) s = schlechter(s, "unbewertet");
    return s;
  };
  const karte = new Map<string, Status>();
  const z = { vorsicht: 0, ausblenden: 0, ungeprueft: 0 };
  for (const x of inh.katalog) {
    if (x.entfernt) continue;
    const s = stat(x.id, true);
    karte.set(x.id, s);
    const sb = stat(x.id, false);
    if (sb === "vorsicht") z.vorsicht++;
    else if (sb === "ausblenden") z.ausblenden++;
    else if (sb === "unbewertet") z.ungeprueft++;
  }
  const sicht: Sicht = {
    aktiv: aktiv || nichtVerfuegbar, nichtVerfuegbar, unbekannte, namen,
    bewertung: (id) => bew.get(id),
    status: (id) => stat(id, false),
    statusSchlecht: (id) => karte.get(id) ?? "unbewertet",
    statusKarte: karte,
    betroffen: (x) => {
      if (!db || x.eigen) return [];
      const aus: string[] = [];
      for (const a of aktive) {
        const r = beschwerden.bewerteAlle(db, [a], [x])[0];
        if (r && (r.status_ohne_anpassung !== "ok" || r.status !== "ok")) {
          const seite = a[2] === "links" || a[2] === "rechts" ? ` ${a[2]}` : "";
          aus.push(`${namen.get(a[0]) ?? a[0]}${seite}`);
        }
      }
      return aus;
    },
    zaehler: z,
  };
  sichtCache = { inh, v: versionBeschwerden, sicht };
  return sicht;
}

// ------------------------------------------------------------------ Ort / „Was ich habe“
export type OrtArt = "zuhause" | "gym" | "unterwegs";
type OrtZeile = Partial<Ort> & { id: string };

export function orte(): OrtZeile[] {
  return appStore().alle("orte") as unknown as OrtZeile[];
}
/** Ort für die Anzeige: gewählte Art, sonst Standard-Ort, sonst der erste, sonst `null` (nur Haushaltsstandard). */
export function aktuellerOrt(art: OrtArt | null): OrtZeile | null {
  const alle = orte();
  if (art) {
    const hit = alle.find((o) => o.art === art || (art === "unterwegs" && o.art === "hotel"));
    if (hit) return hit;
  }
  return alle.find((o) => o.ist_standard) ?? alle[0] ?? null;
}
export function habeVon(inh: Inhalt, ort: OrtZeile | null): Set<string> {
  return suche.habeVonOrt(inh.equipment, { equipment: ort?.equipment ?? [], standard_abgewaehlt: ort?.standard_abgewaehlt ?? [] });
}
/** Schaltet ein Gerät des Orts um (Haushaltsstandard: Abwahl, sonst Hinzufügen). Legt den Ort „Zuhause“ an, falls es noch keinen gibt. */
export function schalteGeraet(inh: Inhalt, art: OrtArt | null, equipmentId: string, an: boolean): void {
  const s = appStore();
  let ort = aktuellerOrt(art);
  if (!ort) {
    const id = s.einfuegen("orte", { name: "Zuhause", art: "zuhause", equipment: [], standard_abgewaehlt: [], ist_standard: true });
    ort = { id, equipment: [], standard_abgewaehlt: [] };
  }
  const eq = new Set(ort.equipment ?? []);
  const ab = new Set(ort.standard_abgewaehlt ?? []);
  if (inh.eqById.get(equipmentId)?.standard_vorhanden) {
    if (an) ab.delete(equipmentId);
    else ab.add(equipmentId);
  } else if (an) eq.add(equipmentId);
  else eq.delete(equipmentId);
  s.aendere("orte", ort.id, { equipment: [...eq], standard_abgewaehlt: [...ab] });
  versionOrte++;
}
export const orteVersion = (): number => versionOrte;

// ------------------------------------------------------------------ Einstellungen je Übung
export type UebungsEinst = Partial<Omit<UebungEinstellung, "id">>;
export function uebungsEinst(id: string): UebungsEinst {
  return (appStore().hole("uebung_einstellungen", id) as UebungsEinst | undefined) ?? {};
}
export function setzeUebungsEinst(id: string, felder: UebungsEinst): void {
  appStore().setze("uebung_einstellungen", id, felder as never);
}

export type { UiUebung };
