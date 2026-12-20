import { baueShell } from "./shell.ts";
import { themeInit } from "./lib/theme.ts";
import { appStore, oeffneAppStore } from "./lib/app.ts";
import { createWebSpeicher } from "./lib/speicher.ts";
import { detectPlatform } from "@fitness/platform";
import { einrichtungFertig } from "./pages/profil/einstellungen.ts";
import { installiereTestSync } from "./lib/sync.ts";

// WP8: UI-Grundgerüst (framework-frei, siehe docs/WP8). Plattform-Anbindung (Ping/Insets) folgt mit WP11.
themeInit();

async function start(): Promise<void> {
  // Web/Add-on: Store dauerhaft in localStorage (Training übersteht Neuladen). Die Android-Hülle liefert in WP11 SQLite.
  if (detectPlatform().name !== "android") {
    try {
      await oeffneAppStore(createWebSpeicher());
    } catch {
      /* Speicher gesperrt: Arbeitsspeicher-Store (appStore()) */
    }
  }
  // Erster Start (leerer Hash, Einrichtung noch nicht gemacht oder übersprungen): F1-Onboarding. Direktlinks (#/…) bleiben unberührt.
  if ((location.hash === "" || location.hash === "#" || location.hash === "#/") && !einrichtungFertig()) history.replaceState(null, "", "#/start");
  const app = document.getElementById("app");
  if (app) baueShell(app);

  // Nur Entwicklung/Galerie-Build: Zugriff auf den Store für Prüfskripte (Beispielprofil, Sätze), nie im Release-Bundle.
  if (import.meta.env.DEV || import.meta.env.VITE_GALERIE === "1") {
    (window as unknown as { __fit: unknown }).__fit = { store: appStore(), testSync: installiereTestSync };
  }
}
void start();
