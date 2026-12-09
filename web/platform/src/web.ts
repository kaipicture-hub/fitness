import type { PlatformAdapter } from "./adapter.ts";
import { createWebPausenTimer } from "./pausentimer.ts";

/** Add-on im Browser: kein natives Modul vorhanden. */
export function createWebAdapter(): PlatformAdapter {
  return { name: "web", ping: () => Promise.resolve("web"), pausenTimer: createWebPausenTimer() };
}
