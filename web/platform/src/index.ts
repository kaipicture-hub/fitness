import type { PlatformAdapter } from "./adapter.ts";
import { androidBridge, createAndroidAdapter } from "./android.ts";
import type { BridgeObject } from "./android.ts";
import { createWebAdapter } from "./web.ts";

export type { PlatformAdapter } from "./adapter.ts";
export { createAndroidAdapter, createBruecke } from "./android.ts";
export type { Aufruf, BridgeObject, EreignisHoerer } from "./android.ts";
export { blobZuBase64, createAndroidHuelle } from "./android-huelle.ts";
export type { FotoAnschluss, Huelle } from "./android-huelle.ts";
export { createAndroidNetz, createAndroidPersistenz } from "./android-persistenz.ts";
export type { BrueckenEreignisse, BrueckenMethoden, GeraetInfo, HaStatus, HuelleInfo, PausenParameter } from "./bruecke-typen.ts";
export { createFakeAdapter } from "./fake.ts";
export { createWebAdapter } from "./web.ts";
export { IDB_NAME, LS_ALT, LS_CACHE, LS_MERKER, LS_PRAEFIX, oeffneWebPersistenz } from "./web-persistenz.ts";
export { createAndroidPausenTimer, createFakePausenTimer, createWebPausenTimer } from "./pausentimer.ts";
export type { Endsignal, HaptikArt, PausenInfo, PausenTimerAdapter } from "./pausentimer.ts";

const androidAdapter = new WeakMap<BridgeObject, PlatformAdapter>();

/** Wählt den Adapter zur Laufzeit: Android-Brücke vorhanden → android, sonst web. */
export function detectPlatform(): PlatformAdapter {
  const b = androidBridge();
  if (!b) return createWebAdapter();
  // Genau ein Adapter je Brücke: ein zweiter würde `onmessage` übernehmen und offene Aufrufe/Ereignisse verlieren.
  let a = androidAdapter.get(b);
  if (!a) androidAdapter.set(b, (a = createAndroidAdapter(b)));
  return a;
}
