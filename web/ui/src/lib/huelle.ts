// Anbindung der Android-Hülle (WP11): SQLite-Store, Sync-Client über die Brücke, Foto-Speicher, native Sprachausgabe, Systemleisten.
// Im Browser/Add-on wird nichts davon aufgerufen.
import { sync, USER_SCHEMA } from "@fitness/core";
import type { GeraetInfo, Huelle } from "@fitness/platform";
import { appStore, oeffneAppStore } from "./app.ts";
import { setzeSprecher } from "./coaching.ts";
import { setzeSyncKlient, syncKlient } from "./sync.ts";
import { setzeFotoSpeicher } from "../pages/fortschritt/foto.ts";
import { setzeSpeicherStatus } from "./speicherstatus.ts";

let geraet: GeraetInfo | null = null;

/** Store auf SQLite öffnen. `user_schema`/`device_id` braucht auch der Hintergrund-Worker. Vor jeder Nutzung von `appStore()` aufrufen. */
export async function oeffneHuellenStore(huelle: Huelle): Promise<void> {
  try {
    geraet = await huelle.geraet();
    await huelle.persistenz.commit({ rows: [], oplogNeu: [], kv: { user_schema: String(USER_SCHEMA), device_id: geraet.id } });
    await oeffneAppStore(huelle.persistenz, geraet.id);
  } catch {
    // Arbeitsspeicher-Store: sichtbar melden (Banner in der Shell), nie still weiterlaufen
    setzeSpeicherStatus("nurRam");
  }
}

/** Sync-Client an-/abmelden, je nachdem ob die Hülle einen Zugang hat. */
export async function aktualisiereSync(huelle: Huelle): Promise<void> {
  const s = await huelle.ha.status();
  const eingerichtet = s.modus === "direkt" ? s.direkt : s.angemeldet && s.slug !== null;
  if (!eingerichtet || !geraet) {
    syncKlient()?.stoppeAutomatik();
    setzeSyncKlient(null);
    return;
  }
  if (!syncKlient()) {
    const k = new sync.SyncClient({
      store: appStore(),
      transport: huelle.netz,
      kv: huelle.syncKv,
      geraet: { id: geraet.id, name: geraet.name, plattform: "android", appVersion: geraet.appVersion },
    });
    setzeSyncKlient(k);
    k.starteAutomatik({ entprellMs: 5000, intervallMs: 120_000 });
  }
  await huelle.sync.planen(true);
}

function leistenAnpassen(huelle: Huelle): void {
  const dunkelSystem = window.matchMedia("(prefers-color-scheme: dark)");
  const setze = (): void => {
    const wahl = document.documentElement.dataset["theme"];
    const dunkel = wahl === "dunkel" || (wahl === undefined && dunkelSystem.matches);
    void huelle.setzeThema(dunkel, dunkel ? "#0b1220" : "#f3f4f6").catch(() => undefined);
  };
  new MutationObserver(setze).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  dunkelSystem.addEventListener("change", setze);
  setze();
}

export function verbindeHuelle(huelle: Huelle): void {
  setzeFotoSpeicher(huelle.foto);
  setzeSprecher({ sprich: (text) => void huelle.sprich(text).catch(() => undefined), stopp: () => undefined });
  leistenAnpassen(huelle);
  huelle.beiEreignis("ha.login", (e) => {
    if (e.ok) void aktualisiereSync(huelle).catch(() => undefined);
  });
  // Hintergrund-Worker meldet Rücksprung: gleich hier verwerfen und neu holen (sonst beim nächsten Start)
  huelle.beiEreignis("sync.hintergrund", (e) => {
    if (e.art === "rueckspruch") syncKlient()?.planeSync(0);
  });
  void aktualisiereSync(huelle).catch(() => undefined);
}
