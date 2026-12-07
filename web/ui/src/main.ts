import { baueShell } from "./shell.ts";
import { themeInit } from "./lib/theme.ts";

// WP8: UI-Grundgerüst (framework-frei, siehe docs/WP8). Plattform-Anbindung (Ping/Insets) folgt mit WP11.
themeInit();
const app = document.getElementById("app");
if (app) baueShell(app);
