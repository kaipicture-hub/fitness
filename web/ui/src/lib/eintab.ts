// Nur ein Tab je Browser arbeitet mit dem Speicher (Opus-Abnahme Panel-Sync, 26.12.2026). Zwei Tabs teilen sich IndexedDB
// (Zeilen, Oplog, Sync-Cursor), haben aber je einen eigenen Store im Arbeitsspeicher: gleiche Oplog-`seq` überschreiben sich,
// die Bestätigung des einen Tabs löscht ungesendete Einträge des anderen, veraltete Zeilen überschreiben neuere.
// Lösung: Web Locks. Der erste Tab hält die Sperre bis zum Schließen; jeder weitere zeigt einen Hinweis und startet von selbst,
// sobald der erste geschlossen ist (lädt dann den aktuellen Stand). Ohne Web Locks (unsicherer Kontext, z. B. http://…:8123)
// startet der Tab wie bisher – Restrisiko, siehe Bericht.
export const SPERRE = "fitness-speicher";
/** Hinweis erst nach dieser Zeit: beim Neuladen gibt das alte Dokument die Sperre einen Moment später frei. */
const HINWEIS_NACH_MS = 400;

type Sperren = { request: (name: string, o: { ifAvailable?: boolean }, cb: (l: unknown) => unknown) => Promise<unknown> };

/** Wartet, bis dieser Tab die Sperre hält (oder es keine Web Locks gibt). `zeigeHinweis` läuft höchstens einmal. */
export function alleinzugriff(zeigeHinweis: () => void): Promise<void> {
  const locks = (navigator as unknown as { locks?: Sperren }).locks;
  if (!locks || typeof locks.request !== "function") return Promise.resolve();
  return new Promise<void>((bereit) => {
    const halten = (): Promise<never> => {
      bereit();
      return new Promise<never>(() => undefined); // bis zum Ende der Seite
    };
    let hinweis: ReturnType<typeof setTimeout> | undefined;
    const fertig = (): Promise<never> => {
      if (hinweis !== undefined) clearTimeout(hinweis);
      return halten();
    };
    // Fehler der Sperr-API (z. B. undurchsichtiger Ursprung) blockieren nie den Start
    const ohneSperre = (): void => {
      if (hinweis !== undefined) clearTimeout(hinweis);
      bereit();
    };
    locks
      .request(SPERRE, { ifAvailable: true }, (l) => {
        if (l) return halten();
        hinweis = setTimeout(zeigeHinweis, HINWEIS_NACH_MS);
        locks.request(SPERRE, {}, fertig).catch(ohneSperre);
        return undefined;
      })
      .catch(ohneSperre);
  });
}
