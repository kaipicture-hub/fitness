// Gemeinsamer Teil der Browser-Einstiege für die Sync-E2E-Tests (nur Testcode, per esbuild gebündelt).
// `.js` mit Absicht: nicht Teil der Typprüfung/ESLint des Produktivcodes.
import { sync, positionFuerIndex } from "@fitness/core";
import { oeffneWebPersistenz } from "@fitness/platform";
import { appStore } from "../../../ui/src/lib/app.ts";
import { setzeSyncKlient } from "../../../ui/src/lib/sync.ts";

/** Sync-Client wie in der Hülle (lib/huelle.ts), aber mit HTTP-Ingress-Transport und `kv` in IndexedDB. */
export async function verbinde({ geraetId, basis, seitenGroesse, migrationen }) {
  const kv = sync.kvVonPersistenz(await oeffneWebPersistenz());
  const client = new sync.SyncClient({
    store: appStore(),
    transport: sync.erzeugeIngressTransport({ basis, timeoutMs: 60_000 }),
    kv,
    geraet: { id: geraetId, name: `Gerät ${geraetId}`, plattform: "web", appVersion: "1.0.0-e2e" },
    ...(seitenGroesse ? { seitenGroesse } : {}),
    ...(migrationen ? { migrationen } : {}),
    warte: async () => undefined,
  });
  setzeSyncKlient(client);
  Object.assign(window.E2E, { client, kv, store: appStore() });
  return true;
}

window.E2E = { verbinde, positionFuerIndex, sync };
