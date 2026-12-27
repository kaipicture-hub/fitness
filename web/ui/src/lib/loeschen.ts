// „Daten in diesem Browser löschen“ (nur Web/HA-Panel). Die Seite merkt den Wunsch vor und lädt neu; gelöscht wird beim Start,
// nachdem dieser Tab die Speichersperre hält und bevor irgendetwas die Datenbank öffnet. So kann kein laufender Store mehr
// etwas zurückschreiben, und ein Abbruch mittendrin wird beim nächsten Start nachgeholt (der Merker fällt zuletzt).
// Nur eigene Schlüssel („fit.“): hinter Ingress teilt sich die App den Browser-Speicher mit Home Assistant.
import { IDB_NAME } from "@fitness/platform";

const MERKER = "fit.loeschen";
const PRAEFIX = "fit.";

export function loeschungVorgemerkt(): boolean {
  try { return localStorage.getItem(MERKER) !== null; } catch { return false; }
}
export function merkeLoeschung(): boolean {
  try { localStorage.setItem(MERKER, "1"); return true; } catch { return false; }
}

const loescheDb = (name: string): Promise<void> => new Promise((res, rej) => {
  if (typeof indexedDB === "undefined") { res(); return; }
  const r = indexedDB.deleteDatabase(name);
  const uhr = setTimeout(() => rej(new Error("IndexedDB: Löschen blockiert")), 10_000);
  r.onsuccess = () => { clearTimeout(uhr); res(); };
  r.onerror = () => { clearTimeout(uhr); rej(r.error ?? new Error("IndexedDB: Löschen fehlgeschlagen")); };
});

function raeume(s: Storage): void {
  for (const k of Object.keys(s)) if (k.startsWith(PRAEFIX) && k !== MERKER) s.removeItem(k);
}

/** Führt eine vorgemerkte Löschung aus. „fehler“: nichts weiter vorgemerkt, die Daten bleiben. */
export async function fuehreLoeschungAus(): Promise<"keine" | "ok" | "fehler"> {
  if (!loeschungVorgemerkt()) return "keine";
  try {
    await loescheDb(IDB_NAME);
    raeume(localStorage);
    raeume(sessionStorage);
    localStorage.removeItem(MERKER);
    return "ok";
  } catch {
    try { localStorage.removeItem(MERKER); } catch { /* gesperrt */ }
    return "fehler";
  }
}
