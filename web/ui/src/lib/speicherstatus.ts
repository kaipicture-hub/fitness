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

/** Belegung laut Browser (IndexedDB u. a. Speicher dieses Ursprungs, Schätzwert) und ob er vor Räumung geschützt ist. */
export async function speicherSchaetzung(): Promise<{ belegt: number; grenze: number; dauerhaft: boolean } | null> {
  try {
    const s = await navigator.storage.estimate();
    if (s.usage === undefined || !s.quota) return null;
    return { belegt: s.usage, grenze: s.quota, dauerhaft: (await navigator.storage.persisted?.()) ?? false };
  } catch {
    return null;
  }
}
