// Pausentimer (UI-Seite): Endzeit in ms liegt in localStorage (übersteht Neuladen/App-Kill); der Plattform-Adapter
// (`@fitness/platform`) übernimmt Endsignal, Haptik und – auf Android (WP11) – Benachrichtigung und Hintergrundalarm.
import { detectPlatform, type PausenInfo, type PausenTimerAdapter } from "@fitness/platform";
import { anpassePause } from "@fitness/core";
import { einstellung } from "./logik.ts";
import { sprich } from "../../lib/coaching.ts";
import { sage } from "../../lib/announce.ts";
import { t } from "../../lib/texte.ts";

const KEY = "fit.pause.v1";
export interface PauseZustand { endeMs: number; dauerS: number; wuId: string; uebung?: string; naechster?: string; signalisiert?: boolean }

let adapter: PausenTimerAdapter | null = null;
export const timerAdapter = (): PausenTimerAdapter => (adapter ??= detectPlatform().pausenTimer);
/** Tests/Android: Adapter ersetzen. */
export function setzeTimerAdapter(a: PausenTimerAdapter): void { adapter = a; }

const hoerer = new Set<() => void>();
let zustand: PauseZustand | null = lies();
let takt = 0;

function lies(): PauseZustand | null {
  try {
    const z = JSON.parse(localStorage.getItem(KEY) ?? "null") as PauseZustand | null;
    return z && typeof z.endeMs === "number" ? z : null;
  } catch {
    return null;
  }
}
function schreibe(): void {
  try {
    if (zustand) localStorage.setItem(KEY, JSON.stringify(zustand));
    else localStorage.removeItem(KEY);
  } catch { /* Speicher gesperrt: Timer läuft nur im Arbeitsspeicher */ }
}
const melde = (): void => hoerer.forEach((f) => f());
const info = (z: PauseZustand): PausenInfo => ({
  dauerS: z.dauerS, endeMs: z.endeMs, ...(z.uebung ? { uebung: z.uebung } : {}), ...(z.naechster ? { naechster: z.naechster } : {}),
  signal: { ton: einstellung<boolean>("ton"), vibration: einstellung<boolean>("vibration") }, sperrbildschirmDetails: einstellung<boolean>("sperrbildschirm_details"),
});

export const pauseZustand = (): PauseZustand | null => zustand;
export const restS = (z: PauseZustand | null = zustand): number => (z ? Math.max(0, Math.ceil((z.endeMs - Date.now()) / 1000)) : 0);
export function beiPause(f: () => void): () => void {
  hoerer.add(f);
  return () => hoerer.delete(f);
}

function ticke(): void {
  if (!zustand) return;
  if (Date.now() >= zustand.endeMs && !zustand.signalisiert) {
    zustand.signalisiert = true;
    schreibe();
    // Android: lag die App im Hintergrund, hat die Hülle das Ende schon gemeldet – nicht nachträglich erneut signalisieren.
    if (detectPlatform().name === "android" && Date.now() - zustand.endeMs > 3000) { melde(); return; }
    timerAdapter().signal({ ton: einstellung<boolean>("ton"), vibration: einstellung<boolean>("vibration") });
    const text = zustand.naechster ? t("training.pauseVorbeiNaechster", { satz: zustand.naechster }) : t("training.pauseVorbei");
    sage(text);
    sprich(text);
  }
  melde();
}
function laufen(): void {
  window.clearInterval(takt);
  if (zustand) takt = window.setInterval(ticke, 250);
}

export function starteAuto(dauerS: number, wuId: string, uebung?: string, naechster?: string): void {
  zustand = { endeMs: Date.now() + dauerS * 1000, dauerS, wuId, ...(uebung ? { uebung } : {}), ...(naechster ? { naechster } : {}) };
  schreibe();
  void timerAdapter().starte(info(zustand)).catch(() => undefined);
  laufen();
  melde();
}
export function aendereUm(deltaS: number): void {
  if (!zustand) return;
  const neu = anpassePause(restS(zustand), deltaS);
  zustand = { ...zustand, endeMs: Date.now() + neu * 1000, dauerS: Math.max(zustand.dauerS, neu), signalisiert: false };
  schreibe();
  void timerAdapter().aendere(info(zustand)).catch(() => undefined);
  laufen();
  melde();
}
export function beendePause(): void {
  if (!zustand) return;
  zustand = null;
  schreibe();
  window.clearInterval(takt);
  void timerAdapter().stoppe().catch(() => undefined);
  melde();
}
/** Nach Neuladen: abgelaufene Pause nach 60 s verwerfen, sonst weiterlaufen lassen. */
export function stelleWiederHer(): void {
  if (zustand && Date.now() - zustand.endeMs > 60_000) {
    zustand = null;
    schreibe();
  }
  laufen();
}
stelleWiederHer();

// Android: Aktionen der Timer-Benachrichtigung (±15 s, „Weiter“) in die Oberfläche übernehmen.
const huelle = detectPlatform().huelle;
huelle?.beiEreignis("timer.geaendert", ({ endeMs }) => {
  if (!zustand) return;
  zustand = { ...zustand, endeMs, dauerS: Math.max(zustand.dauerS, Math.ceil((endeMs - Date.now()) / 1000)), signalisiert: false };
  schreibe();
  laufen();
  melde();
});
huelle?.beiEreignis("timer.aktion", ({ aktion }) => { if (aktion === "weiter") beendePause(); });
