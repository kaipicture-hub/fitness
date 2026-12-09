// Sprach-Coaching: Einstellung + Sprachausgabe. Web: speechSynthesis; die Android-Hülle (WP11) ersetzt den Sprecher
// über `setzeSprecher` durch die native TTS (Brücke). Ohne Sprachausgabe bleibt der Cue-Text sichtbar.
const SCHLUESSEL = "fit.coaching";
type Sprecher = { sprich(text: string): void; stopp(): void };

let sprecher: Sprecher | null = null;
const hoerer = new Set<(an: boolean) => void>();

export function setzeSprecher(s: Sprecher | null): void {
  sprecher = s;
}

function webSprecher(): Sprecher | null {
  const ss = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  if (!ss || typeof SpeechSynthesisUtterance === "undefined") return null;
  return {
    sprich(text) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "de-DE";
      u.rate = 1.05;
      ss.cancel();
      ss.speak(u);
    },
    stopp() {
      ss.cancel();
    },
  };
}

export function coachingAn(): boolean {
  try {
    return localStorage.getItem(SCHLUESSEL) === "1";
  } catch {
    return false;
  }
}

export function setzeCoaching(an: boolean): void {
  try {
    if (an) localStorage.setItem(SCHLUESSEL, "1");
    else localStorage.removeItem(SCHLUESSEL);
  } catch {
    /* Speicher gesperrt: gilt nur bis zum Neuladen nicht – Schalter wirkt trotzdem in dieser Sitzung */
  }
  if (!an) (sprecher ?? webSprecher())?.stopp();
  merker = an;
  hoerer.forEach((f) => f(an));
}
let merker: boolean | null = null;
export function coachingAktiv(): boolean {
  return merker ?? coachingAn();
}

export function beiCoachingWechsel(f: (an: boolean) => void): () => void {
  hoerer.add(f);
  return () => hoerer.delete(f);
}

export function sprich(text: string): void {
  if (!coachingAktiv()) return;
  (sprecher ?? webSprecher())?.sprich(text);
}
export function sprechStopp(): void {
  (sprecher ?? webSprecher())?.stopp();
}
