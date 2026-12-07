import { CONTENT_SCHEMA, USER_SCHEMA } from "@fitness/core";
import { detectPlatform } from "@fitness/platform";

// WP0: „Hallo WebView“. Echte UI (Preact, Router, Tokens) folgt in WP8.
async function start(): Promise<void> {
  const app = document.getElementById("app");
  if (!app) return;
  const plattform = detectPlatform();
  let hülle = "keine Rückmeldung";
  try {
    hülle = await plattform.ping();
  } catch (e) {
    hülle = e instanceof Error ? e.message : "Fehler";
  }
  app.replaceChildren();
  const h1 = document.createElement("h1");
  h1.textContent = "Hallo WebView";
  const p = document.createElement("p");
  p.id = "status";
  p.textContent = `Plattform: ${plattform.name} · Hülle: ${hülle} · Schema ${USER_SCHEMA}/${CONTENT_SCHEMA}`;
  app.append(h1, p);
}

void start();
