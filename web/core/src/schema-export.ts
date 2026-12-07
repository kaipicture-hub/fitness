/** Erzeugt den Inhalt von `schema/tables.json` (Hülle und Add-on lesen ihn; Server braucht nur Tabellenliste + ID-Regeln). */
import { SETTINGS } from "./model/settings.ts";
import { TABELLEN, TABELLEN_NAMEN, zeilenSchema } from "./model/tables.ts";
import type { Schema } from "./model/jsonschema.ts";
import { TRACKING } from "./model/tracking.ts";
import { USER_SCHEMA, USER_SCHEMA_MINOR } from "./schema-version.ts";
import type { Json } from "./util/json.ts";

export interface TabellenJsonEintrag {
  release: 1 | 2;
  beschreibung: string;
  id_regel: { art: "uuid" } | { art: "deterministisch"; muster: string; beispiel: string };
  nur_server: boolean;
  eltern: { feld: string; tabelle: string }[];
  schema: Schema;
}

export interface TabellenJson {
  $comment: string;
  user_schema: number;
  user_schema_minor: number;
  /** Zeilenformat in `rows` (datenmodell.md §1). */
  hlc_format: string;
  tabellen: Record<string, TabellenJsonEintrag>;
  settings: Record<string, { standard: Json; schema: Schema; beschreibung: string }>;
  tracking: Record<string, { pflicht: string[]; optional: string[] }>;
}

export function erzeugeTabellenJson(): TabellenJson {
  const tabellen: Record<string, TabellenJsonEintrag> = {};
  for (const name of TABELLEN_NAMEN) {
    const d = TABELLEN[name];
    tabellen[name] = {
      release: d.release,
      beschreibung: d.beschreibung,
      id_regel: d.idRegel,
      nur_server: d.nurServer === true,
      eltern: d.eltern.map((e) => ({ feld: e.feld, tabelle: e.tabelle })),
      schema: { $schema: "https://json-schema.org/draft/2020-12/schema", title: name, ...zeilenSchema(d) } as Schema,
    };
  }
  const settings: TabellenJson["settings"] = {};
  for (const [k, d] of Object.entries(SETTINGS)) settings[k] = { standard: d.standard, schema: d.schema, beschreibung: d.beschreibung };
  const tracking: TabellenJson["tracking"] = {};
  for (const [k, t] of Object.entries(TRACKING)) tracking[k] = { pflicht: [...t.pflicht], optional: [...t.optional] };
  return {
    $comment: "GENERIERT aus web/core (node --experimental-strip-types web/core/scripts/gen-tables.ts). Nicht von Hand ändern.",
    user_schema: USER_SCHEMA,
    user_schema_minor: USER_SCHEMA_MINOR,
    hlc_format: "<ms 12 hex>-<zaehler 4 hex>-<geraete-hash 8 hex>",
    tabellen,
    settings,
    tracking,
  };
}
