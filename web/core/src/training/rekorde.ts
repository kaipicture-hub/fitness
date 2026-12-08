/**
 * Persönliche Rekorde (PR) je Übung. Cache-Schlüssel `rekorde:<uebung_id>` (datenmodell.md §5), nie synchronisiert.
 *
 * Arten (`PrArt`):
 *   max_gewicht        höchste effektive Last (gewicht_wdh, zeit_gewicht, distanz_gewicht); wdh/koerpergewicht_plus: höchstes Zusatzgewicht > 0
 *   max_wdh_je_gewicht meiste Wdh bei gleichem Gewicht (Schlüssel = Last bzw. Zusatz/Hilfe in kg, bei Körpergewicht ohne Zusatz „0“)
 *   max_e1rm           höchstes geschätztes 1RM (gewicht_wdh, wdh, koerpergewicht_plus; Last aus effektiver Last, Gültigkeitsbereich siehe e1rm.ts)
 *   max_satzvolumen    größtes Satzvolumen (Last × Wdh; zeit_gewicht kg·s; distanz_gewicht kg·m)
 *   max_zeit           längste Zeit (zeit, zeit_cardio)
 *   max_distanz        größte Distanz (distanz_zeit)
 *   beste_pace         schnellste Pace s/km (distanz_zeit, ab 100 m; kleiner = besser)
 *   min_hilfe          geringste Hilfe bei ≥ 1 Wdh (assistiert; kleiner = besser)
 *
 * Regeln: nur erledigte Sätze, nicht Aufwärmsätze. Ein PR ist eine echte Verbesserung (strikt) gegenüber einem bestehenden
 * Rekord derselben Art – gleichziehen zählt nicht. Hat die Übung noch keinen Rekord (erster Satz), gibt es keine Meldung,
 * der Satz setzt nur die Basis. `max_wdh_je_gewicht` meldet nur, wenn es für genau dieses Gewicht schon einen Rekord gab
 * (neue, höhere Last meldet `max_gewicht`).
 */
import type { GewichtModus, SatzTyp, TrackingTyp } from "../model/types.ts";
import { e1rm } from "./e1rm.ts";
import type { E1rmFormel } from "./e1rm.ts";
import { paceSekProKm } from "./einheiten.ts";
import { effektiveLast, satzVolumen } from "./last.ts";
import { istZahl, runde } from "./typen.ts";
import type { SatzWerte, UebungsProfil, Zahl } from "./typen.ts";

export type PrArt = "max_gewicht" | "max_wdh_je_gewicht" | "max_e1rm" | "max_satzvolumen" | "max_zeit" | "max_distanz" | "beste_pace" | "min_hilfe";

export interface RekordEintrag { wert: number; satz_id: string; datum: string }
export interface Rekorde {
  max_gewicht?: RekordEintrag;
  /** Schlüssel: Gewicht in kg als String, z. B. "47.5". */
  max_wdh_je_gewicht?: Record<string, RekordEintrag>;
  max_e1rm?: RekordEintrag;
  max_satzvolumen?: RekordEintrag;
  max_zeit?: RekordEintrag;
  max_distanz?: RekordEintrag;
  beste_pace?: RekordEintrag;
  min_hilfe?: RekordEintrag;
}

/** Ein Satz samt dem, was für Rekorde nötig ist. */
export interface RekordSatz extends SatzWerte {
  id: string;
  /** Datum des Trainings (YYYY-MM-DD). */
  datum: string;
  /** Zeitpunkt des Abschlusses (ms) für stabile Reihenfolge am selben Tag. */
  erledigt_am?: Zahl;
  satz_typ?: SatzTyp;
  /** Snapshot-Gewichtsmodus des Satzes. */
  gewicht_modus?: GewichtModus | null;
  /** Körpergewicht des Trainings (`workouts.koerpergewicht_kg`), sonst letzter Körperwert. */
  koerpergewicht_kg?: Zahl;
}

export interface PrTreffer {
  art: PrArt;
  wert: number;
  /** Bisheriger Rekord (`undefined`, wenn es für diese Art/dieses Gewicht keinen gab). */
  vorher?: number;
  /** Nur max_wdh_je_gewicht: das Gewicht. */
  gewicht_kg?: number;
  satz_id: string;
}

export interface RekordOptionen { formel?: E1rmFormel; mitReserve?: boolean }

export const gewichtSchluessel = (kg: number): string => String(runde(kg, 0.01));
const MIN_PACE_DISTANZ_M = 100;

/** Zählt der Satz für Rekorde/Volumen? */
export function zaehltAlsArbeitssatz(satz: { erledigt?: boolean | null; satz_typ?: SatzTyp }): boolean {
  return satz.erledigt === true && satz.satz_typ !== "aufwaerm";
}

interface Kandidat { art: PrArt; wert: number; schluessel?: string; kleiner?: boolean }

/** Alle Werte, die der Satz für Rekorde anbietet. */
export function rekordKandidaten(profil: UebungsProfil, satz: RekordSatz, opt: RekordOptionen = {}): Kandidat[] {
  const t: TrackingTyp = profil.tracking;
  const k: Kandidat[] = [];
  const l = effektiveLast(profil, satz, satz.koerpergewicht_kg, satz.gewicht_modus).last_kg;
  const wdh = istZahl(satz.wdh) && satz.wdh >= 1 ? satz.wdh : null;
  const e1 = (last: number | null): void => {
    if (last !== null && wdh !== null) {
      const v = e1rm(last, wdh, { formel: opt.formel, rir: satz.rir, mitReserve: opt.mitReserve });
      if (v !== null) k.push({ art: "max_e1rm", wert: v });
    }
  };
  const vol = satzVolumen(profil, satz, satz.koerpergewicht_kg, satz.gewicht_modus);
  if (vol !== null) k.push({ art: "max_satzvolumen", wert: vol });
  switch (t) {
    case "gewicht_wdh":
      if (l !== null && l > 0) {
        k.push({ art: "max_gewicht", wert: l });
        if (wdh !== null) k.push({ art: "max_wdh_je_gewicht", wert: wdh, schluessel: gewichtSchluessel(l) });
        e1(l);
      }
      break;
    case "wdh":
    case "koerpergewicht_plus": {
      const z = istZahl(satz.zusatz_kg) && satz.zusatz_kg > 0 ? satz.zusatz_kg : 0;
      if (z > 0) k.push({ art: "max_gewicht", wert: z });
      if (wdh !== null) k.push({ art: "max_wdh_je_gewicht", wert: wdh, schluessel: gewichtSchluessel(z) });
      e1(l);
      break;
    }
    case "assistiert":
      if (wdh !== null && istZahl(satz.hilfe_kg)) {
        k.push({ art: "min_hilfe", wert: satz.hilfe_kg, kleiner: true });
        k.push({ art: "max_wdh_je_gewicht", wert: wdh, schluessel: gewichtSchluessel(satz.hilfe_kg) });
      }
      break;
    case "zeit":
    case "zeit_cardio":
      if (istZahl(satz.zeit_s) && satz.zeit_s > 0) k.push({ art: "max_zeit", wert: satz.zeit_s });
      break;
    case "zeit_gewicht":
    case "distanz_gewicht":
      if (l !== null && l > 0) k.push({ art: "max_gewicht", wert: l });
      break;
    case "distanz_zeit":
      if (istZahl(satz.distanz_m) && satz.distanz_m > 0) {
        k.push({ art: "max_distanz", wert: satz.distanz_m });
        if (satz.distanz_m >= MIN_PACE_DISTANZ_M && istZahl(satz.zeit_s)) {
          const p = paceSekProKm(satz.distanz_m, satz.zeit_s);
          if (p !== null) k.push({ art: "beste_pace", wert: runde(p, 0.1), kleiner: true });
        }
      }
      break;
  }
  return k;
}

const besser = (neu: number, alt: number, kleiner?: boolean): boolean => (kleiner ? neu < alt - 1e-9 : neu > alt + 1e-9);

function leer(r: Rekorde): boolean {
  return Object.keys(r).length === 0;
}

/**
 * Prüft einen neu erledigten Satz gegen den Rekord-Stand. Gibt Treffer (für Toast) und den neuen Stand zurück;
 * `rekorde` selbst wird nicht verändert.
 */
export function pruefeRekorde(profil: UebungsProfil, rekorde: Rekorde, satz: RekordSatz, opt: RekordOptionen = {}): { treffer: PrTreffer[]; rekorde: Rekorde } {
  const neu: Rekorde = { ...rekorde, ...(rekorde.max_wdh_je_gewicht ? { max_wdh_je_gewicht: { ...rekorde.max_wdh_je_gewicht } } : {}) };
  if (!zaehltAlsArbeitssatz(satz)) return { treffer: [], rekorde: neu };
  const hatBasis = !leer(rekorde);
  const treffer: PrTreffer[] = [];
  const eintrag = (wert: number): RekordEintrag => ({ wert, satz_id: satz.id, datum: satz.datum });
  const kandidaten = rekordKandidaten(profil, satz, opt);
  for (const c of kandidaten) {
    if (c.art === "max_wdh_je_gewicht") {
      const m = (neu.max_wdh_je_gewicht ??= {});
      const alt = m[c.schluessel as string];
      if (!alt || besser(c.wert, alt.wert)) {
        if (alt && hatBasis) treffer.push({ art: c.art, wert: c.wert, vorher: alt.wert, gewicht_kg: Number(c.schluessel), satz_id: satz.id });
        m[c.schluessel as string] = eintrag(c.wert);
      }
      continue;
    }
    let alt = neu[c.art as Exclude<PrArt, "max_wdh_je_gewicht">];
    // Körpergewichtsübung: das erste Zusatzgewicht schlägt „ohne Zusatz“ (Basis 0 kg)
    if (!alt && c.art === "max_gewicht" && hatBasis && (profil.tracking === "wdh" || profil.tracking === "koerpergewicht_plus")) alt = { wert: 0, satz_id: "", datum: "" };
    if (!alt || besser(c.wert, alt.wert, c.kleiner)) {
      if (alt && hatBasis) treffer.push({ art: c.art, wert: c.wert, vorher: alt.wert, satz_id: satz.id });
      (neu as Record<string, RekordEintrag>)[c.art] = eintrag(c.wert);
    }
  }
  return { treffer, rekorde: neu };
}

/** Stabile Reihenfolge: Datum, Abschlusszeit, ID. */
export function sortiereSaetze<T extends { datum: string; erledigt_am?: Zahl; id: string }>(saetze: readonly T[]): T[] {
  return [...saetze].sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : (a.erledigt_am ?? 0) - (b.erledigt_am ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
}

/** Baut den Rekord-Stand einer Übung aus allen Sätzen neu auf (nach Bearbeiten/Löschen, Inhalts- oder Profilwechsel). */
export function berechneRekorde(profil: UebungsProfil, saetze: readonly RekordSatz[], opt: RekordOptionen = {}): Rekorde {
  let r: Rekorde = {};
  for (const s of sortiereSaetze(saetze)) r = pruefeRekorde(profil, r, s, opt).rekorde;
  return r;
}

/** Für den Verlauf: welche Sätze waren zum Zeitpunkt ihres Abschlusses ein PR (Satz-ID → Arten). */
export function prSaetze(profil: UebungsProfil, saetze: readonly RekordSatz[], opt: RekordOptionen = {}): Map<string, PrArt[]> {
  const out = new Map<string, PrArt[]>();
  let r: Rekorde = {};
  for (const s of sortiereSaetze(saetze)) {
    const res = pruefeRekorde(profil, r, s, opt);
    r = res.rekorde;
    if (res.treffer.length) out.set(s.id, res.treffer.map((t) => t.art));
  }
  return out;
}
