import { baueShell } from "./shell.ts";
import { themeInit } from "./lib/theme.ts";
import { appStore } from "./lib/app.ts";

// WP8: UI-Grundgerüst (framework-frei, siehe docs/WP8). Plattform-Anbindung (Ping/Insets) folgt mit WP11.
themeInit();
const app = document.getElementById("app");
if (app) baueShell(app);

// Nur Entwicklung/Galerie-Build: Zugriff auf den Store für Prüfskripte (Beispielprofil, Sätze), nie im Release-Bundle.
if (import.meta.env.DEV || import.meta.env.VITE_GALERIE === "1") {
  (window as unknown as { __fit: unknown }).__fit = { store: appStore() };
}
