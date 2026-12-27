import { baueShell } from "./shell.ts";
import { themeInit } from "./lib/theme.ts";
import { appStore, oeffneAppStore } from "./lib/app.ts";
import { oeffneWebSpeicher } from "./lib/speicher.ts";
import { detectPlatform } from "@fitness/platform";
import { oeffneHuellenStore, verbindeHuelle } from "./lib/huelle.ts";
import { einrichtungFertig } from "./pages/profil/einstellungen.ts";
import { installiereTestSync, syncKlient } from "./lib/sync.ts";
import { bereiteWebGeraet, imAddon, starteWebSync, type WebGeraet } from "./lib/websync.ts";
import { setzeSpeicherStatus } from "./lib/speicherstatus.ts";
import { starteFastenWaechter } from "./pages/einstellungen/fastenlogik.ts";
import { toast } from "./components/toast.ts";
import { t } from "./lib/texte.ts";
import { alleinzugriff } from "./lib/eintab.ts";
import { h } from "./lib/dom.ts";
import { fuehreLoeschungAus } from "./lib/loeschen.ts";

// WP8: UI-Grundgerüst (framework-frei, siehe docs/WP8). Plattform-Anbindung (Ping/Insets) folgt mit WP11.
themeInit();

async function start(): Promise<void> {
  // Web/Add-on: Store dauerhaft in IndexedDB (Training übersteht Neuladen). Android-Hülle: SQLite über die Brücke (lib/huelle.ts).
  const huelle = detectPlatform().huelle;
  let webGeraet: WebGeraet | null = null;
  let loeschung: "keine" | "ok" | "fehler" = "keine";
  if (huelle) {
    await oeffneHuellenStore(huelle);
  } else {
    // Nur ein Tab je Browser mit dem Speicher (gemeinsamer Oplog/Cursor in IndexedDB); weitere warten mit Hinweis
    const app = document.getElementById("app");
    await alleinzugriff(() => {
      app?.replaceChildren(h("main", { class: "leer", role: "status", style: "padding: var(--space-24) var(--space-16)", "data-anderer-tab": "" },
        h("h1", {}, t("speicher.andererTabTitel")), h("p", {}, t("speicher.andererTab"))));
    });
    app?.replaceChildren();
    // „Daten in diesem Browser löschen“: erst hier, mit Sperre und bevor etwas die Datenbank öffnet
    loeschung = await fuehreLoeschungAus();
    try {
      // Jeder Browser ist ein eigenes Gerät (eigene HLC- und Sync-ID)
      const g = await bereiteWebGeraet(await oeffneWebSpeicher());
      await oeffneAppStore(g.adapter, g.geraetId);
      webGeraet = g;
    } catch {
      // Speicher gesperrt: Arbeitsspeicher-Store (appStore()) – sichtbar melden (Banner in der Shell), nie still weiterlaufen
      setzeSpeicherStatus("nurRam");
    }
  }
  // Add-on: derselbe Sync-Client wie in der App. Ohne dauerhaften Speicher kein Sync (jeder Start wäre ein neues Gerät).
  const webSync = webGeraet && imAddon() ? starteWebSync(webGeraet) : null;
  // Neuer Browser: erst den Bestand holen (höchstens kurz warten), sonst käme trotz vorhandener Daten die Einrichtung
  if (webSync && !einrichtungFertig()) await Promise.race([webSync.sync().catch(() => undefined), new Promise((r) => setTimeout(r, 4000))]);
  // Erster Start (leerer Hash, Einrichtung noch nicht gemacht oder übersprungen): F1-Onboarding. Direktlinks (#/…) bleiben unberührt.
  if ((location.hash === "" || location.hash === "#" || location.hash === "#/") && !einrichtungFertig()) history.replaceState(null, "", "#/start");
  const app = document.getElementById("app");
  if (app) baueShell(app);
  if (loeschung === "fehler") toast({ text: t("einst.geraet.loeschenFehler") });
  if (huelle) verbindeHuelle(huelle);
  // A6.2 / FACHGRUNDLAGEN §5: Fasten-Verlaufsprüfung nach jedem Gewichtseintrag, Profil-/Beschwerdeänderung und Sync-Eingang (nicht nur beim Öffnen der Einstellungen)
  starteFastenWaechter(appStore(), () => toast({ text: t("einst.fasten.pausiertAuto") }));

  // Nur Entwicklung/Galerie-Build: Zugriff auf den Store für Prüfskripte (Beispielprofil, Sätze), nie im Release-Bundle.
  if (import.meta.env.DEV || import.meta.env.VITE_GALERIE === "1") {
    (window as unknown as { __fit: unknown }).__fit = { store: appStore(), testSync: installiereTestSync, sync: syncKlient };
  }
}
void start();
