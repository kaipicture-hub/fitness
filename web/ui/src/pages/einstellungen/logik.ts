// Einstellungen (WP10f): Logik ohne Oberfläche – Export/Import, Sync-Texte. Alles über den Store und die Core-Funktionen.
import { kopiere, mergeChange, rowToChange, type RemoteErgebnis, type Row, type Store, type Json } from "@fitness/core";

export const EXPORT_FORMAT = "fitness-export";
export const EXPORT_VERSION = 1;
export const IMPORT_MAX_BYTES = 50 * 1024 * 1024;

export interface ExportDatei {
  format: typeof EXPORT_FORMAT;
  version: number;
  erstellt: string;
  user_schema: number;
  zeilen: { tbl: string; id: string; v: number; data: Record<string, Json>; hlc: Record<string, string> }[];
}

/** Alle eigenen Daten (inkl. Löschmarken, damit Löschungen beim Zusammenführen erhalten bleiben). */
export function baueExport(store: Store, jetzt: Date = new Date()): ExportDatei {
  return {
    format: EXPORT_FORMAT, version: EXPORT_VERSION, erstellt: jetzt.toISOString(), user_schema: store.userSchema,
    zeilen: store.exportiere().map((r) => ({ tbl: r.tbl, id: r.id, v: r.v, data: r.data, hlc: r.hlc })),
  };
}

export type ImportFehler = "leer" | "json" | "format" | "version" | "zeilen" | "gross";
export interface ImportVorschau {
  ok: boolean;
  fehler?: ImportFehler;
  /** Nummer (ab 1) der ersten fehlerhaften Zeile. */
  zeilenNr?: number;
  erstellt?: string;
  gesamt: number;
  neu: number;
  aendert: number;
  gleich: number;
  /** Zeilen je Tabelle, die etwas ändern würden. */
  tabellen: { tbl: string; neu: number; aendert: number }[];
  zeilen: Row[];
}
const leer = (fehler: ImportFehler, extra: Partial<ImportVorschau> = {}): ImportVorschau => ({ ok: false, fehler, gesamt: 0, neu: 0, aendert: 0, gleich: 0, tabellen: [], zeilen: [], ...extra });
const istObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Liest und prüft eine Export-Datei und rechnet aus, was ein Import täte – ändert nichts. */
export function pruefeImport(store: Store, text: string, bytes = text.length): ImportVorschau {
  if (bytes > IMPORT_MAX_BYTES) return leer("gross");
  if (text.trim() === "") return leer("leer");
  let j: unknown;
  try { j = JSON.parse(text); } catch { return leer("json"); }
  if (!istObj(j) || j["format"] !== EXPORT_FORMAT || !Array.isArray(j["zeilen"]) || typeof j["version"] !== "number") return leer("format");
  if (j["version"] > EXPORT_VERSION || (typeof j["user_schema"] === "number" && j["user_schema"] > store.userSchema)) return leer("version");
  const zeilen: Row[] = [];
  const liste = j["zeilen"] as unknown[];
  for (let i = 0; i < liste.length; i++) {
    const z = liste[i];
    const ok = istObj(z) && typeof z["tbl"] === "string" && typeof z["id"] === "string" && istObj(z["data"]) && istObj(z["hlc"])
      && Object.values(z["hlc"]).every((x) => typeof x === "string") && (z["v"] === undefined || (typeof z["v"] === "number" && Number.isInteger(z["v"])));
    if (!ok) return leer("zeilen", { zeilenNr: i + 1 });
    const r = z as { tbl: string; id: string; v?: number; data: Record<string, Json>; hlc: Record<string, string> };
    zeilen.push({ tbl: r.tbl, id: r.id, v: r.v ?? store.userSchema, data: r.data, hlc: r.hlc, seq: 0 });
  }
  let neu = 0, aendert = 0, gleich = 0;
  const je = new Map<string, { neu: number; aendert: number }>();
  for (const r of zeilen) {
    const lokal = store.rohZeile(r.tbl, r.id);
    let art: "neu" | "aendert" | "gleich";
    if (!lokal) art = "neu";
    else art = mergeChange(kopiere(lokal), rowToChange(r)) > 0 ? "aendert" : "gleich";
    if (art === "neu") neu++; else if (art === "aendert") aendert++; else gleich++;
    if (art !== "gleich") {
      const e = je.get(r.tbl) ?? { neu: 0, aendert: 0 };
      e[art]++;
      je.set(r.tbl, e);
    }
  }
  const tabellen = [...je.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([tbl, e]) => ({ tbl, ...e }));
  return { ok: true, erstellt: typeof j["erstellt"] === "string" ? j["erstellt"] : undefined, gesamt: zeilen.length, neu, aendert, gleich, tabellen, zeilen };
}

/** Führt die geprüften Zeilen zusammen (Store-Merge: je Feld gewinnt der neuere Stand, nie blindes Überschreiben). */
export function wendeImportAn(store: Store, v: ImportVorschau): RemoteErgebnis {
  if (!v.ok) return { angewendet: 0, unveraendert: 0, abgelehnt: [], maxSeq: null };
  return store.importiere(v.zeilen);
}

export const dateinameExport = (jetzt: Date = new Date()): string => {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${jetzt.getFullYear()}-${p(jetzt.getMonth() + 1)}-${p(jetzt.getDate())}`;
};
