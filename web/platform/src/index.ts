import type { PlatformAdapter } from "./adapter.ts";
import { androidBridge, createAndroidAdapter } from "./android.ts";
import { createWebAdapter } from "./web.ts";

export type { PlatformAdapter } from "./adapter.ts";
export { createAndroidAdapter } from "./android.ts";
export { createFakeAdapter } from "./fake.ts";
export { createWebAdapter } from "./web.ts";

/** Wählt den Adapter zur Laufzeit: Android-Brücke vorhanden → android, sonst web. */
export function detectPlatform(): PlatformAdapter {
  const b = androidBridge();
  return b ? createAndroidAdapter(b) : createWebAdapter();
}
