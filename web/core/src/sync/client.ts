/**
 * Sync-Client (sync.md §2–3). Verbindung nur über `Transport`; die Mischlogik liegt im Store (`wendeRemoteAn`).
 *
 * Ablauf je Lauf: registrieren (einmal) → Schleife { Oplog zusammenfassen → POST /sync → Uhr nach `server_time_ms`
 * korrigieren → abgelehnte Änderungen behandeln → Serveränderungen mischen (+ Migration, A3.2) → Oplog bestätigen →
 * Cursor sichern } bis nichts mehr aussteht.
 *
 * Rücksprung (`verwerfen` in der Antwort): lokale Sicherung des bisherigen Stands anlegen, alles verwerfen (Zeilen, Oplog, Inbox)
 * und mit epoch=null/cursor=0 neu holen – in einer Transaktion mit dem neuen Sync-Zustand (`Store.verwerfeAlles`).
 *
 * Abgelehnte Änderungen werden nie still bestätigt (A3.1): Zukunfts-HLC → Uhr zurücksetzen und Felder neu stempeln
 * (neuer Oplog-Eintrag, wird im selben Lauf erneut gesendet); alles andere → in `abgelehnte()` festgehalten (sichtbar,
 * persistent), die Daten bleiben lokal. Erst danach wird der alte Oplog-Eintrag bestätigt.
 * Aus `hole/alle` gelesene verschachtelte Objekte werden hier nie verändert (A3.3).
 */
import { tabellenDef } from "../model/tables.ts";
import { rowToChange } from "../store/merge.ts";
import type { Change } from "../store/merge.ts";
import { migriereStore } from "../migrations/index.ts";
import type { Migration } from "../migrations/index.ts";
import type { Store } from "../store/store.ts";
import { Backoff } from "./backoff.ts";
import type { BackoffOptionen } from "./backoff.ts";
import { TransportFehler } from "./transport.ts";
import type { Transport, TransportAntwort } from "./transport.ts";
import { CODE_HLC_ZUKUNFT } from "./typen.ts";
import type {
  Abgelehnte, AbgelehntEintrag, GeraeteInfo, InfoAntwort, RueckspruchInfo, SyncAnfrage, SyncAntwort, SyncErgebnis, SyncFehler, SyncStatus,
} from "./typen.ts";
import { ladeZustand, MAX_ABGELEHNTE, speichereZustand, zustandAlsKv } from "./zustand.ts";
import type { SyncKv, SyncZustand } from "./zustand.ts";

/** Uhrabweichung, ab der der Offset angepasst wird (kleinere Schwankungen sind Messrauschen). */
const OFFSET_SCHWELLE_MS = 2_000;
const MAX_NEUSTEMPELN = 2;

export interface Zeitgeber {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}

export interface SyncClientOptionen {
  store: Store;
  transport: Transport;
  kv: SyncKv;
  geraet: GeraeteInfo;
  /** Rohe lokale Uhr (ms UTC), dieselbe wie im Store. */
  jetzt?: () => number;
  migrationen?: readonly Migration[];
  /** Änderungen/Zeilen je Anfrage (Standard 2000). */
  seitenGroesse?: number;
  /** Sicherheitsgrenze für Runden je Lauf. */
  maxRunden?: number;
  backoff?: BackoffOptionen;
  warte?: (ms: number) => Promise<void>;
  zeitgeber?: Zeitgeber;
  /** Nur Zähler/Codes, nie Nutzdaten. */
  beiEreignis?: (e: { art: string; anzahl?: number; code?: string }) => void;
}

const standardZeitgeber: Zeitgeber = { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

function istObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Minimale Formprüfung der Serverantwort; Inhalte der Zeilen prüft `wendeRemoteAn`. */
function pruefeAntwort(j: unknown): SyncAntwort | null {
  if (!istObj(j)) return null;
  if (!Array.isArray(j["changes"]) || !Array.isArray(j["rejected"])) return null;
  if (typeof j["cursor"] !== "number" || !Number.isInteger(j["cursor"]) || j["cursor"] < 0) return null;
  if (typeof j["has_more"] !== "boolean" || typeof j["server_time_ms"] !== "number" || !Number.isFinite(j["server_time_ms"])) return null;
  return j as unknown as SyncAntwort;
}

/** Format wie der Export in den Einstellungen (`fitness-export` v1), damit die lokale Sicherung dort importiert werden kann. */
export function baueLokaleSicherung(store: Store, jetztMs: number): string {
  return JSON.stringify({
    format: "fitness-export", version: 1, erstellt: new Date(jetztMs).toISOString(), user_schema: store.userSchema, art: "rueckspruch",
    zeilen: store.exportiere().map((r) => ({ tbl: r.tbl, id: r.id, v: r.v, data: r.data, hlc: r.hlc })),
  });
}

/** `rueckspruch_20261227T101500Z` (sortierbar, nur erlaubte Zeichen). */
export function lokalerSicherungsName(jetztMs: number): string {
  return "rueckspruch_" + new Date(jetztMs).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

function leeresErgebnis(): SyncErgebnis {
  return { ok: true, gesendet: 0, empfangen: 0, abgelehnt: 0, neuGestempelt: 0, endgueltigAbgelehnt: 0, serverdatenAbgelehnt: 0 };
}

export class SyncClient {
  private readonly o: SyncClientOptionen;
  private readonly store: Store;
  private readonly jetzt: () => number;
  private readonly backoff: Backoff;
  private readonly zeit: Zeitgeber;
  private readonly warte: (ms: number) => Promise<void>;
  private seitenGroesse: number;
  private z: SyncZustand | undefined;
  private laeuft: Promise<SyncErgebnis> | null = null;
  private status: SyncStatus = { phase: "bereit", letzterErfolgMs: null, ausstehend: 0, abgelehnt: 0 };
  private readonly abonnenten = new Set<(s: SyncStatus) => void>();
  private readonly neustempelVersuche = new Map<string, number>();
  private repush: Change[] | null = null;
  private timer: unknown;
  private periodisch: unknown;
  private abbestellen: (() => void) | undefined;
  private geplantBis = 0;

  constructor(o: SyncClientOptionen) {
    this.o = o;
    this.store = o.store;
    this.jetzt = o.jetzt ?? Date.now;
    this.backoff = new Backoff(o.backoff);
    this.zeit = o.zeitgeber ?? standardZeitgeber;
    this.warte = o.warte ?? ((ms) => new Promise<void>((r) => void this.zeit.setTimeout(r, ms)));
    this.seitenGroesse = o.seitenGroesse ?? 2000;
    // A3.2: empfangene Altzeilen sofort migrieren, bevor die UI benachrichtigt wird.
    const migrationen = o.migrationen ?? [];
    this.store.setzeNachRemoteHaken((geaendert) => {
      const ziel = this.store.userSchema;
      if (geaendert.some((g) => (this.store.rohZeile(g.tbl, g.id)?.v ?? ziel) < ziel)) migriereStore(this.store, migrationen);
    });
  }

  // ---- Status ---------------------------------------------------------------------------------------------------
  getStatus(): SyncStatus {
    return {
      ...this.status, ausstehend: this.store.oplogLaenge, abgelehnt: this.z?.abgelehnt.length ?? this.status.abgelehnt,
      rueckspruch: this.z ? this.z.rueckspruch : (this.status.rueckspruch ?? null),
    };
  }

  /** Hinweis nach einem Rücksprung (auch vor dem ersten Lauf dieses Starts lesbar). */
  async rueckspruch(): Promise<RueckspruchInfo | null> {
    return (await this.zustand()).rueckspruch;
  }

  /** Nutzer hat den Hinweis gelesen. Die lokale Sicherung bleibt erhalten. */
  async quittiereRueckspruch(): Promise<void> {
    const z = await this.zustand();
    z.rueckspruch = null;
    await speichereZustand(this.o.kv, z);
    this.setzeStatus({});
  }

  abonniereStatus(fn: (s: SyncStatus) => void): () => void {
    this.abonnenten.add(fn);
    return () => void this.abonnenten.delete(fn);
  }

  private setzeStatus(teil: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...teil };
    if (teil.phase === "bereit" || teil.phase === "laeuft") delete this.status.fehler;
    const s = this.getStatus();
    for (const fn of [...this.abonnenten]) fn(s);
  }

  /** Endgültig abgelehnte Änderungen (nicht synchronisiert), für Anzeige „Nicht gespeichert“. */
  async abgelehnte(): Promise<readonly Abgelehnte[]> {
    return (await this.zustand()).abgelehnt;
  }

  /** Nutzer hat die Meldung gesehen/den Wert korrigiert. */
  async verwerfeAbgelehnte(index?: number): Promise<void> {
    const z = await this.zustand();
    if (index === undefined) z.abgelehnt = [];
    else z.abgelehnt.splice(index, 1);
    await speichereZustand(this.o.kv, z);
    this.setzeStatus({});
  }

  private async zustand(): Promise<SyncZustand> {
    if (!this.z) {
      this.z = await ladeZustand(this.o.kv);
      this.store.uhr.setzeOffset(this.z.offsetMs);
      this.status.abgelehnt = this.z.abgelehnt.length;
      this.status.rueckspruch = this.z.rueckspruch;
    }
    return this.z;
  }

  // ---- Einzelner Lauf ---------------------------------------------------------------------------------------------
  /** Ein vollständiger Abgleich. Wirft nie bei Netz-/Serverfehlern, sondern meldet sie im Ergebnis. Parallele Aufrufe teilen sich den Lauf. */
  sync(): Promise<SyncErgebnis> {
    if (this.laeuft) return this.laeuft;
    this.setzeStatus({ phase: "laeuft" });
    const p = this.fuehreAus().then(
      (erg) => {
        this.nachLauf(erg);
        return erg;
      },
      (e: unknown) => {
        // Programmierfehler o. Ä. – nicht verschlucken, aber Status konsistent halten
        this.setzeStatus({ phase: "fehler", fehler: { art: "protokoll", wiederholbar: false } });
        throw e;
      },
    );
    this.laeuft = p.finally(() => {
      this.laeuft = null;
    });
    return this.laeuft;
  }

  private nachLauf(erg: SyncErgebnis): void {
    if (erg.ok) {
      this.neustempelVersuche.clear();
      this.setzeStatus({ phase: "bereit", letzterErfolgMs: this.jetzt() });
    } else if (erg.fehler?.art === "update" || erg.fehler?.art === "auth") this.setzeStatus({ phase: "pausiert", fehler: erg.fehler });
    else if (erg.fehler?.wiederholbar) this.setzeStatus({ phase: "wartet", fehler: erg.fehler });
    else this.setzeStatus({ phase: "fehler", ...(erg.fehler ? { fehler: erg.fehler } : {}) });
  }

  private async sende(anfrage: SyncAnfrage): Promise<TransportAntwort | SyncFehler> {
    try {
      return await this.o.transport.anfrage("POST", "/api/v1/sync", anfrage);
    } catch (e) {
      const art = e instanceof TransportFehler ? e.art : "netz";
      return { art: "netz", code: art, wiederholbar: true };
    }
  }

  private async registriere(): Promise<SyncFehler | null> {
    const g = this.o.geraet;
    let a: TransportAntwort;
    try {
      a = await this.o.transport.anfrage("POST", "/api/v1/devices", {
        device_id: g.id, name: g.name, plattform: g.plattform, app_version: g.appVersion, user_schema: this.store.userSchema,
      });
    } catch {
      return { art: "netz", wiederholbar: true };
    }
    if (a.status === 200) {
      const z = await this.zustand();
      z.registriert = true;
      await speichereZustand(this.o.kv, z);
      return null;
    }
    return this.fehlerAusStatus(a);
  }

  private fehlerAusStatus(a: TransportAntwort): SyncFehler {
    const code = istObj(a.json) && typeof a.json["code"] === "string" ? a.json["code"] : undefined;
    const f: SyncFehler = { art: "http", status: a.status, wiederholbar: false, ...(code ? { code } : {}) };
    if (a.status === 426) f.art = "update";
    else if (a.status === 401 || a.status === 403) f.art = "auth";
    else if (a.status === 429 || a.status === 408 || a.status >= 500) f.wiederholbar = true;
    else f.art = "protokoll";
    if (a.retryNachS !== undefined) f.retryNachMs = a.retryNachS * 1000;
    return f;
  }

  private async fuehreAus(): Promise<SyncErgebnis> {
    const z = await this.zustand();
    const erg = leeresErgebnis();
    const fehler = (f: SyncFehler): SyncErgebnis => ({ ...erg, ok: false, fehler: f });
    if (!z.registriert) {
      const f = await this.registriere();
      if (f) return fehler(f);
    }
    if (z.repushOffen && !this.repush) this.repush = this.repushAlle();
    let neuRegistriert = false;
    let verworfen = false;
    const maxRunden = this.o.maxRunden ?? 100;
    for (let runde = 0; runde < maxRunden; runde++) {
      let changes: Change[];
      let bisSeq = 0;
      const ausRepush = !!this.repush && this.repush.length > 0;
      if (ausRepush) changes = this.repush!.splice(0, this.seitenGroesse);
      else ({ changes, bisSeq } = this.store.ausstehendeAenderungen(this.seitenGroesse));
      const anfrage: SyncAnfrage = { device_id: this.o.geraet.id, user_schema: this.store.userSchema, cursor: z.cursor, limit: this.seitenGroesse, epoch: z.epoch, changes };
      const t0 = this.jetzt();
      const res = await this.sende(anfrage);
      const t1 = this.jetzt();
      if ("art" in res) {
        if (ausRepush) this.repush!.unshift(...changes);
        return fehler(res);
      }
      if (res.status === 409 && istObj(res.json) && res.json["code"] === "geraet_unbekannt" && !neuRegistriert) {
        neuRegistriert = true;
        z.registriert = false;
        if (ausRepush) this.repush!.unshift(...changes);
        const f = await this.registriere();
        if (f) return fehler(f);
        continue;
      }
      if (res.status === 413 && this.seitenGroesse > 50) {
        this.seitenGroesse = Math.max(50, Math.floor(this.seitenGroesse / 2));
        if (ausRepush) this.repush!.unshift(...changes);
        continue;
      }
      const antwort = res.status === 200 ? pruefeAntwort(res.json) : null;
      if (!antwort) {
        if (ausRepush) this.repush!.unshift(...changes);
        return fehler(res.status === 200 ? { art: "protokoll", status: 200, wiederholbar: false } : this.fehlerAusStatus(res));
      }

      // 1. Uhr (vor dem Mischen: sonst würden Serverdaten bei nachgehender Uhr als „Zukunft“ abgelehnt)
      // Immer prüfen, auch bei unverändertem Offset: Wurde die Gerätezeit schon vor dem Sync korrigiert (NTP), bleibt der
      // Offset gleich, die HLC-Uhr steht aber noch in der Zukunft (korrigiereUhr kehrt sonst sofort zurück).
      const offsetNeu = Math.round(antwort.server_time_ms - (t0 + t1) / 2);
      const offsetAendern = Math.abs(offsetNeu - this.store.uhr.offset) > OFFSET_SCHWELLE_MS;
      this.store.korrigiereUhr(offsetAendern ? offsetNeu : this.store.uhr.offset, antwort.server_time_ms);
      if (offsetAendern) {
        z.offsetMs = offsetNeu;
        this.o.beiEreignis?.({ art: "uhr_korrigiert" });
      }
      // 1b. Rücksprung: Server hat nichts übernommen; lokalen Stand sichern, verwerfen, neu holen (Vorrang vor reset/rejected)
      if (antwort.verwerfen === true) {
        // Nach dem Verwerfen meldet sich das Gerät wie neu (epoch=null, cursor=0); verlangt der Server dann erneut Verwerfen,
        // stimmt etwas nicht – abbrechen statt im Kreis zu laufen (der Stand ist ohnehin schon verworfen).
        if (verworfen) return fehler({ art: "protokoll", code: "rueckspruch_wiederholt", wiederholbar: false });
        verworfen = true;
        erg.verworfen = true;
        await this.verwerfeLokal(z, antwort);
        continue;
      }
      // 2. Epoche: andere/ältere Server-DB → Cursor 0 (hat der Server schon getan), alle eigenen Zeilen erneut senden
      if (antwort.reset === true) {
        z.repushOffen = true;
        this.repush = this.repushAlle();
        this.o.beiEreignis?.({ art: "server_reset" });
      }
      if (typeof antwort.epoch === "string") z.epoch = antwort.epoch;
      // 3. Abgelehnte Änderungen – erst behandeln, dann bestätigen
      const r = await this.behandleAbgelehnte(z, antwort.rejected, changes);
      erg.abgelehnt += antwort.rejected.length;
      erg.neuGestempelt += r.neuGestempelt;
      erg.endgueltigAbgelehnt += r.endgueltig;
      // 4. Serveränderungen mischen (inkl. Migration über den Store-Haken)
      const rr = this.store.wendeRemoteAn(antwort.changes);
      erg.empfangen += rr.angewendet;
      erg.serverdatenAbgelehnt += rr.abgelehnt.length;
      if (rr.abgelehnt.length) this.o.beiEreignis?.({ art: "serverdaten_abgelehnt", anzahl: rr.abgelehnt.length });
      erg.gesendet += changes.length;
      // 5. Bestätigen und sichern – Reihenfolge: Daten persistieren, dann Cursor
      if (!ausRepush && changes.length > 0) this.store.bestaetigeOplog(bisSeq);
      await this.store.flush();
      z.cursor = antwort.cursor;
      if (this.repush && this.repush.length === 0) {
        this.repush = null;
        z.repushOffen = false;
      }
      await speichereZustand(this.o.kv, z);
      this.setzeStatus({});
      const weiter = antwort.has_more || (this.repush?.length ?? 0) > 0 || this.store.oplogLaenge > 0;
      if (!weiter) return erg;
    }
    return fehler({ art: "protokoll", code: "zu_viele_runden", wiederholbar: true });
  }

  /**
   * Rücksprung: Export des bisherigen Stands als lokale Sicherung (nur wenn es etwas gibt), dann alles verwerfen. Sicherung,
   * Verwerfen und neuer Sync-Zustand (epoch=null, cursor=0, Hinweis) gehen in einen Commit; erst danach der kv-Zustand.
   */
  private async verwerfeLokal(z: SyncZustand, a: SyncAntwort): Promise<void> {
    const jetzt = this.jetzt();
    const zeilen = this.store.zeilenZahl;
    const ungesendet = this.store.oplogLaenge;
    const sicherung = zeilen > 0 || ungesendet > 0 ? { name: lokalerSicherungsName(jetzt), inhalt: baueLokaleSicherung(this.store, jetzt) } : undefined;
    const stand = a.rueckspruch?.sicherung_s;
    z.rueckspruch = { am: jetzt, sicherung: sicherung?.name ?? null, standS: typeof stand === "number" ? stand : null, zeilen, ungesendet };
    z.cursor = 0;
    z.epoch = null;
    z.repushOffen = false;
    z.verwerfenOffen = false;
    z.abgelehnt = [];
    this.repush = null;
    this.neustempelVersuche.clear();
    this.store.verwerfeAlles({ ...(sicherung ? { sicherung } : {}), kv: zustandAlsKv(z) });
    await this.store.flush();
    await speichereZustand(this.o.kv, z);
    this.o.beiEreignis?.({ art: "rueckspruch", anzahl: zeilen });
    this.setzeStatus({});
  }

  /** Alle eigenen Zeilen für den Repush nach Server-Reset; vom Server gepflegte Tabellen (`geraete`) lehnt er ab. */
  private repushAlle(): Change[] {
    return this.store.exportiere().filter((r) => !tabellenDef(r.tbl)?.nurServer).map(rowToChange);
  }

  private async behandleAbgelehnte(z: SyncZustand, rejected: readonly AbgelehntEintrag[], gesendet: readonly Change[]): Promise<{ neuGestempelt: number; endgueltig: number }> {
    if (rejected.length === 0) return { neuGestempelt: 0, endgueltig: 0 };
    const stempeln = new Map<string, { tbl: string; id: string; felder: { feld: string; hlc: string }[] }>();
    let endgueltig = 0;
    for (const e of rejected) {
      if (!istObj(e)) continue;
      const tbl = typeof e.tbl === "string" ? e.tbl : null;
      const id = typeof e.id === "string" ? e.id : null;
      const feld = typeof e.feld === "string" ? e.feld : null;
      const code = typeof e.code === "string" ? e.code.slice(0, 40) : "unbekannt";
      const gesendetHlc = tbl && id && feld ? gesendet.find((c) => c.tbl === tbl && c.id === id)?.f[feld]?.[1] : undefined;
      if (code === CODE_HLC_ZUKUNFT && tbl && id && feld && gesendetHlc) {
        const k = `${tbl}\u0000${id}\u0000${feld}`;
        const n = (this.neustempelVersuche.get(k) ?? 0) + 1;
        this.neustempelVersuche.set(k, n);
        if (n <= MAX_NEUSTEMPELN) {
          const g = stempeln.get(`${tbl}\u0000${id}`) ?? { tbl, id, felder: [] };
          g.felder.push({ feld, hlc: gesendetHlc });
          stempeln.set(`${tbl}\u0000${id}`, g);
          continue;
        }
      }
      endgueltig++;
      const eintrag: Abgelehnte = {
        tbl: tbl ?? "?", id: id ?? "?", feld, code, grund: typeof e.grund === "string" ? e.grund.slice(0, 120) : "", am: this.jetzt(),
      };
      const vorhanden = z.abgelehnt.findIndex((a) => a.tbl === eintrag.tbl && a.id === eintrag.id && a.feld === eintrag.feld && a.code === eintrag.code);
      if (vorhanden >= 0) z.abgelehnt.splice(vorhanden, 1);
      z.abgelehnt.push(eintrag);
      if (z.abgelehnt.length > MAX_ABGELEHNTE) z.abgelehnt.splice(0, z.abgelehnt.length - MAX_ABGELEHNTE);
      this.o.beiEreignis?.({ art: "abgelehnt", code });
    }
    let neu = 0;
    for (const g of stempeln.values()) neu += this.store.stempleNeu(g.tbl, g.id, g.felder);
    if (neu > 0) this.o.beiEreignis?.({ art: "neu_gestempelt", anzahl: neu });
    return { neuGestempelt: neu, endgueltig };
  }

  // ---- Wiederholung / Automatik ------------------------------------------------------------------------------------
  /**
   * Lauf mit Wiederholung bei vorübergehenden Fehlern (Netz, 429, 5xx): Backoff mit Jitter, Retry-After des Servers
   * als Untergrenze. Endgültige Fehler (426, Auth, Protokoll) beenden sofort.
   */
  async syncMitRetry(maxVersuche = 5): Promise<SyncErgebnis> {
    let letzte: SyncErgebnis = leeresErgebnis();
    for (let i = 0; i < maxVersuche; i++) {
      letzte = await this.sync();
      if (letzte.ok || !letzte.fehler?.wiederholbar) {
        if (letzte.ok) this.backoff.zuruecksetzen();
        return letzte;
      }
      if (i === maxVersuche - 1) break;
      await this.warte(this.backoff.naechste(letzte.fehler.retryNachMs));
    }
    return letzte;
  }

  /** Verbindungs-/Versionsprüfung (GET /info), z. B. für die Einrichtung („Besitzer freigegeben?“). */
  async info(): Promise<{ ok: true; info: InfoAntwort } | { ok: false; fehler: SyncFehler }> {
    try {
      const a = await this.o.transport.anfrage("GET", "/api/v1/info");
      if (a.status === 200 && istObj(a.json) && typeof a.json["api"] === "number") return { ok: true, info: a.json as unknown as InfoAntwort };
      return { ok: false, fehler: this.fehlerAusStatus(a) };
    } catch {
      return { ok: false, fehler: { art: "netz", wiederholbar: true } };
    }
  }

  /** Sync nach `ms` (entprellt: ein früherer geplanter Lauf bleibt bestehen, spätere Anforderungen verschmelzen). */
  planeSync(ms: number): void {
    const bis = this.jetzt() + ms;
    if (this.timer !== undefined && this.geplantBis <= bis) return;
    if (this.timer !== undefined) this.zeit.clearTimeout(this.timer);
    this.geplantBis = bis;
    this.timer = this.zeit.setTimeout(() => {
      this.timer = undefined;
      void this.syncMitBackoffPlan();
    }, ms);
  }

  private async syncMitBackoffPlan(): Promise<void> {
    const erg = await this.sync();
    if (erg.ok) {
      this.backoff.zuruecksetzen();
      if (this.store.oplogLaenge > 0) this.planeSync(300);
    } else if (erg.fehler?.wiederholbar) this.planeSync(this.backoff.naechste(erg.fehler.retryNachMs));
  }

  /**
   * Automatik: nach lokalen Änderungen (entprellt), beim Start und optional periodisch (Web: Pull alle 30 s).
   * `entprellMs`: Web 300, App 5000 (sync.md „Wann wird synchronisiert?“).
   */
  starteAutomatik(o: { entprellMs?: number; intervallMs?: number | null } = {}): void {
    this.stoppeAutomatik();
    const entprell = o.entprellMs ?? 300;
    this.abbestellen = this.store.abonniere((e) => {
      if (e.quelle === "lokal") this.planeSync(entprell);
    });
    if (o.intervallMs) {
      const tick = (): void => {
        if (!this.laeuft) void this.syncMitBackoffPlan();
        this.periodisch = this.zeit.setTimeout(tick, o.intervallMs!);
      };
      this.periodisch = this.zeit.setTimeout(tick, o.intervallMs);
    }
    this.planeSync(0);
  }

  stoppeAutomatik(): void {
    this.abbestellen?.();
    this.abbestellen = undefined;
    if (this.timer !== undefined) this.zeit.clearTimeout(this.timer);
    if (this.periodisch !== undefined) this.zeit.clearTimeout(this.periodisch);
    this.timer = this.periodisch = undefined;
    this.geplantBis = 0;
  }
}
