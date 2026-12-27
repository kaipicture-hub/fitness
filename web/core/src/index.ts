// Kern: Typen, Store, (später) Beschwerden-Engine, Suche, Training, Sync-Client.
// WP3: Datenmodell, HLC, Store, Fractional-Index, Adapter, Migrationen.

import { CONTENT_SCHEMA } from "./schema-version.ts";

export { CONTENT_SCHEMA, USER_SCHEMA, USER_SCHEMA_MINOR } from "./schema-version.ts";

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

export * from "./model/index.ts";
export * from "./hlc.ts";
export * from "./fractional-index.ts";
export { createUuidv7, detId, istDatum, UUID_RE } from "./util/id.ts";
export type { ZufallsBytes } from "./util/id.ts";
export { canonical, clone, deepEqual } from "./util/json.ts";
export type { Json, JsonObj } from "./util/json.ts";
export { fasseZusammen, kopiere, mergeChange, mergeFeld, rowToChange } from "./store/merge.ts";
export type { Change, Row } from "./store/merge.ts";
export { Store, Transaktion, ValidierungsFehler } from "./store/store.ts";
export type { AbfrageOptionen, RemoteErgebnis, StoreEreignis, StoreOptionen } from "./store/store.ts";
export type { CommitBatch, GespeicherterZustand, InboxEintrag, LokaleSicherung, OplogEintrag, PersistenceAdapter } from "./adapter/persistence.ts";
export { LOKALE_SICHERUNG_NAME, LOKALE_SICHERUNGEN_MAX } from "./adapter/persistence.ts";
export { createFakePersistence } from "./adapter/fake.ts";
export type { FakePersistence } from "./adapter/fake.ts";
export { createFakePlattform } from "./adapter/ports.ts";
export type { FakePlattform, FeedbackAnschluss, NetzAnschluss, NetzAntwort, Plattform, TimerAnschluss } from "./adapter/ports.ts";
export { idUmleitungsMigration, migriereStore, pruefeMigrationen } from "./migrations/index.ts";
export type { Migration, MigrationsBericht, MigrationsZeile } from "./migrations/index.ts";
export { erzeugeTabellenJson } from "./schema-export.ts";
export type { TabellenJson } from "./schema-export.ts";
export * from "./training/index.ts";
export * as beschwerden from "./beschwerden/index.ts";
export * as suche from "./suche/index.ts";
export * as sync from "./sync/index.ts";
