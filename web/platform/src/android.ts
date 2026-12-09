import type { PlatformAdapter } from "./adapter.ts";
import { createAndroidPausenTimer } from "./pausentimer.ts";

/**
 * Brücke zur Kotlin-Hülle. Die Hülle registriert per WebViewCompat.addWebMessageListener ein Objekt
 * `fitnessBridge` (nur für den Ursprung https://appassets.androidplatform.net). Nachrichten sind JSON-RPC-artig:
 * Anfrage {id, method, params}, Antwort {id, result} | {id, error}. Der HA-Token ist nie im JS.
 */
interface BridgeObject {
  postMessage(nachricht: string): void;
  onmessage: ((ereignis: { data: string }) => void) | null;
}

interface RpcAntwort {
  id: number;
  result?: unknown;
  error?: string;
}

export function androidBridge(): BridgeObject | undefined {
  const b = (globalThis as { fitnessBridge?: BridgeObject }).fitnessBridge;
  return b ?? undefined;
}

export function createAndroidAdapter(bridge: BridgeObject, timeoutMs = 5000): PlatformAdapter {
  let naechsteId = 1;
  const offen = new Map<number, { ok: (v: unknown) => void; fehler: (e: Error) => void }>();
  bridge.onmessage = (ereignis) => {
    const antwort = JSON.parse(ereignis.data) as RpcAntwort;
    const wartend = offen.get(antwort.id);
    if (!wartend) return;
    offen.delete(antwort.id);
    if (antwort.error !== undefined) wartend.fehler(new Error(antwort.error));
    else wartend.ok(antwort.result);
  };
  function aufruf(method: string, params: unknown = {}): Promise<unknown> {
    const id = naechsteId++;
    return new Promise((ok, fehler) => {
      const uhr = setTimeout(() => {
        offen.delete(id);
        fehler(new Error(`Brücke: Zeitüberschreitung bei ${method}`));
      }, timeoutMs);
      offen.set(id, {
        ok: (v) => { clearTimeout(uhr); ok(v); },
        fehler: (e) => { clearTimeout(uhr); fehler(e); },
      });
      bridge.postMessage(JSON.stringify({ id, method, params }));
    });
  }
  return { name: "android", ping: async () => String(await aufruf("ping")), pausenTimer: createAndroidPausenTimer(aufruf) };
}
