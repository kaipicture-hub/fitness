// Rückfragen-Logik (UI-nah, rein): sichtbare/offene Fragen, „Weiß ich nicht“, Vorbelegung aus Freitext, Profil -> aktive Beschwerden.
import { antwortenKomplett, grenzenBerechnen, gueltigeAntwort } from "./bewertung.ts";
import type { BeschwerdenDb } from "./db.ts";
import type { AktiveBeschwerde, Antworten, Beschwerde, Rueckfrage, SeiteWert, Treffer } from "./typen.ts";

/** Fragen, die bei den bisherigen Antworten sichtbar sind (`zeige_wenn` erfüllt; Antworten werden dabei konservativ ergänzt). */
export function sichtbareRueckfragen(c: Beschwerde, antworten?: Antworten | null): Rueckfrage[] {
  const voll = antwortenKomplett(c, antworten);
  return c.rueckfragen.filter((f) => voll[f.id] !== null);
}

/** Sichtbare Fragen ohne eigene gültige Antwort (Reihenfolge der Daten). Eine Antwort, die keine Option der Frage
 *  (mehr) ist, zählt als offen – die Frage wird erneut gestellt. */
export function offeneRueckfragen(c: Beschwerde, antworten?: Antworten | null): Rueckfrage[] {
  return sichtbareRueckfragen(c, antworten).filter((f) => gueltigeAntwort(f, antworten && Object.hasOwn(antworten, f.id) ? antworten[f.id] : undefined) === null);
}

export function naechsteRueckfrage(c: Beschwerde, antworten?: Antworten | null): Rueckfrage | null {
  return offeneRueckfragen(c, antworten)[0] ?? null;
}

/** Ist die gewählte Option „Weiß ich nicht“? Sie wirkt über die Regeln des Inhalts (`wenn` enthält meist „unklar“), NICHT
 *  über `standard`. `standard` gilt für unbeantwortete Fragen (A4.2): bei Herz-, Schwangerschafts- und OP-Fragen die
 *  strengste Option ohne Stopp-Zustand bzw. „Weiß ich nicht“, sonst nicht zwingend die strengste – die UI lässt
 *  sicherheitsrelevante Fragen daher nicht stillschweigend unbeantwortet. */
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

type ProfilZeile = { condition_id: string; seite?: SeiteWert | null; antworten?: Antworten | null; aktiv?: boolean; geloescht?: unknown };

/** Zeile des Beschwerden-Profils (WP3, `beschwerden`) -> aktive Beschwerde für `bewerteAlle`. Inaktive, gelöschte
 *  (Tombstone) und dem Inhalt unbekannte entfallen – Letztere MUSS die UI über `unbekannteAusProfil` anzeigen. */
export function aktiveAusProfil(db: BeschwerdenDb, zeilen: readonly ProfilZeile[]): AktiveBeschwerde[] {
  const out: AktiveBeschwerde[] = [];
  for (const z of zeilen) {
    if (z.geloescht === true || z.aktiv === false || !db.cond.has(z.condition_id)) continue;
    const ant = z.antworten && typeof z.antworten === "object" && !Array.isArray(z.antworten) ? z.antworten : null;
    out.push([z.condition_id, ant, z.seite ?? null]);
  }
  return out;
}

/** Aktive Profil-Einträge, deren Beschwerde-ID der Inhalt nicht (mehr) kennt. Sie dürfen nicht still entfallen:
 *  die UI zeigt „Beschwerde neu erfassen“ und wertet bis dahin konservativ (fail-safe). */
export function unbekannteAusProfil(db: BeschwerdenDb, zeilen: readonly ProfilZeile[]): string[] {
  return zeilen.filter((z) => z.geloescht !== true && z.aktiv !== false && !db.cond.has(z.condition_id)).map((z) => z.condition_id);
}
