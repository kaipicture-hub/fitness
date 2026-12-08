// Rückfragen-Logik (UI-nah, rein): sichtbare/offene Fragen, „Weiß ich nicht“, Vorbelegung aus Freitext, Profil -> aktive Beschwerden.
import { antwortenKomplett, grenzenBerechnen } from "./bewertung.ts";
import type { BeschwerdenDb } from "./db.ts";
import type { AktiveBeschwerde, Antworten, Beschwerde, Rueckfrage, SeiteWert, Treffer } from "./typen.ts";

/** Fragen, die bei den bisherigen Antworten sichtbar sind (`zeige_wenn` erfüllt; Antworten werden dabei konservativ ergänzt). */
export function sichtbareRueckfragen(c: Beschwerde, antworten?: Antworten | null): Rueckfrage[] {
  const voll = antwortenKomplett(c, antworten);
  return c.rueckfragen.filter((f) => voll[f.id] !== null);
}

/** Sichtbare Fragen ohne eigene Antwort (Reihenfolge der Daten). */
export function offeneRueckfragen(c: Beschwerde, antworten?: Antworten | null): Rueckfrage[] {
  return sichtbareRueckfragen(c, antworten).filter((f) => !antworten?.[f.id]);
}

export function naechsteRueckfrage(c: Beschwerde, antworten?: Antworten | null): Rueckfrage | null {
  return offeneRueckfragen(c, antworten)[0] ?? null;
}

/** Ist die gewählte Option „Weiß ich nicht“? Dann greift der konservative Standard der Frage. */
export function istUnklar(frage: Rueckfrage, optionId: string): boolean {
  return frage.optionen.some((o) => o.id === optionId && o.unklar === true);
}

/** Antwort setzen; `null` entfernt sie. Antworten auf nun versteckte Fragen werden entfernt (keine Altlasten im Profil). */
export function antwortSetzen(c: Beschwerde, antworten: Antworten | null | undefined, frageId: string, optionId: string | null): Record<string, string> {
  const neu: Record<string, string> = {};
  for (const [k, v] of Object.entries(antworten ?? {})) if (v) neu[k] = v;
  if (optionId === null) delete neu[frageId];
  else {
    const f = c.rueckfragen.find((x) => x.id === frageId);
    if (!f || !f.optionen.some((o) => o.id === optionId)) throw new Error(`Ungültige Antwort ${frageId}=${optionId}`);
    neu[frageId] = optionId;
  }
  const voll = antwortenKomplett(c, neu);
  for (const k of Object.keys(neu)) if (voll[k] === null) delete neu[k];
  return neu;
}

/** Vorbelegung aus der Erkennung als Antworten (nur Fragen/Optionen, die es gibt). */
export function vorbelegungAlsAntworten(c: Beschwerde, treffer: Pick<Treffer, "vorbelegung">): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of c.rueckfragen) {
    const o = treffer.vorbelegung[f.id];
    if (o && f.optionen.some((x) => x.id === o)) out[f.id] = o;
  }
  return out;
}

/** Stopp-/Hinweis-Banner (hinweis_global) der aktiven Regeln und Sperren (für F2: Stopp-Banner schränken die Liste ein). */
export function bannerFuer(c: Beschwerde, antworten?: Antworten | null): string[] {
  return grenzenBerechnen(c, antworten).banner;
}

/** Zeile des Beschwerden-Profils (WP3, `beschwerden`) -> aktive Beschwerde für `bewerteAlle`. Inaktive/unbekannte entfallen. */
export function aktiveAusProfil(db: BeschwerdenDb, zeilen: readonly { condition_id: string; seite?: SeiteWert | null; antworten?: Antworten | null; aktiv?: boolean; geloescht?: unknown }[]): AktiveBeschwerde[] {
  const out: AktiveBeschwerde[] = [];
  for (const z of zeilen) {
    if (z.aktiv === false || !db.cond.has(z.condition_id)) continue;
    out.push([z.condition_id, z.antworten ?? null, z.seite ?? null]);
  }
  return out;
}
