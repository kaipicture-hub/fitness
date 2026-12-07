/**
 * Plattform-Anschlüsse, die Core-Logik braucht (architektur.md §3: Persistenz, Netz, Timer, TTS, Haptik …).
 * Die Implementierungen (android.ts, web.ts) liegen in `web/platform`; Core kennt nur diese Schnittstellen.
 * Fake für Tests: `createFakePlatform()`.
 */
import type { PersistenceAdapter } from "./persistence.ts";
import { createFakePersistence } from "./fake.ts";
import type { FakePersistence } from "./fake.ts";

export interface NetzAntwort {
  status: number;
  json: unknown;
}

/** Transport für den Sync-Client (WP7): Anfrage relativ zur API-Basis, Tokens bleiben in der Hülle. */
export interface NetzAnschluss {
  anfrage(methode: "GET" | "POST", pfad: string, body?: unknown): Promise<NetzAntwort>;
}

export interface TimerAnschluss {
  starte(id: string, dauerMs: number, titel: string): Promise<void>;
  stoppe(id: string): Promise<void>;
}

export interface FeedbackAnschluss {
  vibriere(muster: readonly number[]): void;
  sprich(text: string): void;
}

export interface Plattform {
  readonly name: "android" | "web" | "fake";
  persistenz: PersistenceAdapter;
  netz: NetzAnschluss;
  timer: TimerAnschluss;
  feedback: FeedbackAnschluss;
  /** Uhr (ms UTC) und Zufall sind austauschbar, damit Tests deterministisch laufen. */
  jetzt(): number;
  zufallsBytes(n: number): Uint8Array;
}

export interface FakePlattform extends Plattform {
  persistenz: FakePersistence;
  /** Aufgezeichnete Aufrufe zur Prüfung. */
  aufrufe: string[];
  /** Antworten für `netz.anfrage`, Schlüssel "METHODE pfad". */
  netzAntworten: Map<string, NetzAntwort>;
  uhr: { ms: number };
}

export function createFakePlattform(startMs = 1_800_000_000_000, seed = 1): FakePlattform {
  const aufrufe: string[] = [];
  const netzAntworten = new Map<string, NetzAntwort>();
  const uhr = { ms: startMs };
  let s = seed >>> 0;
  const rnd = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    name: "fake",
    persistenz: createFakePersistence(),
    aufrufe,
    netzAntworten,
    uhr,
    netz: {
      anfrage: (m, p) => {
        aufrufe.push(`netz ${m} ${p}`);
        const a = netzAntworten.get(`${m} ${p}`);
        return a ? Promise.resolve(a) : Promise.reject(new Error("Fake: keine Verbindung"));
      },
    },
    timer: {
      starte: (id, dauer) => {
        aufrufe.push(`timer.starte ${id} ${dauer}`);
        return Promise.resolve();
      },
      stoppe: (id) => {
        aufrufe.push(`timer.stoppe ${id}`);
        return Promise.resolve();
      },
    },
    feedback: {
      vibriere: (m) => void aufrufe.push(`vibriere ${m.join(",")}`),
      sprich: (t) => void aufrufe.push(`sprich ${t}`),
    },
    jetzt: () => uhr.ms,
    zufallsBytes: (n) => Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256)),
  };
}
