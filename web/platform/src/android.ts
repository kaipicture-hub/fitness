import type { PlatformAdapter } from "./adapter.ts";
import { createAndroidHuelle } from "./android-huelle.ts";
import type { BrueckenEreignisse, BrueckenMethoden } from "./bruecke-typen.ts";
import { createAndroidPausenTimer } from "./pausentimer.ts";

/**
 * Brücke zur Kotlin-Hülle. Die Hülle registriert per WebViewCompat.addWebMessageListener ein Objekt
 * `fitnessBridge` (nur für den Ursprung https://appassets.androidplatform.net). Nachrichten sind JSON-RPC-artig:
 * Anfrage {id, method, params}, Antwort {id, result} | {id, error: "Text"}; Ereignis der Hülle: {event, data} (ohne id).
 * Der HA-Token ist nie im JS. Vertrag mit Kotlin: `bruecke-typen.ts` (Methoden/Ereignisse) und `schema/vertrag/bruecke.json`.
 */
export interface BridgeObject {
  postMessage(nachricht: string): void;
  onmessage: ((ereignis: { data: string }) => void) | null;
}

interface RpcAntwort {
  id?: number;
  result?: unknown;
  error?: string;
  event?: string;
  data?: unknown;
}

export function androidBridge(): BridgeObject | undefined {
  const b = (globalThis as { fitnessBridge?: BridgeObject }).fitnessBridge;
  return b ?? undefined;
}

/** Zeitlimits je Methode (ms); Dialoge (Dateiauswahl, Berechtigung, Foto) warten auf den Menschen. Standard: `timeoutMs`. */
const ZEITLIMIT_MS: Readonly<Record<string, number>> = {
  "netz.anfrage": 90_000,
  "persistenz.seite": 60_000,
  "persistenz.commit": 120_000,
  "persistenz.sicherungLesen": 60_000,
  "foto.speichere": 60_000,
  "foto.lade": 30_000,
  "ha.loginToken": 60_000,
  "ha.slugs": 60_000,
  "ha.abmelden": 60_000,
  "datei.exportiere": 600_000,
  "datei.importiere": 600_000,
  "foto.waehle": 600_000,
  "huelle.benachrichtigungen": 600_000,
};

export type RohAufruf = (method: string, params?: unknown) => Promise<unknown>;
export type Aufruf = <K extends keyof BrueckenMethoden>(methode: K, ...params: ParamListe<K>) => Promise<BrueckenMethoden[K]["result"]>;
type ParamListe<K extends keyof BrueckenMethoden> = BrueckenMethoden[K]["params"] extends undefined ? [params?: undefined] : [params: BrueckenMethoden[K]["params"]];
export type EreignisHoerer = <E extends keyof BrueckenEreignisse>(name: E, f: (daten: BrueckenEreignisse[E]) => void) => () => void;

/** Rohe Brücke: ids, Zeitüberschreitung, Ereignisse. Eine fehlerhafte Nachricht der Gegenseite bricht nie die Verarbeitung. */
export function createBruecke(bridge: BridgeObject, timeoutMs = 5000): { roh: RohAufruf; aufruf: Aufruf; beiEreignis: EreignisHoerer } {
  let naechsteId = 1;
  const offen = new Map<number, { ok: (v: unknown) => void; fehler: (e: Error) => void }>();
  const hoerer = new Map<string, Set<(daten: unknown) => void>>();
  bridge.onmessage = (ereignis) => {
    let a: RpcAntwort;
    try {
      a = JSON.parse(ereignis.data) as RpcAntwort;
    } catch {
      return;
    }
    if (typeof a !== "object" || a === null) return;
    if (typeof a.event === "string") {
      for (const f of [...(hoerer.get(a.event) ?? [])]) {
        try {
          f(a.data);
        } catch {
          /* ein fehlerhafter Hörer darf die anderen nicht stören */
        }
      }
      return;
    }
    if (typeof a.id !== "number") return;
    const wartend = offen.get(a.id);
    if (!wartend) return;
    offen.delete(a.id);
    if (a.error !== undefined) wartend.fehler(new Error(a.error));
    else wartend.ok(a.result);
  };
  const roh: RohAufruf = (method, params = {}) => {
    const id = naechsteId++;
    return new Promise((ok, fehler) => {
      const uhr = setTimeout(() => {
        offen.delete(id);
        fehler(new Error(`Brücke: Zeitüberschreitung bei ${method}`));
      }, ZEITLIMIT_MS[method] ?? timeoutMs);
      offen.set(id, {
        ok: (v) => { clearTimeout(uhr); ok(v); },
        fehler: (e) => { clearTimeout(uhr); fehler(e); },
      });
      try {
        bridge.postMessage(JSON.stringify({ id, method, params }));
      } catch (e) {
        offen.delete(id);
        clearTimeout(uhr);
        fehler(e instanceof Error ? e : new Error(String(e)));
      }
    });
  };
  const aufruf = ((methode: string, params?: unknown) => roh(methode, params ?? {})) as Aufruf;
  const beiEreignis: EreignisHoerer = (name, f) => {
    const menge = hoerer.get(name) ?? new Set<(d: unknown) => void>();
    hoerer.set(name, menge);
    menge.add(f as (d: unknown) => void);
    return () => void menge.delete(f as (d: unknown) => void);
  };
  return { roh, aufruf, beiEreignis };
}

export function createAndroidAdapter(bridge: BridgeObject, timeoutMs = 5000): PlatformAdapter {
  const b = createBruecke(bridge, timeoutMs);
  return {
    name: "android",
    ping: async () => String(await b.roh("ping")),
    pausenTimer: createAndroidPausenTimer(b.roh),
    huelle: createAndroidHuelle(b.aufruf, b.beiEreignis),
  };
}
