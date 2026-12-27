// Sync der Web-Oberfläche im Add-on (sync.md §5, Nutzerentscheidung 2026-12-25: Zwischenspeicher in IndexedDB).
// Derselbe SyncClient wie in der Android-Hülle, Transport = Ingress relativ zur Seiten-URL. Die Anmeldung trägt die HA-Ingress-
// Sitzung (Cookie); den Besitzer erkennt der Add-on-Server an X-Remote-User-*. Kein Geräteschlüssel, kein Token im Browser.
// Ohne Add-on (Entwicklung, Galerie, Prüfskripte) passiert nichts: nur der Add-on-Server setzt die Marke in index.html.
import { createUuidv7, sync, type PersistenceAdapter } from "@fitness/core";
import { appStore } from "./app.ts";
import { setzeSyncKlient } from "./sync.ts";
import { loeschungVorgemerkt } from "./loeschen.ts";

export const KV_GERAET = "device_id";
export const GERAET_NAME = "Browser (HA)";
const APP_VERSION = "1.0.0";
const ENTPRELL_MS = 5_000; // wie die Android-App
const INTERVALL_MS = 120_000;
/** Größter Body, den Browser mit `keepalive` (Seite wird verlassen) sicher annehmen: 64 KiB. */
const KEEPALIVE_MAX = 60_000;

export const imAddon = (): boolean => document.querySelector('meta[name="fitness-addon"]') !== null;

let geraetId: string | null = null;
/** Geräte-ID dieses Browsers, sobald der Sync läuft. */
export const eigeneGeraetId = (): string | null => geraetId;

export interface WebGeraet {
  geraetId: string;
  /** Derselbe Speicher; der schon gelesene Bestand wird nicht ein zweites Mal geladen. */
  adapter: PersistenceAdapter;
  kv: sync.SyncKv;
}

/** Eigene, dauerhafte Geräte-ID dieses Browsers (UUIDv7 in IndexedDB) – muss vor dem Öffnen des Stores feststehen. */
export async function bereiteWebGeraet(adapter: PersistenceAdapter): Promise<WebGeraet> {
  const stand = await adapter.laden();
  const werte: Record<string, string> = { ...stand.kv };
  const schreibe = async (k: string, v: string): Promise<void> => {
    await adapter.commit({ rows: [], oplogNeu: [], kv: { [k]: v } });
    werte[k] = v;
  };
  if (!werte[KV_GERAET]) {
    const id = createUuidv7()();
    await schreibe(KV_GERAET, id);
    stand.kv = { ...stand.kv, [KV_GERAET]: id };
  }
  let vorrat: typeof stand | null = stand;
  return {
    geraetId: werte[KV_GERAET]!,
    adapter: {
      ...adapter,
      laden: () => {
        const s = vorrat;
        vorrat = null;
        return s ? Promise.resolve(s) : adapter.laden();
      },
    },
    kv: { lies: (k) => Promise.resolve(werte[k]), schreibe },
  };
}

/** Beim Verlassen der Seite darf die Anfrage weiterlaufen (`keepalive`), solange sie klein genug ist. */
const holen: typeof fetch = (url, init) => {
  const klein = typeof init?.body !== "string" || new TextEncoder().encode(init.body).length < KEEPALIVE_MAX;
  return fetch(url, { ...init, keepalive: document.visibilityState === "hidden" && klein });
};

/** Client anbinden und Zeitpunkte wie Android: Start, nach Änderungen (gedrosselt), periodisch solange sichtbar, beim Verlassen. */
export function starteWebSync(g: WebGeraet): sync.SyncClient {
  geraetId = g.geraetId;
  const k = new sync.SyncClient({
    store: appStore(),
    transport: sync.erzeugeIngressTransport({ basis: sync.ingressBasisAus(location.href), fetchFn: holen }),
    kv: g.kv,
    geraet: { id: g.geraetId, name: GERAET_NAME, plattform: "web", appVersion: APP_VERSION },
  });
  setzeSyncKlient(k);
  k.starteAutomatik({ entprellMs: ENTPRELL_MS, intervallMs: null }); // inkl. Lauf beim Start

  const sichtbar = (): boolean => document.visibilityState === "visible";
  window.setInterval(() => { if (sichtbar()) k.planeSync(0); }, INTERVALL_MS);
  const verlassen = (): void => { if (!loeschungVorgemerkt() && k.getStatus().ausstehend > 0) void k.sync(); };
  document.addEventListener("visibilitychange", () => { if (sichtbar()) k.planeSync(0); else verlassen(); });
  window.addEventListener("pagehide", verlassen);
  window.addEventListener("online", () => k.planeSync(0));
  return k;
}
