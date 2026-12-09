import type { PlatformAdapter } from "./adapter.ts";
import { androidBridge, createAndroidAdapter } from "./android.ts";
import { createWebAdapter } from "./web.ts";

export type { PlatformAdapter } from "./adapter.ts";
export { createAndroidAdapter } from "./android.ts";
export { createFakeAdapter } from "./fake.ts";
export { createWebAdapter } from "./web.ts";
export { createAndroidPausenTimer, createFakePausenTimer, createWebPausenTimer } from "./pausentimer.ts";
export type { Endsignal, HaptikArt, PausenInfo, PausenTimerAdapter } from "./pausentimer.ts";

/** Wählt den Adapter zur Laufzeit: Android-Brücke vorhanden → android, sonst web. */
export function detectPlatform(): PlatformAdapter {
  const b = androidBridge();
  return b ? createAndroidAdapter(b) : createWebAdapter();
}
