/** Persistenter Zustand des Sync-Clients (Cursor, Epoche, Uhr-Offset, abgelehnte Änderungen) in `kv`. */
import type { PersistenceAdapter } from "../adapter/persistence.ts";
import type { Abgelehnte, RueckspruchInfo } from "./typen.ts";

export interface SyncKv {
  lies(schluessel: string): Promise<string | undefined>;
  schreibe(schluessel: string, wert: string): Promise<void>;
}

export interface SyncZustand {
  cursor: number;
  epoch: string | null;
  offsetMs: number;
  registriert: boolean;
  /** Nach Server-Reset: alle Zeilen müssen erneut gesendet werden. */
  repushOffen: boolean;
  /** Vom Hintergrund-Worker gesetzt: Server verlangt Verwerfen (Rücksprung); der Worker sendet bis dahin nichts. */
  verwerfenOffen: boolean;
  /** Hinweis nach erfolgtem Rücksprung (UI). */
  rueckspruch: RueckspruchInfo | null;
  abgelehnt: Abgelehnte[];
}

export const KV_ZUSTAND = "sync_state";
/** Gleicher Schlüssel wie der Kotlin-Hintergrund-Worker (sync.md, Hintergrund-Worker). */
export const KV_CURSOR = "sync_cursor";
export const MAX_ABGELEHNTE = 200;

export function leererZustand(): SyncZustand {
  return { cursor: 0, epoch: null, offsetMs: 0, registriert: false, repushOffen: false, verwerfenOffen: false, rueckspruch: null, abgelehnt: [] };
}

export async function ladeZustand(kv: SyncKv): Promise<SyncZustand> {
  const z = leererZustand();
  const roh = await kv.lies(KV_ZUSTAND);
  if (roh) {
    try {
      const j = JSON.parse(roh) as Partial<SyncZustand>;
      if (typeof j.epoch === "string") z.epoch = j.epoch;
      if (typeof j.offsetMs === "number" && Number.isFinite(j.offsetMs)) z.offsetMs = j.offsetMs;
      if (j.registriert === true) z.registriert = true;
      if (j.repushOffen === true) z.repushOffen = true;
      if (j.verwerfenOffen === true) z.verwerfenOffen = true;
      const r = j.rueckspruch;
      if (r && typeof r === "object" && typeof r.am === "number") {
        z.rueckspruch = {
          am: r.am, sicherung: typeof r.sicherung === "string" ? r.sicherung : null, standS: typeof r.standS === "number" ? r.standS : null,
          zeilen: typeof r.zeilen === "number" ? r.zeilen : 0, ungesendet: typeof r.ungesendet === "number" ? r.ungesendet : 0,
        };
      }
      if (Array.isArray(j.abgelehnt)) z.abgelehnt = j.abgelehnt.filter((a) => a && typeof a.tbl === "string" && typeof a.id === "string").slice(-MAX_ABGELEHNTE);
    } catch {
      // kaputter Zustand → Standard; Cursor 0 holt alles erneut (idempotent)
    }
  }
  const c = Number(await kv.lies(KV_CURSOR));
  if (Number.isInteger(c) && c >= 0) z.cursor = c;
  return z;
}

/** Zustand als kv-Einträge (gleiches Format wie `speichereZustand`; für atomare Commits zusammen mit dem Verwerfen). */
export function zustandAlsKv(z: SyncZustand): Record<string, string> {
  return {
    [KV_ZUSTAND]: JSON.stringify({
      epoch: z.epoch, offsetMs: z.offsetMs, registriert: z.registriert, repushOffen: z.repushOffen, abgelehnt: z.abgelehnt,
      ...(z.verwerfenOffen ? { verwerfenOffen: true } : {}), ...(z.rueckspruch ? { rueckspruch: z.rueckspruch } : {}),
    }),
    [KV_CURSOR]: String(z.cursor),
  };
}

export async function speichereZustand(kv: SyncKv, z: SyncZustand): Promise<void> {
  const e = zustandAlsKv(z);
  await kv.schreibe(KV_ZUSTAND, e[KV_ZUSTAND]!);
  await kv.schreibe(KV_CURSOR, e[KV_CURSOR]!);
}

/** Nur Arbeitsspeicher (Web-Oberfläche im Add-on, Tests). */
export function kvImSpeicher(start: Record<string, string> = {}): SyncKv & { daten: Map<string, string> } {
  const daten = new Map(Object.entries(start));
  return {
    daten,
    lies: (k) => Promise.resolve(daten.get(k)),
    schreibe: (k, v) => {
      daten.set(k, v);
      return Promise.resolve();
    },
  };
}

/** `kv` einer Persistenz (SQLite-Hülle): einmal laden, Schreiben über `commit`. */
export function kvVonPersistenz(adapter: PersistenceAdapter): SyncKv {
  let cache: Promise<Record<string, string>> | undefined;
  const lade = (): Promise<Record<string, string>> => (cache ??= adapter.laden().then((z) => ({ ...z.kv })));
  return {
    lies: async (k) => (await lade())[k],
    schreibe: async (k, v) => {
      const c = await lade();
      await adapter.commit({ rows: [], oplogNeu: [], kv: { [k]: v } });
      c[k] = v;
    },
  };
}
