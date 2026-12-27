/**
 * In-Memory-Store mit Transaktionen und Oplog (datenmodell.md §1, sync.md §3).
 *  - Jede Schreiboperation ist eine Transaktion: Zeile(n) + Oplog-Eintrag, atomar (alles oder nichts).
 *  - Felder tragen HLCs; Remote-Änderungen werden per Feld-LWW gemischt (idempotent, kommutativ).
 *  - Gespeicherte Zeilen sind unveränderlich (Copy-on-Write), damit asynchrones Persistieren sicher ist.
 *  - Persistenz über `PersistenceAdapter`; ohne Adapter reiner Arbeitsspeicher (Web-Client, Tests).
 */
import type { CommitBatch, InboxEintrag, LokaleSicherung, OplogEintrag, PersistenceAdapter } from "../adapter/persistence.ts";
import { HlcUhr, hlcPlausibel, istHlc, MAX_ZUKUNFT_MS, parseHlc } from "../hlc.ts";
import { positionZwischen, vergleichePosition } from "../fractional-index.ts";
import { pruefeZeile, tabellenDef } from "../model/tables.ts";
import type { TabellenName, TabellenTypen } from "../model/types.ts";
import { USER_SCHEMA } from "../schema-version.ts";
import { createUuidv7, standardZufall } from "../util/id.ts";
import type { ZufallsBytes } from "../util/id.ts";
import { deepEqual } from "../util/json.ts";
import type { Json } from "../util/json.ts";
import { fasseZusammen, istGeloescht, kopiere, mergeChange, neueZeile, pruefeChangeForm, rowToChange } from "./merge.ts";
import type { Change, Row } from "./merge.ts";

export class ValidierungsFehler extends Error {
  readonly tbl: string;
  readonly id: string;
  readonly fehler: string[];
  constructor(tbl: string, id: string, fehler: string[]) {
    super(`Ungültig (${tbl}/${id}): ${fehler.join("; ")}`);
    this.name = "ValidierungsFehler";
    this.tbl = tbl;
    this.id = id;
    this.fehler = fehler;
  }
}

export interface StoreOptionen {
  geraetId: string;
  adapter?: PersistenceAdapter;
  jetzt?: () => number;
  zufallsBytes?: ZufallsBytes;
  /** Standard: USER_SCHEMA. */
  userSchema?: number;
  /** Wird bei Persistenzfehlern aufgerufen (Daten bleiben im Speicher, Commit wird wiederholt). */
  beiPersistenzFehler?: (e: Error) => void;
}

export interface StoreEreignis {
  quelle: "lokal" | "sync" | "migration";
  geaendert: { tbl: string; id: string }[];
}

export interface RemoteErgebnis {
  angewendet: number;
  unveraendert: number;
  abgelehnt: { i: number; grund: string }[];
  /** Größte `seq` der Eingabe (Serverantworten) oder null. */
  maxSeq: number | null;
}

export interface AbfrageOptionen {
  /** Gelöschte (Tombstone) mitliefern. */
  mitGeloeschten?: boolean;
  /** Zusätzlich Kinder gelöschter Eltern ausblenden. */
  sichtbar?: boolean;
}

type Ansicht<T extends string> = T extends TabellenName ? TabellenTypen[T] : Record<string, Json | undefined> & { id: string };

interface Arbeit {
  row: Row;
  neu: boolean;
  f: Record<string, [Json, string]>;
  roh: boolean;
}

const schluessel = (tbl: string, id: string): string => tbl + "\u0000" + id;

export class Transaktion {
  /** @internal */
  readonly arbeit = new Map<string, Arbeit>();
  private beendet = false;

  private readonly s: Store;

  /** @internal */
  constructor(s: Store) {
    this.s = s;
  }

  neueId(): string {
    return this.s.neueId();
  }

  hole<T extends string>(tbl: T, id: string, opt: AbfrageOptionen = {}): Ansicht<T> | undefined {
    const a = this.arbeit.get(schluessel(tbl, id));
    if (a) return opt.mitGeloeschten || !istGeloescht(a.row) ? (ansicht(a.row) as Ansicht<T>) : undefined;
    return this.s.hole(tbl, id, opt);
  }

  /** Neue Zeile. `id` weglassen → UUIDv7 (nur bei Tabellen mit UUID-Regel). Wirft, wenn die ID existiert. */
  einfuegen<T extends TabellenName>(tbl: T, felder: Partial<Omit<TabellenTypen[T], "id">>, id?: string): string {
    const def = tabellenDef(tbl);
    if (!def) throw new Error(`Unbekannte Tabelle: ${tbl}`);
    let neu = id;
    if (neu === undefined) {
      if (def.idRegel.art !== "uuid") throw new Error(`${tbl}: ID muss angegeben werden (${def.idRegel.muster})`);
      neu = this.s.neueId();
    }
    this.schreibe(tbl, neu, felder as Record<string, Json | undefined>, "neu", false);
    return neu;
  }

  /** Bestehende Zeile ändern (nur genannte Felder; unveränderte Werte erzeugen keine Änderung). */
  aendere<T extends TabellenName>(tbl: T, id: string, felder: Partial<Omit<TabellenTypen[T], "id">>): void {
    this.schreibe(tbl, id, felder as Record<string, Json | undefined>, "aendern", false);
  }

  /** Anlegen oder ändern (deterministische IDs: settings, fasten_tage …). */
  setze<T extends TabellenName>(tbl: T, id: string, felder: Partial<Omit<TabellenTypen[T], "id">>): void {
    this.schreibe(tbl, id, felder as Record<string, Json | undefined>, "upsert", false);
  }

  /** Weiches Löschen (Tombstone); Kinder werden in der Anzeige ausgeblendet, nicht kaskadiert. */
  loesche(tbl: TabellenName, id: string): void {
    this.schreibe(tbl, id, { geloescht: true }, "aendern", false);
  }

  stelleWiederHer(tbl: TabellenName, id: string): void {
    this.schreibe(tbl, id, { geloescht: false }, "aendern", false);
  }

  /** Nur für Migrationen: beliebige Felder, ohne Schemaprüfung. */
  migriere(tbl: string, id: string, felder: Record<string, Json | undefined>): void {
    this.schreibe(tbl, id, felder, "aendern", true);
  }

  /** @internal */
  beende(): void {
    this.beendet = true;
  }

  private schreibe(tbl: string, id: string, felder: Record<string, Json | undefined>, modus: "neu" | "aendern" | "upsert", roh: boolean): void {
    if (this.beendet) throw new Error("Transaktion ist beendet");
    const def = tabellenDef(tbl);
    if (!roh) {
      if (!def) throw new Error(`Unbekannte Tabelle: ${tbl}`);
      if (def.nurServer) throw new Error(`${tbl} wird vom Server gepflegt`);
    }
    const key = schluessel(tbl, id);
    let a = this.arbeit.get(key);
    if (!a) {
      const vorhanden = this.s.rohZeile(tbl, id);
      if (vorhanden) a = { row: kopiere(vorhanden), neu: false, f: {}, roh };
      else {
        if (modus === "aendern") throw new Error(`${tbl}/${id} existiert nicht`);
        a = { row: neueZeile(tbl, id, this.s.userSchema), neu: true, f: {}, roh };
      }
      this.arbeit.set(key, a);
    } else if (modus === "neu") {
      throw new Error(`${tbl}/${id} existiert bereits`);
    }
    if (modus === "neu" && !a.neu) throw new Error(`${tbl}/${id} existiert bereits`);
    if (roh) a.roh = true;
    // Anlegen-oder-ändern auf einen gelöschten Datensatz (deterministische IDs: fa-/ft-/tz-, settings, uebung_einstellungen)
    // legt ihn wieder an – sonst bliebe z. B. eine erneut gesetzte Fasten-Ausnahme unsichtbar und wirkungslos.
    if (modus === "upsert" && !a.neu && istGeloescht(a.row) && felder["geloescht"] === undefined) {
      felder = { ...felder, geloescht: false };
    }
    for (const [k, wert] of Object.entries(felder)) {
      if (wert === undefined) continue;
      if (!roh && k !== "geloescht" && !(k in def!.felder)) throw new ValidierungsFehler(tbl, id, [`Unbekanntes Feld: ${k}`]);
      if (k === "id" || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k) || k === "__proto__" || k === "constructor" || k === "prototype") {
        throw new ValidierungsFehler(tbl, id, [`Ungültiger Feldname: ${k}`]);
      }
      if (Object.hasOwn(a.row.data, k) && deepEqual(a.row.data[k], wert)) continue;
      const hlc = this.s.uhr.tick();
      a.row.data[k] = wert;
      a.row.hlc[k] = hlc;
      a.f[k] = [wert, hlc];
    }
  }
}

function ansicht(row: Row): Record<string, Json | undefined> & { id: string } {
  return { ...row.data, id: row.id } as Record<string, Json | undefined> & { id: string };
}

export class Store {
  readonly uhr: HlcUhr;
  readonly geraetId: string;
  readonly userSchema: number;

  private readonly tabellen = new Map<string, Map<string, Row>>();
  /** Lazy Nebenindizes `tbl\0feld` → Wert → IDs (Zeilen mit Textfeld), werden bei jedem Ablegen nachgeführt. */
  private readonly indizes = new Map<string, Map<string, Set<string>>>();
  private oplog: OplogEintrag[] = [];
  private seqZaehler = 0;
  private oplogSeq = 0;
  private readonly abonnenten = new Set<(e: StoreEreignis) => void>();
  private readonly adapter: PersistenceAdapter | undefined;
  private readonly jetztFn: () => number;
  private readonly neueIdFn: () => string;
  private readonly warteschlange: CommitBatch[] = [];
  private kette: Promise<void> = Promise.resolve();
  /** Schon abgegebene Commits (nur bei `ueberlappend`), gleiche Reihenfolge wie der Anfang der Warteschlange; Wert = Fehler oder null. */
  private unterwegs: Promise<Error | null>[] = [];
  private inbox: InboxEintrag[] = [];
  private readonly beiFehler: ((e: Error) => void) | undefined;
  private letzterFehlerWert: Error | null = null;
  private nachRemote: ((geaendert: StoreEreignis["geaendert"]) => void) | undefined;

  private constructor(opt: StoreOptionen, hlcStart: string | undefined) {
    this.geraetId = opt.geraetId;
    this.adapter = opt.adapter;
    this.jetztFn = opt.jetzt ?? Date.now;
    this.userSchema = opt.userSchema ?? USER_SCHEMA;
    this.beiFehler = opt.beiPersistenzFehler;
    this.uhr = new HlcUhr(opt.geraetId, this.jetztFn, hlcStart);
    this.neueIdFn = createUuidv7(() => this.uhr.zeit(), opt.zufallsBytes ?? standardZufall);
  }

  /** Reiner Arbeitsspeicher (Web-Client, Tests). */
  static erzeuge(opt: StoreOptionen): Store {
    return new Store(opt, undefined);
  }

  /** Lädt aus dem Adapter, hebt die Uhr über alle bekannten HLCs und mischt die Inbox. */
  static async oeffne(opt: StoreOptionen & { adapter: PersistenceAdapter }): Promise<Store> {
    const z = await opt.adapter.laden();
    const s = new Store(opt, z.kv["hlc"]);
    for (const r of z.rows) {
      s.ablegen(r);
      s.seqZaehler = Math.max(s.seqZaehler, r.seq);
      for (const h of Object.values(r.hlc)) if (istHlc(h)) s.uhr.beobachte(h);
    }
    s.oplog = z.oplog;
    for (const e of z.oplog) {
      s.oplogSeq = Math.max(s.oplogSeq, e.seq);
      for (const [, h] of Object.values(e.change.f)) if (istHlc(h)) s.uhr.beobachte(h);
    }
    s.inbox = z.inbox;
    s.mergeInbox();
    await s.flush();
    return s;
  }

  // ---- Lesen --------------------------------------------------------------------------------------------
  neueId(): string {
    return this.neueIdFn();
  }

  jetzt(): number {
    return this.uhr.zeit();
  }

  /** @internal Roh-Zeile (unveränderlich behandeln!). */
  rohZeile(tbl: string, id: string): Row | undefined {
    return this.tabellen.get(tbl)?.get(id);
  }

  hole<T extends string>(tbl: T, id: string, opt: AbfrageOptionen = {}): Ansicht<T> | undefined {
    const r = this.rohZeile(tbl, id);
    if (!r) return undefined;
    if (!opt.mitGeloeschten && istGeloescht(r)) return undefined;
    if (opt.sichtbar && !this.istSichtbar(tbl, id)) return undefined;
    return ansicht(r) as Ansicht<T>;
  }

  alle<T extends string>(tbl: T, opt: AbfrageOptionen = {}): Ansicht<T>[] {
    const aus: Ansicht<T>[] = [];
    for (const r of this.tabellen.get(tbl)?.values() ?? []) {
      if (!opt.mitGeloeschten && istGeloescht(r)) continue;
      if (opt.sichtbar && !this.istSichtbar(tbl, r.id)) continue;
      aus.push(ansicht(r) as Ansicht<T>);
    }
    return aus;
  }

  finde<T extends string>(tbl: T, pred: (z: Ansicht<T>) => boolean, opt: AbfrageOptionen = {}): Ansicht<T>[] {
    return this.alle(tbl, opt).filter(pred);
  }

  zaehle(tbl: string): number {
    return this.tabellen.get(tbl)?.size ?? 0;
  }

  /** Zeile existiert, ist nicht gelöscht, und kein Vorfahre ist gelöscht (fehlende Eltern blenden nicht aus). */
  istSichtbar(tbl: string, id: string): boolean {
    const r = this.rohZeile(tbl, id);
    if (!r || istGeloescht(r)) return false;
    const def = tabellenDef(tbl);
    for (const e of def?.eltern ?? []) {
      const pid = r.data[e.feld];
      if (typeof pid !== "string") continue;
      const p = this.rohZeile(e.tabelle, pid);
      if (p && !this.istSichtbar(e.tabelle, pid)) return false;
    }
    return true;
  }

  /** Legt eine Zeile ab und führt vorhandene Nebenindizes nach. */
  private ablegen(r: Row): void {
    const t = this.tabelle(r.tbl);
    const alt = t.get(r.id);
    t.set(r.id, r);
    const praefix = `${r.tbl}\u0000`;
    for (const [k, idx] of this.indizes) {
      if (!k.startsWith(praefix)) continue;
      const feld = k.slice(praefix.length);
      const vAlt = alt?.data[feld];
      const vNeu = r.data[feld];
      if (vAlt === vNeu) continue;
      if (typeof vAlt === "string") idx.get(vAlt)?.delete(r.id);
      if (typeof vNeu === "string") {
        let m = idx.get(vNeu);
        if (!m) idx.set(vNeu, (m = new Set()));
        m.add(r.id);
      }
    }
  }

  private index(tbl: string, feld: string): Map<string, Set<string>> {
    const k = `${tbl}\u0000${feld}`;
    let idx = this.indizes.get(k);
    if (!idx) {
      idx = new Map();
      for (const r of this.tabellen.get(tbl)?.values() ?? []) {
        const v = r.data[feld];
        if (typeof v !== "string") continue;
        let m = idx.get(v);
        if (!m) idx.set(v, (m = new Set()));
        m.add(r.id);
      }
      this.indizes.set(k, idx);
    }
    return idx;
  }

  /** Wie `alle(tbl).filter(z => z[feld] === wert)`, aber über einen Nebenindex (kein Vollscan). Reihenfolge: Einfügereihenfolge (nach Position: `nachPositionMit`). */
  alleMit<T extends string>(tbl: T, feld: string, wert: string, opt: AbfrageOptionen = {}): Ansicht<T>[] {
    const aus: Row[] = [];
    for (const id of this.index(tbl, feld).get(wert) ?? []) {
      const r = this.rohZeile(tbl, id);
      if (!r) continue;
      if (!opt.mitGeloeschten && istGeloescht(r)) continue;
      if (opt.sichtbar && !this.istSichtbar(tbl, id)) continue;
      aus.push(r);
    }
    return aus.map((r) => ansicht(r) as Ansicht<T>);
  }

  /** `alleMit`, nach Position sortiert (wie `nachPosition`). */
  nachPositionMit<T extends string>(tbl: T, feld: string, wert: string, opt: AbfrageOptionen = {}): Ansicht<T>[] {
    return this.alleMit(tbl, feld, wert, opt).sort(vergleichePosition as never);
  }

  /** `positionAmEnde` über den Nebenindex. */
  positionAmEndeMit<T extends string>(tbl: T, feld: string, wert: string): string {
    const liste = this.nachPositionMit(tbl, feld, wert);
    const letzte = (liste[liste.length - 1] as { position?: unknown } | undefined)?.position;
    return positionZwischen(typeof letzte === "string" ? letzte : null, null);
  }

  /** Positionsschlüssel hinter dem letzten passenden Eintrag (z. B. neue Übung am Ende einer Einheit). */
  positionAmEnde<T extends string>(tbl: T, pred: (z: Ansicht<T>) => boolean = () => true): string {
    const liste = this.alle(tbl).filter(pred).sort(vergleichePosition);
    const letzte = (liste[liste.length - 1] as { position?: unknown } | undefined)?.position;
    return positionZwischen(typeof letzte === "string" ? letzte : null, null);
  }

  /** Sortiert nach Position (Gleichstand nach ID). */
  nachPosition<T extends string>(tbl: T, pred: (z: Ansicht<T>) => boolean = () => true, opt: AbfrageOptionen = {}): Ansicht<T>[] {
    return this.alle(tbl, opt).filter(pred).sort(vergleichePosition);
  }

  // ---- Schreiben ----------------------------------------------------------------------------------------
  /**
   * Führt `fn` als Transaktion aus. Wirft `fn` oder schlägt die Validierung fehl, ändert sich nichts (kein HLC-Effekt
   * auf Zeilen, kein Oplog). Die Funktion muss synchron sein.
   */
  transaktion<R>(fn: (tx: Transaktion) => R, quelle: StoreEreignis["quelle"] = "lokal"): R {
    const tx = new Transaktion(this);
    let ergebnis: R;
    try {
      ergebnis = fn(tx);
    } finally {
      tx.beende();
    }
    if (ergebnis instanceof Promise) throw new Error("Transaktionen müssen synchron sein");
    this.uebernehme(tx, quelle);
    return ergebnis;
  }

  einfuegen<T extends TabellenName>(tbl: T, felder: Partial<Omit<TabellenTypen[T], "id">>, id?: string): string {
    return this.transaktion((tx) => tx.einfuegen(tbl, felder, id));
  }
  aendere<T extends TabellenName>(tbl: T, id: string, felder: Partial<Omit<TabellenTypen[T], "id">>): void {
    this.transaktion((tx) => tx.aendere(tbl, id, felder));
  }
  setze<T extends TabellenName>(tbl: T, id: string, felder: Partial<Omit<TabellenTypen[T], "id">>): void {
    this.transaktion((tx) => tx.setze(tbl, id, felder));
  }
  loesche(tbl: TabellenName, id: string): void {
    this.transaktion((tx) => tx.loesche(tbl, id));
  }
  stelleWiederHer(tbl: TabellenName, id: string): void {
    this.transaktion((tx) => tx.stelleWiederHer(tbl, id));
  }

  private uebernehme(tx: Transaktion, quelle: StoreEreignis["quelle"]): void {
    for (const a of tx.arbeit.values()) {
      if (a.neu && Object.keys(a.f).length === 0) throw new ValidierungsFehler(a.row.tbl, a.row.id, ["Neue Zeile ohne Felder"]);
    }
    const posten = [...tx.arbeit.values()].filter((a) => Object.keys(a.f).length > 0);
    // 1. Alles validieren, bevor etwas übernommen wird.
    for (const a of posten) {
      if (a.roh) continue;
      const geschrieben = Object.keys(a.f);
      let fehler = pruefeZeile(a.row.tbl, a.row.id, a.row.data);
      if (!a.neu) {
        // Bestehende Zeilen (evtl. unvollständig durch Teil-Sync): nur Fehler an geschriebenen Feldern melden.
        fehler = fehler.filter((f) => !f.startsWith("/") || geschrieben.some((g) => f.startsWith(`/${g}:`) || f.startsWith(`/${g}/`)));
      }
      if (fehler.length) throw new ValidierungsFehler(a.row.tbl, a.row.id, fehler);
    }
    if (posten.length === 0) return;
    // 2. Übernehmen.
    const batch: CommitBatch = { rows: [], oplogNeu: [] };
    const geaendert: StoreEreignis["geaendert"] = [];
    for (const a of posten) {
      const r = a.row;
      r.v = Math.max(r.v, this.userSchema);
      r.seq = ++this.seqZaehler;
      this.ablegen(r);
      batch.rows.push(r);
      const eintrag: OplogEintrag = { seq: ++this.oplogSeq, change: { tbl: r.tbl, id: r.id, f: a.f, v: r.v }, erstellt: this.jetztFn() };
      this.oplog.push(eintrag);
      batch.oplogNeu.push(eintrag);
      geaendert.push({ tbl: r.tbl, id: r.id });
    }
    this.einreihen(batch);
    this.melde({ quelle, geaendert });
  }

  // ---- Oplog / Sync-Anschluss ----------------------------------------------------------------------------
  /** Noch nicht bestätigte lokale Änderungen, zeilenweise zusammengefasst, für `POST /sync`. */
  ausstehendeAenderungen(limit = 2000): { changes: Change[]; bisSeq: number } {
    const teil = this.oplog.slice(0, limit);
    return { changes: fasseZusammen(teil.map((e) => e.change)), bisSeq: teil.length ? teil[teil.length - 1]!.seq : 0 };
  }

  /** Alle Zeilen im Speicher (auch gelöschte): so groß ist ein vollständig verdichteter Oplog höchstens. */
  get zeilenZahl(): number {
    let n = 0;
    for (const t of this.tabellen.values()) n += t.size;
    return n;
  }

  get oplogLaenge(): number {
    return this.oplog.length;
  }

  /**
   * Fasst den Oplog je Zeile zusammen (Feld-LWW, wie vor dem Senden) und begrenzt so sein Wachstum ohne Sync:
   * höchstens ein Eintrag je Zeile. Die zusammengefassten Einträge erhalten neue `seq` (> alle alten), die alten werden
   * über `oplogBis` entfernt. Ein parallel laufender Sync bestätigt nur bis zu seiner `bisSeq`; neue Einträge bleiben stehen
   * und werden idempotent erneut gesendet. Gibt die Zahl eingesparter Einträge zurück.
   */
  verdichteOplog(): number {
    const vorher = this.oplog.length;
    if (vorher < 2) return 0;
    const fasst = fasseZusammen(this.oplog.map((e) => e.change));
    if (fasst.length >= vorher) return 0;
    const bis = this.oplog[this.oplog.length - 1]!.seq;
    const jetzt = this.jetztFn();
    const neu: OplogEintrag[] = fasst.map((change) => ({ seq: ++this.oplogSeq, change, erstellt: jetzt }));
    this.oplog = neu;
    this.einreihen({ rows: [], oplogNeu: neu, oplogBis: bis });
    return vorher - neu.length;
  }

  /** Bestätigt gesendete Änderungen (erst nach erfolgreicher Serverantwort aufrufen). */
  bestaetigeOplog(bisSeq: number): void {
    this.oplog = this.oplog.filter((e) => e.seq > bisSeq);
    this.einreihen({ rows: [], oplogNeu: [], oplogBis: bisSeq });
  }

  /**
   * Mischt Änderungen anderer Geräte/des Servers (Feld-LWW). Idempotent und reihenfolgeunabhängig.
   * Ungültige oder zu weit in der Zukunft liegende Änderungen werden abgelehnt (Uhr-Schutz, 24 h).
   */
  wendeRemoteAn(changes: readonly unknown[], quelle: StoreEreignis["quelle"] = "sync", alsLokal = false): RemoteErgebnis {
    const erg: RemoteErgebnis = { angewendet: 0, unveraendert: 0, abgelehnt: [], maxSeq: null };
    const geaendert = new Map<string, Row>();
    const lokal: Change[] = [];
    const jetzt = this.uhr.zeit();
    changes.forEach((c, i) => {
      const grund = pruefeChangeForm(c, istHlc);
      if (grund) return void erg.abgelehnt.push({ i, grund });
      const ch = c as Change;
      for (const [, h] of Object.values(ch.f)) {
        if (!hlcPlausibel(h, jetzt, MAX_ZUKUNFT_MS)) return void erg.abgelehnt.push({ i, grund: "HLC liegt mehr als 24 h in der Zukunft" });
      }
      if (typeof ch.seq === "number") erg.maxSeq = Math.max(erg.maxSeq ?? 0, ch.seq);
      const key = schluessel(ch.tbl, ch.id);
      const vorher = this.rohZeile(ch.tbl, ch.id);
      const arbeit = geaendert.get(key) ?? (vorher ? kopiere(vorher) : neueZeile(ch.tbl, ch.id, ch.v ?? this.userSchema));
      const n = mergeChange(arbeit, ch);
      for (const [, h] of Object.values(ch.f)) this.uhr.beobachte(h);
      if (n > 0) {
        geaendert.set(key, arbeit);
        erg.angewendet++;
        if (alsLokal && !tabellenDef(ch.tbl)?.nurServer) lokal.push(ch);
      } else erg.unveraendert++;
    });
    if (geaendert.size > 0) {
      const batch: CommitBatch = { rows: [], oplogNeu: [] };
      const liste: StoreEreignis["geaendert"] = [];
      for (const r of geaendert.values()) {
        r.seq = ++this.seqZaehler;
        this.ablegen(r);
        batch.rows.push(r);
        liste.push({ tbl: r.tbl, id: r.id });
      }
      // Import: wie eine lokale Änderung in den Oplog, damit sie den Server erreicht (Merge dort idempotent).
      for (const ch of lokal) {
        const eintrag: OplogEintrag = { seq: ++this.oplogSeq, change: { tbl: ch.tbl, id: ch.id, f: ch.f, v: ch.v ?? this.userSchema }, erstellt: this.jetztFn() };
        this.oplog.push(eintrag);
        batch.oplogNeu.push(eintrag);
      }
      this.einreihen(batch);
      // A3.2 (WP7): Migration empfangener Altzeilen, bevor Abonnenten (UI) benachrichtigt werden.
      this.nachRemote?.(liste);
      this.melde({ quelle, geaendert: liste });
    }
    return erg;
  }

  /**
   * Haken, der nach jedem `wendeRemoteAn` mit geänderten Zeilen läuft – nach dem Speichern, vor der Benachrichtigung der
   * Abonnenten (A3.2: der Sync-Client migriert hier Zeilen mit `v` < `userSchema`). Höchstens ein Haken.
   */
  setzeNachRemoteHaken(fn: ((geaendert: StoreEreignis["geaendert"]) => void) | undefined): void {
    this.nachRemote = fn;
  }

  /**
   * A3.1 (WP7): Uhr nach einer Serverantwort korrigieren. Setzt den Offset; liegt die Uhr schon über dem, was der Server
   * akzeptiert (Serverzeit + 24 h), wird sie auf die höchste noch gültige bekannte HLC zurückgesetzt.
   */
  korrigiereUhr(offsetMs: number, serverZeitMs: number): void {
    this.uhr.setzeOffset(offsetMs);
    const grenze = serverZeitMs + MAX_ZUKUNFT_MS;
    const letzte = this.uhr.letzte;
    if (letzte === null || parseHlc(letzte).ms <= grenze) return;
    let beste: string | null = null;
    const pruefe = (h: unknown): void => {
      if (istHlc(h) && parseHlc(h).ms <= grenze && (beste === null || h > beste)) beste = h;
    };
    for (const m of this.tabellen.values()) for (const r of m.values()) for (const h of Object.values(r.hlc)) pruefe(h);
    for (const e of this.oplog) for (const [, h] of Object.values(e.change.f)) pruefe(h);
    this.uhr.zuruecksetzen(beste);
  }

  /**
   * A3.1 (WP7): Stempelt Felder neu, deren Änderung der Server wegen einer unplausiblen HLC abgelehnt hat (neue HLC im Zeilen-
   * `hlc` und neuer Oplog-Eintrag). Nur Felder, die noch genau die abgelehnte HLC tragen (sonst gibt es schon eine neuere
   * Änderung mit eigenem Oplog-Eintrag). Gibt die Anzahl neu gestempelter Felder zurück.
   */
  stempleNeu(tbl: string, id: string, felder: readonly { feld: string; hlc: string }[]): number {
    const alt = this.rohZeile(tbl, id);
    if (!alt) return 0;
    const r = kopiere(alt);
    const f: Record<string, [Json, string]> = {};
    for (const { feld, hlc } of felder) {
      if (r.hlc[feld] !== hlc || !Object.hasOwn(r.data, feld)) continue;
      const neu = this.uhr.tick();
      r.hlc[feld] = neu;
      f[feld] = [JSON.parse(JSON.stringify(r.data[feld])) as Json, neu];
    }
    const n = Object.keys(f).length;
    if (n === 0) return 0;
    r.seq = ++this.seqZaehler;
    this.ablegen(r);
    const eintrag: OplogEintrag = { seq: ++this.oplogSeq, change: { tbl, id, f, v: r.v }, erstellt: this.jetztFn() };
    this.oplog.push(eintrag);
    this.einreihen({ rows: [r], oplogNeu: [eintrag] });
    return n;
  }

  /** Mischt die vom Hintergrund-Worker abgelegte Inbox (Kotlin legt `changes` unverändert ab). */
  mergeInbox(): RemoteErgebnis {
    const gesamt: RemoteErgebnis = { angewendet: 0, unveraendert: 0, abgelehnt: [], maxSeq: null };
    if (this.inbox.length === 0) return gesamt;
    let bis = 0;
    for (const e of this.inbox) {
      bis = Math.max(bis, e.seq);
      let nutzlast: unknown;
      try {
        nutzlast = JSON.parse(e.payload);
      } catch {
        gesamt.abgelehnt.push({ i: e.seq, grund: "Inbox-Payload kein JSON" });
        continue;
      }
      const liste = Array.isArray(nutzlast) ? nutzlast : (nutzlast as { changes?: unknown } | null)?.changes;
      if (!Array.isArray(liste)) {
        gesamt.abgelehnt.push({ i: e.seq, grund: "Inbox-Payload ohne changes" });
        continue;
      }
      const r = this.wendeRemoteAn(liste);
      gesamt.angewendet += r.angewendet;
      gesamt.unveraendert += r.unveraendert;
      gesamt.abgelehnt.push(...r.abgelehnt);
    }
    this.inbox = [];
    this.einreihen({ rows: [], oplogNeu: [], inboxBis: bis });
    return gesamt;
  }

  /**
   * Rücksprung (sync.md §2, `verwerfen`): verwirft den gesamten lokalen Stand – alle Zeilen, ungesendete Änderungen (Oplog) und
   * die Inbox des Hintergrund-Workers. `sicherung` (Export des bisherigen Stands) und `kv` (z. B. der neue Sync-Zustand) gehen in
   * dieselbe Transaktion: Es wird nie ohne Sicherung verworfen und nie der Sync-Zustand ohne das Verwerfen geändert.
   * Die Uhr läuft weiter (HLCs bleiben monoton). Gibt die Zahl verworfener Zeilen zurück.
   */
  verwerfeAlles(o: { sicherung?: LokaleSicherung; kv?: Record<string, string> } = {}): number {
    const geaendert: StoreEreignis["geaendert"] = [];
    for (const [tbl, m] of this.tabellen) for (const id of m.keys()) geaendert.push({ tbl, id });
    this.tabellen.clear();
    this.indizes.clear();
    this.oplog = [];
    this.inbox = [];
    this.einreihen({ rows: [], oplogNeu: [], leeren: o.sicherung ? { sicherung: o.sicherung } : {}, ...(o.kv ? { kv: { ...o.kv } } : {}) });
    if (geaendert.length) this.melde({ quelle: "sync", geaendert });
    return geaendert.length;
  }

  /** Lokale Sicherungen des Adapters (neueste zuerst); ohne dauerhaften Speicher leer. */
  async lokaleSicherungen(): Promise<{ name: string; groesse: number }[]> {
    if (!this.adapter?.lokaleSicherungen) return [];
    await this.flush();
    return this.adapter.lokaleSicherungen();
  }

  async lokaleSicherungLesen(name: string): Promise<string | undefined> {
    if (!this.adapter?.lokaleSicherungLesen) return undefined;
    await this.flush();
    return this.adapter.lokaleSicherungLesen(name);
  }

  // ---- Export / Vergleich --------------------------------------------------------------------------------
  /** Vollständige Zeilen (Sicherung `GET /export`). */
  exportiere(): Row[] {
    const aus: Row[] = [];
    for (const t of [...this.tabellen.keys()].sort()) for (const id of [...this.tabellen.get(t)!.keys()].sort()) aus.push(kopiere(this.tabellen.get(t)!.get(id)!));
    return aus;
  }

  /** Import = Merge (Feld-LWW), nie Überschreiben. Geänderte Felder gehen zusätzlich in den Oplog (Sync zum Server). */
  importiere(rows: readonly Row[]): RemoteErgebnis {
    return this.wendeRemoteAn(rows.map(rowToChange), "sync", true);
  }

  /** Stand ohne lokale Zähler – zwei Replikate sind konvergiert, wenn ihre Snapshots gleich sind. */
  snapshot(): { tbl: string; id: string; data: Record<string, Json>; hlc: Record<string, string> }[] {
    return this.exportiere().map((r) => ({ tbl: r.tbl, id: r.id, data: r.data, hlc: r.hlc }));
  }

  /** Hebt nur die Zeilenversion an (Migration ohne Feldänderung); kein Oplog, da jedes Gerät selbst migriert. */
  hebeVersionAn(tbl: string, id: string): void {
    const alt = this.rohZeile(tbl, id);
    if (!alt || alt.v >= this.userSchema) return;
    const r = kopiere(alt);
    r.v = this.userSchema;
    r.seq = ++this.seqZaehler;
    this.ablegen(r);
    this.einreihen({ rows: [r], oplogNeu: [] });
    this.melde({ quelle: "migration", geaendert: [{ tbl, id }] });
  }

  /** Zeilen mit Schemaversion < `v` (für Migrationen). */
  zeilenUnterVersion(v: number): Row[] {
    const aus: Row[] = [];
    for (const m of this.tabellen.values()) for (const r of m.values()) if (r.v < v) aus.push(r);
    return aus;
  }

  // ---- Ereignisse / Persistenz ---------------------------------------------------------------------------
  abonniere(fn: (e: StoreEreignis) => void): () => void {
    this.abonnenten.add(fn);
    return () => void this.abonnenten.delete(fn);
  }

  /** Wartet, bis alle Commits geschrieben sind; wirft, wenn der Adapter weiter scheitert (Wiederholung beim nächsten Aufruf). */
  flush(): Promise<void> {
    if (!this.adapter) return Promise.resolve();
    const p = this.kette.then(() => this.leere());
    this.kette = p.catch(() => undefined);
    return p;
  }

  get persistenzFehler(): Error | null {
    return this.letzterFehlerWert;
  }

  get ausstehendeCommits(): number {
    return this.warteschlange.length;
  }

  private async leere(): Promise<void> {
    while (this.warteschlange.length > 0) {
      this.gibAb();
      const fehler = await this.unterwegs[0]!;
      if (fehler) {
        // Ab dem fehlgeschlagenen Commit alles in der Schlange behalten und später in Reihenfolge wiederholen (sonst
        // überschriebe die Wiederholung neuere Zeilen mit älteren). Erst alle laufenden abwarten.
        for (let i = 0; i < this.unterwegs.length; i++) await this.unterwegs[i];
        this.unterwegs = [];
        this.letzterFehlerWert = fehler;
        throw fehler;
      }
      this.unterwegs.shift();
      this.warteschlange.shift();
      this.letzterFehlerWert = null;
    }
  }

  /** Übergibt wartende Commits an den Adapter: einen nach dem anderen oder – wenn er das zulässt – alle sofort. */
  private gibAb(): void {
    const bis = this.adapter!.ueberlappend ? this.warteschlange.length : Math.min(1, this.warteschlange.length);
    while (this.unterwegs.length < bis) {
      const batch = this.warteschlange[this.unterwegs.length]!;
      let lauf: Promise<void>;
      try {
        lauf = this.adapter!.commit(batch);
      } catch (e) {
        lauf = Promise.reject(e);
      }
      this.unterwegs.push(lauf.then(() => null, (e: unknown) => (e instanceof Error ? e : new Error(String(e)))));
    }
  }

  private einreihen(batch: CommitBatch): void {
    if (!this.adapter) return;
    const h = this.uhr.letzte;
    batch.kv = { ...(batch.kv ?? {}), ...(h ? { hlc: h } : {}) };
    this.warteschlange.push(batch);
    if (this.adapter.ueberlappend) this.gibAb();
    this.flush().catch((e: unknown) => this.beiFehler?.(e instanceof Error ? e : new Error(String(e))));
  }

  private melde(e: StoreEreignis): void {
    for (const fn of [...this.abonnenten]) fn(e);
  }

  private tabelle(tbl: string): Map<string, Row> {
    let t = this.tabellen.get(tbl);
    if (!t) {
      t = new Map();
      this.tabellen.set(tbl, t);
    }
    return t;
  }

  /** Größte bekannte HLC-Zeit (für Diagnose). */
  get maxHlcMs(): number {
    const l = this.uhr.letzte;
    return l ? parseHlc(l).ms : 0;
  }
}
