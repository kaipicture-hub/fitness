// Beschwerden erfassen: reine Logik (ohne DOM). Alles Medizinische kommt aus dem Inhaltspaket (conditions.json); hier
// steht nur die Mechanik: Rückfragen dürfen nie übersprungen werden (Auflage A4.2) – als Antwort gibt es „Weiß ich nicht“,
// und die wird STRENG ausgewertet (Option mit dem schlechtesten Ergebnis, aus der Engine berechnet, nicht aus `standard`).
import { beschwerden } from "@fitness/core";
import { appStore } from "../../lib/app.ts";
import type { Inhalt } from "../../lib/inhalt.ts";

export type Db = beschwerden.BeschwerdenDb;
export type Cond = beschwerden.Beschwerde;
export type Seite = beschwerden.SeiteWert;
export type Frage = beschwerden.Rueckfrage;

/** Marker im Profil: Die Frage wurde mit „Weiß ich nicht“ beantwortet (auch wenn die Frage keine eigene „unklar“-Option hat).
 *  Die Engine ignoriert den Schlüssel; die gespeicherte Antwort selbst ist die streng gewertete Option. */
export const UNKLAR_PRAEFIX = "unklar.";
export const MAX_FREITEXT = beschwerden.MAX_EINGABE;
export const UNKLAR = "unklar-gewaehlt";

export interface Entwurf {
  condId: string;
  seite: Seite | null;
  /** konkret gewählte Antworten {frage: option} */
  antworten: Record<string, string>;
  /** Fragen, die mit „Weiß ich nicht“ beantwortet wurden */
  unklar: Set<string>;
  /** Fragen, deren Antwort aus dem Freitext vorbelegt wurde (nur Anzeige) */
  vorbelegt: Set<string>;
  quelle: "chip" | "freitext" | "koerperkarte";
  /** bestätigte Stopp-Hinweise {hinweisId: Zeit} */
  stoppBestaetigt: Record<string, number>;
}

export const neuerEntwurf = (condId: string, quelle: Entwurf["quelle"]): Entwurf => ({
  condId, seite: null, antworten: {}, unklar: new Set(), vorbelegt: new Set(), quelle, stoppBestaetigt: {},
});

// ------------------------------------------------------------------ Hinweise (Stopp / Warnung / Info)
export type Stufe = "stopp" | "warnung" | "info";
export interface Hinweis {
  /** stabile ID: <beschwerde>.<regel> (Schlüssel für `stopp_bestaetigt`) */
  id: string;
  stufe: Stufe;
  text: string;
}
const STUFEN: Record<string, Stufe> = { stopp: "stopp", warnung: "warnung", info: "info" };

/** Hinweis-Banner der gerade geltenden Regeln. Der Inhalt hat sie als `hinweis_global` {stufe, text}; ältere Formate (nur Text) zählen als Warnung. */
export function hinweiseFuer(c: Cond, antworten: beschwerden.Antworten): Hinweis[] {
  const voll = beschwerden.antwortenKomplett(c, antworten);
  const out: Hinweis[] = [];
  for (const r of c.regeln) {
    const g = r.hinweis_global as unknown;
    if (!g) continue;
    if (!Object.entries(r.wenn).every(([q, opts]) => opts.includes(voll[q] ?? (null as never)))) continue;
    const roh = typeof g === "string" ? { stufe: "warnung", text: g } : (g as { stufe?: string; text?: string });
    if (!roh.text) continue;
    out.push({ id: `${c.id}.${r.id ?? String(out.length)}`, stufe: (roh.stufe && STUFEN[roh.stufe]) || "warnung", text: roh.text });
  }
  return out;
}

// ------------------------------------------------------------------ strenge Auswertung von „Weiß ich nicht“
const RANG: Record<string, number> = { ok: 0, vorsicht: 1, ausblenden: 2 };

/** Ergebnis einer Beschwerde über den ganzen Katalog (Übungen je Status; bei einseitigen Übungen zählt die bessere Seite wie in der Liste). */
export interface Auswirkung {
  ausblenden: string[];
  vorsicht: string[];
  gesamt: number;
}
export function auswirkung(inh: Inhalt, id: string, antworten: beschwerden.Antworten, seite: Seite | null): Auswirkung {
  const a: Auswirkung = { ausblenden: [], vorsicht: [], gesamt: 0 };
  if (!inh.db) return a;
  for (const b of beschwerden.bewerteAlle(inh.db, [[id, antworten, seite]], inh.katalog.filter((x) => !x.eigen))) {
    const x = inh.byId.get(b.id);
    if (!x || x.entfernt) continue;
    a.gesamt++;
    if (b.status === "ausblenden") a.ausblenden.push(b.id);
    else if (b.status === "vorsicht") a.vorsicht.push(b.id);
  }
  return a;
}

/** Strenge einer Antwortkombination: Stopp-Hinweise, dann ausgeblendete, dann vorsichtige Übungen, dann Warnungen, dann alle Hinweise. */
function strenge(inh: Inhalt, c: Cond, antworten: beschwerden.Antworten, seite: Seite | null): number[] {
  const hin = hinweiseFuer(c, antworten);
  let aus = 0;
  let vor = 0;
  for (const b of beschwerden.bewerteAlle(inh.db as Db, [[c.id, antworten, seite]], inh.katalog.filter((x) => !x.eigen))) {
    const r = RANG[b.status_schlechteste ?? b.status] ?? 2;
    if (r === 2) aus++;
    else if (r === 1) vor++;
  }
  return [hin.filter((x) => x.stufe === "stopp").length, aus, vor, hin.filter((x) => x.stufe === "warnung").length, hin.length];
}
const vergleiche = (a: number[], b: number[]): number => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
};

/** Die streng gewertete Option einer Frage (die mit dem schlechtesten Ergebnis bei den übrigen Antworten). Hat die Frage eine eigene
 *  „Weiß ich nicht“-Option, gilt diese (der Inhalt wertet sie selbst). Gleichstand: erste Option. */
export function strengsteOption(inh: Inhalt, c: Cond, frage: Frage, seite: Seite | null, antworten: Record<string, string>): string {
  const eigene = frage.optionen.find((o) => o.unklar === true);
  if (eigene) return eigene.id;
  let beste = frage.optionen[0]!.id;
  let wert: number[] | null = null;
  for (const o of frage.optionen) {
    const w = strenge(inh, c, { ...antworten, [frage.id]: o.id }, seite);
    if (wert === null || vergleiche(w, wert) > 0) {
      wert = w;
      beste = o.id;
    }
  }
  return beste;
}

/** Konkrete Antworten + „Weiß ich nicht“ (streng aufgelöst) → vollständige Antworten für die Engine. */
export function aufgeloest(inh: Inhalt, c: Cond, e: Pick<Entwurf, "antworten" | "unklar" | "seite">): Record<string, string> {
  const out: Record<string, string> = { ...e.antworten };
  if (e.unklar.size === 0 || !inh.db) return out;
  for (let durchgang = 0; durchgang < 3; durchgang++) {
    let geaendert = false;
    for (const f of c.rueckfragen) {
      if (!e.unklar.has(f.id)) continue;
      const rest = { ...out };
      delete rest[f.id];
      const o = strengsteOption(inh, c, f, e.seite, rest);
      if (out[f.id] !== o) {
        out[f.id] = o;
        geaendert = true;
      }
    }
    if (!geaendert) break;
  }
  return out;
}

export interface Fortschritt {
  sichtbar: Frage[];
  offen: Frage[];
  antworten: Record<string, string>;
}
/** Sichtbare Fragen (zeige_wenn) und die davon noch offenen. Eine Frage ist erst beantwortet, wenn eine Option oder „Weiß ich nicht“ gewählt ist – `standard` zählt nie. */
export function fortschritt(inh: Inhalt, c: Cond, e: Entwurf): Fortschritt {
  const antworten = aufgeloest(inh, c, e);
  const sichtbar = beschwerden.sichtbareRueckfragen(c, antworten);
  const offen = sichtbar.filter((f) => !e.unklar.has(f.id) && beschwerden.gueltigeAntwort(f, e.antworten[f.id]) === null);
  return { sichtbar, offen, antworten };
}

/** Antwort setzen (Option oder `UNKLAR`); Antworten auf nun versteckte Fragen entfallen. */
export function setzeAntwort(inh: Inhalt, c: Cond, e: Entwurf, frageId: string, optionId: string): void {
  e.vorbelegt.delete(frageId);
  if (optionId === UNKLAR) {
    e.unklar.add(frageId);
    delete e.antworten[frageId];
  } else {
    e.unklar.delete(frageId);
    e.antworten = beschwerden.antwortSetzen(c, e.antworten, frageId, optionId);
  }
  bereinige(inh, c, e);
}
/** Entfernt Antworten und Marker versteckter Fragen. */
export function bereinige(inh: Inhalt, c: Cond, e: Entwurf): void {
  const sicht = new Set(fortschritt(inh, c, e).sichtbar.map((f) => f.id));
  for (const k of Object.keys(e.antworten)) if (!sicht.has(k)) delete e.antworten[k];
  for (const k of [...e.unklar]) if (!sicht.has(k)) e.unklar.delete(k);
  for (const k of [...e.vorbelegt]) if (!sicht.has(k)) e.vorbelegt.delete(k);
}

/** Entwurf aus einem Treffer der Freitext-Erkennung (Seite und Antworten aus dem Text vorbelegt, bleiben änderbar). */
export function entwurfAusTreffer(c: Cond, tr: beschwerden.Treffer, quelle: Entwurf["quelle"]): Entwurf {
  const e = neuerEntwurf(c.id, quelle);
  if (c.seitenbezogen && tr.seite && !tr.rueckfrage_seite && ["links", "rechts", "beide"].includes(tr.seite)) e.seite = tr.seite;
  e.antworten = beschwerden.vorbelegungAlsAntworten(c, tr);
  for (const k of Object.keys(e.antworten)) e.vorbelegt.add(k);
  return e;
}

// ------------------------------------------------------------------ Speichern / Profil
export interface ProfilZeile {
  id: string;
  condition_id: string;
  seite: Seite;
  antworten: Record<string, string>;
  aktiv: boolean;
  quelle?: Entwurf["quelle"];
  erfasst_am?: number;
  geaendert_am?: number;
  content_version?: string;
  stopp_bestaetigt?: Record<string, number>;
}
export function profilZeilen(): ProfilZeile[] {
  return appStore().alle("beschwerden") as unknown as ProfilZeile[];
}
export const antwortenOhneMarker = (a: Record<string, string> | undefined): Record<string, string> =>
  Object.fromEntries(Object.entries(a ?? {}).filter(([k]) => !k.startsWith(UNKLAR_PRAEFIX)));
export const unklarAusProfil = (a: Record<string, string> | undefined): Set<string> =>
  new Set(Object.keys(a ?? {}).filter((k) => k.startsWith(UNKLAR_PRAEFIX)).map((k) => k.slice(UNKLAR_PRAEFIX.length)));

export function entwurfAusZeile(z: ProfilZeile): Entwurf {
  const e = neuerEntwurf(z.condition_id, z.quelle ?? "chip");
  e.seite = z.seite;
  const unklar = unklarAusProfil(z.antworten);
  e.antworten = antwortenOhneMarker(z.antworten);
  // streng aufgelöst gespeicherte Antworten werden wieder als „Weiß ich nicht“ gezeigt
  for (const k of unklar) {
    e.unklar.add(k);
    delete e.antworten[k];
  }
  e.stoppBestaetigt = { ...(z.stopp_bestaetigt ?? {}) };
  return e;
}

export const versionText = (inh: Inhalt): string => inh.version.replace(/[^A-Za-z0-9_.:+-]/g, "_").slice(0, 64) || "unbekannt";

/** Speichert die Beschwerde (neu oder – bei gleicher Beschwerde und Seite oder gegebener `id` – ersetzend). Gibt die Zeilen-ID zurück. */
export function speichere(inh: Inhalt, e: Entwurf, id?: string): string {
  const c = inh.db?.cond.get(e.condId);
  if (!c || (c.seitenbezogen && !e.seite)) throw new Error("Beschwerde unvollständig");
  const voll = aufgeloest(inh, c, e);
  const antworten: Record<string, string> = {};
  for (const f of beschwerden.sichtbareRueckfragen(c, voll)) {
    const w = voll[f.id];
    if (w) antworten[f.id] = w;
  }
  for (const k of e.unklar) if (k in antworten) antworten[UNKLAR_PRAEFIX + k] = "1";
  const jetzt = Date.now();
  const seite: Seite = e.seite ?? "beide";
  const s = appStore();
  const vorhanden = id ?? profilZeilen().find((z) => z.condition_id === e.condId && z.seite === seite && z.aktiv !== false)?.id;
  const stopp = { ...e.stoppBestaetigt };
  const gelten = new Set(hinweiseFuer(c, voll).map((x) => x.id));
  for (const k of Object.keys(stopp)) if (!gelten.has(k)) delete stopp[k];
  if (vorhanden) {
    s.aendere("beschwerden", vorhanden, { condition_id: e.condId, seite, antworten, aktiv: true, geaendert_am: jetzt, content_version: versionText(inh), stopp_bestaetigt: stopp });
    return vorhanden;
  }
  return s.einfuegen("beschwerden", { condition_id: e.condId, seite, antworten, aktiv: true, quelle: e.quelle, erfasst_am: jetzt, geaendert_am: jetzt, content_version: versionText(inh), stopp_bestaetigt: stopp });
}

export function bestaetigeStopp(zeileId: string, hinweisId: string): void {
  const z = appStore().hole("beschwerden", zeileId) as unknown as ProfilZeile | undefined;
  if (!z) return;
  appStore().aendere("beschwerden", zeileId, { stopp_bestaetigt: { ...(z.stopp_bestaetigt ?? {}), [hinweisId]: Date.now() } });
}
export function loescheBeschwerde(zeileId: string): void {
  appStore().loesche("beschwerden", zeileId);
}

// ------------------------------------------------------------------ Körperkarte: Muskel → Bereich → Beschwerden
/** Bereiche (Regionen des Inhalts), die diesen Muskel der Körperkarte enthalten. */
export function regionenFuerMuskel(db: Db, muskelId: string): beschwerden.Region[] {
  return db.quelle.regionen.filter((r) => r.koerperkarte?.includes(muskelId));
}
/** Bereiche ohne Muskel auf der Karte (z. B. Herz/Kreislauf, Atemwege): als Liste neben der Karte. */
export function regionenOhneKarte(db: Db): beschwerden.Region[] {
  return db.quelle.regionen.filter((r) => !r.koerperkarte?.length && db.quelle.conditions.some((c) => c.region?.includes(r.id)));
}
/** Beschwerden eines Bereichs; die allgemeine („…-sonstiges“) getrennt, als Antwort auf „Nichts davon / weiß ich nicht“. */
export function beschwerdenFuerRegion(db: Db, regionId: string): { liste: Cond[]; allgemein: Cond | null } {
  const r = db.reg.get(regionId);
  const alle = db.quelle.conditions.filter((c) => c.region?.includes(regionId));
  const allg = r?.generisch_condition ? (db.cond.get(r.generisch_condition) ?? null) : null;
  return { liste: alle.filter((c) => c !== allg), allgemein: allg };
}
