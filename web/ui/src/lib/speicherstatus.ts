// Zustand der Persistenz (UX-Abnahme Nr. 2): „gespeichert“ wird nie gemeldet, wenn der Speicher nicht geschrieben hat.
// ok = dauerhaft gespeichert · fehler = Schreiben scheitert (Daten nur im Arbeitsspeicher, Commit wird wiederholt) ·
// nurRam = Speicher ließ sich gar nicht öffnen (alles nur bis zum Schließen der App).
export type SpeicherStatus = "ok" | "fehler" | "nurRam";
let status: SpeicherStatus = "ok";
const hoerer = new Set<() => void>();

export const speicherStatus = (): SpeicherStatus => status;
export function setzeSpeicherStatus(s: SpeicherStatus): void {
  if (s === status) return;
  status = s;
  for (const h of [...hoerer]) h();
}
export function beiSpeicherStatus(f: () => void): () => void {
  hoerer.add(f);
  return () => hoerer.delete(f);
}
