/**
 * Reine Merge-Funktionen (Feld-LWW, sync.md §3). Dieselbe Logik wie der Server (~80 Zeilen Python), gemeinsame
 * Vertragstests über JSON-Fixtures (WP7). Alle Funktionen sind idempotent, kommutativ und assoziativ je Feld.
 */
import { canonical } from "../util/json.ts";
import type { Json } from "../util/json.ts";

export interface Row {
  tbl: string;
  id: string;
  /** Alle Felder inkl. unbekannter und `geloescht`. */
  data: Record<string, Json>;
  /** Feld → HLC. */
  hlc: Record<string, string>;
  /** Zeilen-Schemaversion (user_schema bei letzter Migration). */
  v: number;
  /** Lokal: Änderungszähler. */
  seq: number;
}

/** Wire-Format einer Änderung: je Feld [Wert, HLC]. */
export interface Change {
  tbl: string;
  id: string;
  f: Record<string, [Json, string]>;
  v?: number;
  /** Nur Serverantworten. */
  seq?: number;
}

export const FELD_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const VERBOTEN = new Set(["__proto__", "constructor", "prototype"]);
export function feldNameOk(n: string): boolean {
  return FELD_RE.test(n) && !VERBOTEN.has(n);
}

/**
 * Feld-LWW: Gewinner ist die größere HLC. Bei exakt gleicher HLC aber verschiedenem Wert (Hash-Kollision zweier
 * Geräte) entscheidet die kanonische JSON-Darstellung – deterministisch auf allen Replikaten.
 * Gibt true zurück, wenn der neue Wert übernommen wurde.
 */
export function mergeFeld(row: Row, feld: string, wert: Json, hlc: string): boolean {
  const alt = Object.hasOwn(row.hlc, feld) ? row.hlc[feld]! : undefined;
  if (alt !== undefined) {
    if (hlc < alt) return false;
    if (hlc === alt) {
      if (canonical(row.data[feld]) >= canonical(wert)) return false;
    }
  }
  row.data[feld] = wert;
  row.hlc[feld] = hlc;
  return true;
}

export function neueZeile(tbl: string, id: string, v: number): Row {
  return { tbl, id, data: {}, hlc: {}, v, seq: 0 };
}

/** Wendet `ch` auf `row` an (verändert `row`). Liefert die Anzahl geänderter Felder; `v` wird auf das Maximum gehoben. */
export function mergeChange(row: Row, ch: Change): number {
  let n = 0;
  for (const [feld, [wert, hlc]] of Object.entries(ch.f)) if (mergeFeld(row, feld, wert, hlc)) n++;
  if (ch.v !== undefined && ch.v > row.v) {
    row.v = ch.v;
    n++;
  }
  return n;
}

export function rowToChange(row: Row): Change {
  const f: Record<string, [Json, string]> = {};
  for (const k of Object.keys(row.hlc)) f[k] = [row.data[k] as Json, row.hlc[k]!];
  return { tbl: row.tbl, id: row.id, f, v: row.v };
}

/** Fasst mehrere Änderungen derselben Zeile zusammen (spätere HLC gewinnt je Feld). */
export function fasseZusammen(changes: readonly Change[]): Change[] {
  const m = new Map<string, Row>();
  for (const c of changes) {
    const k = c.tbl + "\u0000" + c.id;
    let r = m.get(k);
    if (!r) {
      r = neueZeile(c.tbl, c.id, c.v ?? 1);
      m.set(k, r);
    }
    mergeChange(r, c);
  }
  return [...m.values()].map(rowToChange);
}

export function istGeloescht(row: Pick<Row, "data">): boolean {
  return row.data["geloescht"] === true;
}

export function kopiere(row: Row): Row {
  return { tbl: row.tbl, id: row.id, data: JSON.parse(JSON.stringify(row.data)) as Row["data"], hlc: { ...row.hlc }, v: row.v, seq: row.seq };
}

/** Strukturprüfung einer eingehenden Änderung. Liefert Fehlergrund oder null. */
export function pruefeChangeForm(c: unknown, istHlcFn: (s: unknown) => boolean): string | null {
  if (typeof c !== "object" || c === null) return "keine Änderung";
  const o = c as Partial<Change>;
  if (typeof o.tbl !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(o.tbl)) return "tbl ungültig";
  if (typeof o.id !== "string" || o.id.length === 0 || o.id.length > 120) return "id ungültig";
  if (typeof o.f !== "object" || o.f === null || Array.isArray(o.f)) return "f fehlt";
  if (o.v !== undefined && (!Number.isInteger(o.v) || o.v < 1)) return "v ungültig";
  for (const [k, e] of Object.entries(o.f)) {
    if (!feldNameOk(k)) return `Feldname ungültig: ${k.slice(0, 20)}`;
    if (!Array.isArray(e) || e.length !== 2) return `Feld ${k}: [wert, hlc] erwartet`;
    if (!istHlcFn(e[1])) return `Feld ${k}: HLC ungültig`;
    if (e[0] === undefined) return `Feld ${k}: Wert fehlt`;
  }
  return null;
}
