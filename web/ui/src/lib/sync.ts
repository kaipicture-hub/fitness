// Sync-Anbindung der UI (WP10f): hält den SyncClient (WP7), den die Hülle setzt. Im Web-Build ohne Home Assistant gibt es keinen Client:
// die Seite „Sync“ zeigt dann „nicht eingerichtet“. Die Einrichtung (Ingress/Geräteschlüssel) erfolgt in der Android-App (WP11),
// dort ruft die Hülle `setzeSyncKlient` auf. Nichts verlässt das Gerät, solange kein Client gesetzt ist.
import { sync } from "@fitness/core";
import { appStore } from "./app.ts";

export type SyncClient = sync.SyncClient;
let klient: SyncClient | null = null;
const hoerer = new Set<() => void>();

export const syncKlient = (): SyncClient | null => klient;
export function setzeSyncKlient(k: SyncClient | null): void {
  klient = k;
  for (const h of [...hoerer]) h();
}
/** Meldet das Setzen/Entfernen des Clients (z. B. wenn die Hülle ihn nach dem Start anbindet). */
export function beiSyncKlient(f: () => void): () => void {
  hoerer.add(f);
  return () => hoerer.delete(f);
}

/** Nur Entwicklungs-/Galerie-Build (Prüfskripte): Client mit Fake-Transport. Wird im Release-Bundle entfernt. */
export type TestModus = "ok" | "offline" | "fehler" | "abgelehnt" | "auth";
export function installiereTestSync(modus: TestModus): SyncClient {
  let anfragen = 0;
  const transport: sync.Transport = {
    anfrage: async (methode, pfad) => {
      anfragen++;
      if (modus === "offline") throw new sync.TransportFehler("netz", "offline");
      if (pfad === "/api/v1/devices") return { status: modus === "auth" ? 403 : 200, json: { ok: true } };
      if (modus === "auth") return { status: 403, json: { code: "kein_besitzer" } };
      if (modus === "fehler") return { status: 400, json: { code: "ungueltig" } };
      if (pfad === "/api/v1/info") return { status: 200, json: { api: 1 } };
      const rejected = modus === "abgelehnt" ? [{ i: 0, tbl: "settings", id: "wochenziel", feld: "wert", code: "schema", grund: "Wert außerhalb des erlaubten Bereichs" }] : [];
      return { status: 200, json: { applied: 0, rejected, cursor: anfragen, has_more: false, changes: [], server_time_ms: Date.now(), epoch: "test" } };
    },
  };
  const k = new sync.SyncClient({
    store: appStore(), transport, kv: sync.kvImSpeicher(), geraet: { id: "web-test", name: "Web (Test)", plattform: "web", appVersion: "0.0.0" },
    warte: async () => undefined,
  });
  setzeSyncKlient(k);
  return k;
}
