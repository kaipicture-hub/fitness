/**
 * Plattform-Schnittstelle für den Pausentimer und Rückmeldungen im Training (WP10c).
 *
 * Der Countdown selbst läuft in der UI (Endzeit in ms, übersteht Neuladen). Dieser Adapter erledigt, was nur die
 * Plattform kann: Android (WP11) zeigt eine Vordergrund-Benachrichtigung mit Timer und „Satz fertig“, plant einen Alarm
 * zur Endzeit (App im Hintergrund oder gesperrt), vibriert und spielt Töne. Im Browser gibt es nur Web-Vibration und
 * einen kurzen Ton über WebAudio. Entspricht dem Core-Port `TimerAnschluss` (`starte`/`stoppe`), ergänzt um Endsignal
 * und Haptik.
 */
export interface PausenInfo {
  /** Dauer in Sekunden. */
  dauerS: number;
  /** Wann die Pause endet (ms UTC). */
  endeMs: number;
  /** Übung, die gerade pausiert (Benachrichtigungstext). */
  uebung?: string;
  /** Nächster Satz („Satz 3 · 60 kg × 8“), für Benachrichtigung und Ansage. */
  naechster?: string;
  /** Android: Endsignal, wenn die App nicht vorne ist (Standard: Ton und Vibration an). */
  signal?: Endsignal;
  /** Android: false = Übungsname nicht auf dem Sperrbildschirm (Einstellung `sperrbildschirm_details`). Standard false. */
  sperrbildschirmDetails?: boolean;
}

export interface Endsignal {
  ton: boolean;
  vibration: boolean;
}

export type HaptikArt = "satz" | "pr" | "pause_ende";

export interface PausenTimerAdapter {
  /** Startet oder ersetzt den Timer (nur ein Timer gleichzeitig). */
  starte(info: PausenInfo): Promise<void>;
  /** Verlängert/verkürzt eine laufende Pause (±15 s) bzw. ersetzt die Endzeit. */
  aendere(info: PausenInfo): Promise<void>;
  /** Beendet den Timer (übersprungen, Training beendet). */
  stoppe(): Promise<void>;
  /** Endsignal der Pause (Ton + Vibration, einzeln abschaltbar). */
  signal(opt: Endsignal): void;
  /** Kurze Haptik beim Abhaken oder bei einem PR. */
  haptik(art: HaptikArt): void;
}

const MUSTER: Record<HaptikArt, number[]> = { satz: [20], pr: [30, 60, 30], pause_ende: [200, 100, 200] };

/** Browser/Add-on: Web-Vibration (wo vorhanden) und ein kurzer Ton über WebAudio; kein Hintergrundalarm. */
export function createWebPausenTimer(): PausenTimerAdapter {
  let ctx: AudioContext | null = null;
  const vibriere = (m: number[]): void => {
    try {
      (globalThis.navigator as Navigator | undefined)?.vibrate?.(m);
    } catch {
      /* nicht unterstützt */
    }
  };
  const piep = (): void => {
    try {
      const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!AC) return;
      ctx ??= new AC();
      void ctx.resume();
      for (const [i, f] of [880, 1175].entries()) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const t0 = ctx.currentTime + i * 0.22;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        o.connect(g).connect(ctx.destination);
        o.start(t0);
        o.stop(t0 + 0.2);
      }
    } catch {
      /* kein Ton möglich (Autoplay gesperrt) – die Anzeige bleibt */
    }
  };
  return {
    starte: () => Promise.resolve(),
    aendere: () => Promise.resolve(),
    stoppe: () => Promise.resolve(),
    signal: (o) => {
      if (o.vibration) vibriere(MUSTER.pause_ende);
      if (o.ton) piep();
    },
    haptik: (a) => vibriere(MUSTER[a]),
  };
}

/** Test-Fake: zeichnet Aufrufe auf. */
export function createFakePausenTimer(): PausenTimerAdapter & { aufrufe: string[] } {
  const aufrufe: string[] = [];
  return {
    aufrufe,
    starte: (i) => (aufrufe.push(`starte ${i.dauerS}`), Promise.resolve()),
    aendere: (i) => (aufrufe.push(`aendere ${i.dauerS}`), Promise.resolve()),
    stoppe: () => (aufrufe.push("stoppe"), Promise.resolve()),
    signal: (o) => void aufrufe.push(`signal ton=${o.ton} vib=${o.vibration}`),
    haptik: (a) => void aufrufe.push(`haptik ${a}`),
  };
}

/** Android-Brücke (WP11 implementiert die Methoden in Kotlin): JSON-RPC `timer.*`, `haptik`, `signal`. */
export function createAndroidPausenTimer(aufruf: (method: string, params?: unknown) => Promise<unknown>): PausenTimerAdapter {
  const still = (p: Promise<unknown>): void => void p.catch(() => undefined);
  return {
    starte: async (i) => void (await aufruf("timer.starte", i)),
    aendere: async (i) => void (await aufruf("timer.aendere", i)),
    stoppe: async () => void (await aufruf("timer.stoppe")),
    signal: (o) => still(aufruf("timer.signal", o)),
    haptik: (a) => still(aufruf("haptik", { art: a })),
  };
}
