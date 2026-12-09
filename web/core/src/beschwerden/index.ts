// WP4 Beschwerden-Engine (Port von tools/conditions_engine.py, Golden: web/tests/golden/).
export * from "./typen.ts";
export { dl, innerhalb1, norm, normKeep } from "./norm.ts";
export { ladeBeschwerdenDb } from "./db.ts";
export type { BeschwerdenDb } from "./db.ts";
export { abschnitte, erkenne, MAX_EINGABE, MAX_FUZZY_TOKEN } from "./erkennung.ts";
export { antwortenKomplett, bewerteAlle, bewerteEine, grenzenBerechnen, gueltigeAntwort, seitenWirkung } from "./bewertung.ts";
export type { BewertungsOptionen } from "./bewertung.ts";
export * from "./rueckfragen.ts";
