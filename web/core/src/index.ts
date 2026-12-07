// Kern: Typen, Store, Beschwerden-Engine, Suche, Training, Sync-Client (kommen ab WP3).
// WP0: nur Konstanten, damit Workspace, Typprüfung und Tests laufen.

/** Schema-Versionen (siehe docs/architektur: datenmodell.md, inhaltsdaten.md). */
export const USER_SCHEMA = 1;
export const CONTENT_SCHEMA = 1;

export interface ContentManifestFile {
  pfad: string;
  sha256: string;
  bytes: number;
  gz: number;
}

/** Inhaltsmanifest (inhaltsdaten.md §3). */
export interface ContentManifest {
  content_version: string;
  content_schema: number;
  app_min: string;
  erzeugt_am: string;
  dateien: ContentManifestFile[];
  posen_verfuegbar: string[];
  signatur?: string;
}

export function istKompatibel(manifest: Pick<ContentManifest, "content_schema">): boolean {
  return manifest.content_schema === CONTENT_SCHEMA;
}
