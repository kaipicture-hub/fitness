import type { PausenTimerAdapter } from "./pausentimer.ts";

/** Plattform-Adapter: alles Systemnahe läuft über dieses Interface (Android-Brücke, Browser, Fake für Tests). */
export interface PlatformAdapter {
  readonly name: "android" | "web" | "fake";
  /** Lebenszeichen der Hülle; liefert deren Versionstext. */
  ping(): Promise<string>;
  /** Pausentimer, Endsignal und Haptik im Training (WP10c; Android-Teil WP11). */
  readonly pausenTimer: PausenTimerAdapter;
}
