/**
 * Kleine JSON-Schema-Teilmenge (Draft 2020-12): type, enum, properties, required, items, additionalProperties,
 * minimum/maximum, minLength/maxLength, pattern, minItems/maxItems, const. Reicht für die Tabellen und hält den
 * Kern frei von Fremdbibliotheken. Die Bauhelfer erzeugen direkt das JSON-Schema, das in `schema/tables.json` landet.
 */
import type { Json, JsonObj } from "../util/json.ts";
import { istObj } from "../util/json.ts";

export interface Schema {
  type?: string | string[];
  enum?: Json[];
  const?: Json;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  additionalProperties?: boolean | Schema;
  /** Schema für die Schlüssel eines Objekts (nur `pattern`/`maxLength`/`minLength` werden geprüft). */
  propertyNames?: Schema;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  description?: string;
  [k: `x-${string}`]: Json | undefined;
}

type Opt = Partial<Pick<Schema, "minimum" | "maximum" | "minLength" | "maxLength" | "pattern" | "description" | "minItems" | "maxItems">>;

export const S = {
  str: (o: Opt = {}): Schema => ({ type: "string", ...o }),
  num: (o: Opt = {}): Schema => ({ type: "number", ...o }),
  int: (o: Opt = {}): Schema => ({ type: "integer", ...o }),
  bool: (o: Opt = {}): Schema => ({ type: "boolean", ...o }),
  aufzaehlung: (werte: string[], o: Opt = {}): Schema => ({ type: "string", enum: werte, ...o }),
  /** Wert darf zusätzlich null sein. */
  oderNull: (s: Schema): Schema => {
    const t = s.type === undefined ? ["null"] : Array.isArray(s.type) ? [...s.type, "null"] : [s.type, "null"];
    const r: Schema = { ...s, type: t };
    if (s.enum) r.enum = [...s.enum, null];
    return r;
  },
  liste: (items: Schema, o: Opt = {}): Schema => ({ type: "array", items, ...o }),
  /** Objekt mit festen Feldern; unbekannte Felder bleiben erlaubt (Vorwärtskompatibilität). */
  obj: (properties: Record<string, Schema>, required: string[] = []): Schema => ({
    type: "object",
    properties,
    required,
    additionalProperties: true,
  }),
  /** Objekt mit beliebigen Schlüsseln und einheitlichem Werttyp; optional Schema für die Schlüssel. */
  abbildung: (wert: Schema, schluessel?: Schema): Schema => ({ type: "object", additionalProperties: wert, ...(schluessel ? { propertyNames: schluessel } : {}) }),
  beliebig: (o: Opt = {}): Schema => ({ ...o }),
  datum: (): Schema => ({ type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
  /** Zeitpunkt UTC in ms. */
  zeit: (): Schema => ({ type: "integer", minimum: 0 }),
  /** ID-artiger String ohne Freitext (Beschwerden-Profil). */
  idString: (): Schema => ({ type: "string", pattern: "^[A-Za-z0-9_.:\\-]{1,80}$" }),
  position: (): Schema => ({ type: "string", pattern: "^[0-9A-Za-z]{2,64}$" }),
  /** Beliebige Inhalts-/Zeilen-ID (UUID oder Inhalts-ID wie "own-…"). */
  ref: (): Schema => ({ type: "string", minLength: 1, maxLength: 120 }),
} as const;

export interface Verstoss {
  pfad: string;
  meldung: string;
}

function typOk(t: string, v: unknown): boolean {
  switch (t) {
    case "string": return typeof v === "string";
    case "number": return typeof v === "number" && Number.isFinite(v);
    case "integer": return typeof v === "number" && Number.isInteger(v);
    case "boolean": return typeof v === "boolean";
    case "null": return v === null;
    case "array": return Array.isArray(v);
    case "object": return istObj(v);
    default: return false;
  }
}

export function validiere(schema: Schema, wert: unknown, pfad = "", aus: Verstoss[] = []): Verstoss[] {
  const melde = (meldung: string): void => void aus.push({ pfad: pfad || "/", meldung });
  if (schema.type !== undefined) {
    const ts = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!ts.some((t) => typOk(t, wert))) {
      melde(`Typ ${ts.join("|")} erwartet`);
      return aus;
    }
  }
  if (schema.const !== undefined && JSON.stringify(schema.const) !== JSON.stringify(wert)) melde("const verletzt");
  if (schema.enum && !schema.enum.some((e) => e === wert)) melde(`nicht in Aufzählung (${schema.enum.join(", ")})`);
  if (typeof wert === "number") {
    if (schema.minimum !== undefined && wert < schema.minimum) melde(`kleiner als ${schema.minimum}`);
    if (schema.maximum !== undefined && wert > schema.maximum) melde(`größer als ${schema.maximum}`);
  }
  if (typeof wert === "string") {
    if (schema.minLength !== undefined && wert.length < schema.minLength) melde("zu kurz");
    if (schema.maxLength !== undefined && wert.length > schema.maxLength) melde("zu lang");
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(wert)) melde("Muster verletzt");
  }
  if (Array.isArray(wert)) {
    if (schema.minItems !== undefined && wert.length < schema.minItems) melde("zu wenige Einträge");
    if (schema.maxItems !== undefined && wert.length > schema.maxItems) melde("zu viele Einträge");
    const it = schema.items;
    if (it) wert.forEach((w, i) => validiere(it, w, `${pfad}/${i}`, aus));
  }
  if (istObj(wert)) {
    for (const r of schema.required ?? []) {
      if (!(r in wert) || (wert as JsonObj)[r] === undefined) aus.push({ pfad: `${pfad}/${r}`, meldung: "Pflichtfeld fehlt" });
    }
    const props = schema.properties ?? {};
    const pn = schema.propertyNames;
    if (pn) {
      for (const k of Object.keys(wert)) {
        const kurz = k.slice(0, 20);
        if (pn.minLength !== undefined && k.length < pn.minLength) aus.push({ pfad: `${pfad}/${kurz}`, meldung: "Schlüssel zu kurz" });
        if (pn.maxLength !== undefined && k.length > pn.maxLength) aus.push({ pfad: `${pfad}/${kurz}`, meldung: "Schlüssel zu lang" });
        if (pn.pattern !== undefined && !new RegExp(pn.pattern).test(k)) aus.push({ pfad: `${pfad}/${kurz}`, meldung: "Schlüssel verletzt Muster" });
      }
    }
    for (const [k, v] of Object.entries(wert)) {
      const sub = props[k];
      if (sub) validiere(sub, v, `${pfad}/${k}`, aus);
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object")
        validiere(schema.additionalProperties, v, `${pfad}/${k}`, aus);
    }
  }
  return aus;
}
