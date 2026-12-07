import type { PlatformAdapter } from "./adapter.ts";

/** Add-on im Browser: kein natives Modul vorhanden. */
export function createWebAdapter(): PlatformAdapter {
  return { name: "web", ping: () => Promise.resolve("web") };
}
