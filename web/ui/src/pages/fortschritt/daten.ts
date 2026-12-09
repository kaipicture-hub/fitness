// Datenschicht „Fortschritt“ (WP10e): ein Index über alle beendeten Trainings, einmal je Datenstand aufgebaut.
// Gerechnet wird ausschließlich mit den Core-Funktionen aus WP6 (Rekorde, e1RM, effektive Last, Volumen, Streak).
import {
  addiereTage, berechneRekorde, e1rm, effektiveLast, modusFaktor, prSaetze, satzVolumen, volumenJeMuskel, wochenStart, zaehltAlsArbeitssatz,
  type PrArt, type RekordSatz, type Rekorde, type UebungsProfil, type VolumenJeMuskel,
} from "@fitness/core";
import { appStore, beiAenderung } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { profilVon } from "../uebungen/verlauf.ts";

type Zeile = Record<string, any>;

export interface FSatz extends RekordSatz {
  tracking?: import("@fitness/core").TrackingTyp;
  uebung_id: string;
  workout_id: string;
  position: string;
}
export interface Index {
  /** beendete Trainings, älteste zuerst */
  workouts: Zeile[];
  proTag: Map<string, Zeile[]>;
  /** Trainingstage, aufsteigend */
  tage: string[];
  /** erledigte Sätze ohne Aufwärmen, alle Übungen */
  saetze: FSatz[];
  nachUebung: Map<string, FSatz[]>;
  saetzeJeWorkout: Map<string, number>;
}

let cache: Index | null = null;
let abonniert = false;
const rekordCache = new Map<string, { rekorde: Rekorde; prs: Map<string, PrArt[]> }>();

export function index(): Index {
  if (!abonniert) {
    abonniert = true;
    beiAenderung(() => {
      cache = null;
      rekordCache.clear();
    });
  }
  if (cache) return cache;
  const s = appStore();
  const workouts = (s.alle("workouts", { sichtbar: true }) as Zeile[])
    .filter((w) => w["status"] === "beendet")
    .sort((a, b) => (a["datum"] < b["datum"] ? -1 : a["datum"] > b["datum"] ? 1 : a["gestartet_am"] - b["gestartet_am"]));
  const nachId = new Map(workouts.map((w) => [w["id"] as string, w]));
  const wuUebung = new Map<string, string>();
  for (const w of s.alle("workout_uebungen", { sichtbar: true }) as Zeile[]) wuUebung.set(w["id"], w["uebung_id"]);
  const saetze: FSatz[] = [];
  const nachUebung = new Map<string, FSatz[]>();
  const saetzeJeWorkout = new Map<string, number>();
  for (const z of s.alle("saetze", { sichtbar: true }) as Zeile[]) {
    if (!zaehltAlsArbeitssatz(z as never)) continue;
    const w = nachId.get(z["workout_id"]);
    const uid = wuUebung.get(z["workout_uebung_id"]);
    if (!w || !uid) continue;
    const f = { ...z, id: z["id"], datum: w["datum"], koerpergewicht_kg: w["koerpergewicht_kg"], uebung_id: uid, workout_id: z["workout_id"], position: z["position"] } as FSatz;
    saetze.push(f);
    let l = nachUebung.get(uid);
    if (!l) nachUebung.set(uid, (l = []));
    l.push(f);
    saetzeJeWorkout.set(f.workout_id, (saetzeJeWorkout.get(f.workout_id) ?? 0) + 1);
  }
  const proTag = new Map<string, Zeile[]>();
  for (const w of workouts) {
    const l = proTag.get(w["datum"]);
    if (l) l.push(w);
    else proTag.set(w["datum"], [w]);
  }
  cache = { workouts, proTag, tage: [...proTag.keys()], saetze, nachUebung, saetzeJeWorkout };
  return cache;
}

export const hatTrainings = (): boolean => index().workouts.length > 0;

// ------------------------------------------------------------------ Übersicht
export interface Woche {
  start: string;
  trainings: number;
  saetze: number;
  /** Summe der effektiven Last × Wdh (kg) aus Core `satzVolumen`, nur Gewichtsübungen */
  volumenKg: number;
}

/** Die letzten `n` Wochen (Mo–So), älteste zuerst, einschließlich der laufenden. Leere Wochen bleiben als Null erhalten. */
export function wochen(inh: Inhalt, heute: string, n: number): Woche[] {
  const ix = index();
  const ende = wochenStart(heute);
  const start = addiereTage(ende, -7 * (n - 1));
  const liste: Woche[] = [];
  const nachStart = new Map<string, Woche>();
  for (let i = 0; i < n; i++) {
    const w: Woche = { start: addiereTage(start, 7 * i), trainings: 0, saetze: 0, volumenKg: 0 };
    liste.push(w);
    nachStart.set(w.start, w);
  }
  for (const d of ix.tage) {
    if (d < start) continue;
    const w = nachStart.get(wochenStart(d));
    if (w) w.trainings += ix.proTag.get(d)!.length;
  }
  for (const z of ix.saetze) {
    if (z.datum < start) continue;
    const w = nachStart.get(wochenStart(z.datum));
    if (!w) continue;
    w.saetze++;
    const x = inh.byId.get(z.uebung_id);
    if (!x) continue;
    const v = satzVolumen(profilVon(x), z, z.koerpergewicht_kg, z.gewicht_modus);
    if (v) w.volumenKg += v;
  }
  return liste;
}

export interface PrEintrag { satz: FSatz; uebungId: string; arten: PrArt[] }
/** Neueste Rekorde (je Übung der jüngste PR-Satz), höchstens `max`. */
export function letztePrs(inh: Inhalt, heute: string, max: number, tage = 90): PrEintrag[] {
  const ix = index();
  const grenze = addiereTage(heute, -tage);
  const liste: PrEintrag[] = [];
  for (const [uid, saetze] of ix.nachUebung) {
    const x = inh.byId.get(uid);
    if (!x || !saetze.some((z) => z.datum >= grenze)) continue;
    const { prs } = rekorde(x);
    let beste: PrEintrag | null = null;
    for (const z of saetze) {
      const arten = prs.get(z.id);
      if (!arten || z.datum < grenze) continue;
      if (!beste || z.datum > beste.satz.datum || (z.datum === beste.satz.datum && (z.erledigt_am ?? 0) >= (beste.satz.erledigt_am ?? 0))) beste = { satz: z, uebungId: uid, arten };
    }
    if (beste) liste.push(beste);
  }
  liste.sort((a, b) => (a.satz.datum < b.satz.datum ? 1 : a.satz.datum > b.satz.datum ? -1 : (b.satz.erledigt_am ?? 0) - (a.satz.erledigt_am ?? 0)));
  return liste.slice(0, max);
}

// ------------------------------------------------------------------ Kraft
export function rekorde(x: UiUebung): { rekorde: Rekorde; prs: Map<string, PrArt[]> } {
  index();
  let r = rekordCache.get(x.id);
  if (!r) {
    const saetze = index().nachUebung.get(x.id) ?? [];
    const profil = profilVon(x);
    r = { rekorde: berechneRekorde(profil, saetze), prs: prSaetze(profil, saetze) };
    rekordCache.set(x.id, r);
  }
  return r;
}

export interface TrainierteUebung { x: UiUebung; saetze: number; letztes: string; trainings: number }
export function trainierteUebungen(inh: Inhalt): TrainierteUebung[] {
  const out: TrainierteUebung[] = [];
  for (const [uid, saetze] of index().nachUebung) {
    const x = inh.byId.get(uid);
    if (!x) continue;
    let letztes = "";
    const tage = new Set<string>();
    for (const z of saetze) {
      tage.add(z.datum);
      if (z.datum > letztes) letztes = z.datum;
    }
    out.push({ x, saetze: saetze.length, letztes, trainings: tage.size });
  }
  out.sort((a, b) => (a.letztes < b.letztes ? 1 : a.letztes > b.letztes ? -1 : b.saetze - a.saetze));
  return out;
}

export interface SerienPunkt { datum: string; wert: number; pr: boolean }
export interface Serie {
  /** e1rm = geschätztes 1RM aus Core; sonst Ersatzgröße je Trackingtyp */
  art: "e1rm" | "gewicht" | "wdh" | "zeit" | "distanz";
  punkte: SerienPunkt[];
}

/** Bester Wert je Trainingstag. e1RM, wenn der Typ ein Gewicht hat und mindestens ein Satz 1–10 Wdh zählt; sonst die passende Hauptgröße. */
export function serie(x: UiUebung): Serie {
  const saetze = index().nachUebung.get(x.id) ?? [];
  const profil: UebungsProfil = profilVon(x);
  const { prs } = rekorde(x);
  const nachTag = new Map<string, { wert: number; pr: boolean }>();
  const setze = (z: FSatz, v: number | null | undefined): void => {
    if (v === null || v === undefined || !Number.isFinite(v)) return;
    const e = nachTag.get(z.datum);
    const pr = prs.has(z.id);
    if (!e) nachTag.set(z.datum, { wert: v, pr });
    else {
      if (v > e.wert) e.wert = v;
      if (pr) e.pr = true;
    }
  };
  const gewichtig = profil.tracking === "gewicht_wdh" || profil.tracking === "koerpergewicht_plus" || profil.tracking === "assistiert" || profil.tracking === "wdh";
  let art: Serie["art"] = "e1rm";
  if (gewichtig) for (const z of saetze) setze(z, z.wdh ? e1rm(effektiveLast(profil, z, z.koerpergewicht_kg, z.gewicht_modus).last_kg ?? 0, z.wdh) : null);
  if (nachTag.size === 0) {
    switch (profil.tracking) {
      case "zeit": case "zeit_gewicht": art = "zeit"; for (const z of saetze) setze(z, z.zeit_s); break;
      case "distanz_zeit": case "distanz_gewicht": art = "distanz"; for (const z of saetze) setze(z, z.distanz_m); break;
      case "wdh": case "koerpergewicht_plus": art = "wdh"; for (const z of saetze) setze(z, z.wdh); break;
      default: art = "gewicht"; for (const z of saetze) setze(z, effektiveLast(profil, z, z.koerpergewicht_kg, z.gewicht_modus).last_kg);
    }
  }
  const punkte = [...nachTag.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([datum, v]) => ({ datum, wert: v.wert, pr: v.pr }));
  return { art, punkte };
}

export const beideHanteln = (x: UiUebung): boolean => modusFaktor(profilVon(x).gewicht_eingabe) === 2;

// ------------------------------------------------------------------ Muskelvolumen
export interface MuskelWoche {
  start: string;
  /** gewichtete Sätze je Muskel (Haupt 1,0 / Neben 0,5), Core `volumenJeMuskel` */
  gesamt: VolumenJeMuskel;
  /** davon als Hauptmuskel (nur `primary` gezählt) */
  haupt: VolumenJeMuskel;
  saetze: number;
}
export function muskelWoche(inh: Inhalt, datum: string): MuskelWoche {
  const start = wochenStart(datum);
  const ende = addiereTage(start, 6);
  const saetze = index().saetze.filter((z) => z.datum >= start && z.datum <= ende);
  const roh = saetze.map((z) => ({ uebung_id: z.uebung_id, datum: z.datum, satz_typ: z.satz_typ, erledigt: z.erledigt, tracking: z.tracking }));
  const hint = (id: string) => inh.byId.get(id)?.muscles_hint;
  return {
    start,
    gesamt: volumenJeMuskel(roh, hint),
    haupt: volumenJeMuskel(roh, (id) => ({ primary: hint(id)?.primary })),
    saetze: saetze.length,
  };
}
