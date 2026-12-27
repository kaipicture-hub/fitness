// Trainingslogik der UI (WP10c): Workout im Store anlegen, Sätze führen, PR prüfen, Pause bestimmen, beenden.
// Alles liegt im Store (übersteht App-Kill); die Rechenregeln kommen aus dem Core (WP6), hier steht keine eigene Fachlogik.
import {
  berechneRekorde, pruefeRekorde, validiereSatz, pauseDauer, prSaetze, satzVolumen, sortiereSaetze, scheibenFuerSatz, wochenStreak,
  settingStandard, type PrTreffer, type Rekorde, type RekordSatz, type Scheibenkonfig, type TrackingTyp,
} from "@fitness/core";
import { appStore, aktuellerOrt, uebungsEinst } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { profilVon } from "../uebungen/verlauf.ts";
import type { Satz, Workout, WorkoutUebung } from "@fitness/core";

export type Feld = "gewicht_kg" | "wdh" | "zusatz_kg" | "hilfe_kg" | "zeit_s" | "distanz_m";

export interface FeldDef { feld: Feld; einheit: string; schritt: number; min: number; max: number; dez: number }

/** Eingabefelder je Tracking-Typ in Anzeigereihenfolge (Core `TRACKING`: Pflicht + sinnvolle Option). */
export const FELDER: Record<TrackingTyp, Feld[]> = {
  gewicht_wdh: ["gewicht_kg", "wdh"],
  wdh: ["wdh", "zusatz_kg"],
  koerpergewicht_plus: ["zusatz_kg", "wdh"],
  assistiert: ["hilfe_kg", "wdh"],
  zeit: ["zeit_s"],
  zeit_gewicht: ["gewicht_kg", "zeit_s"],
  distanz_zeit: ["distanz_m", "zeit_s"],
  distanz_gewicht: ["distanz_m", "gewicht_kg"],
  zeit_cardio: ["zeit_s"],
};

const STANDARD: Record<TrackingTyp, Partial<Record<Feld, number>>> = {
  gewicht_wdh: { gewicht_kg: 20, wdh: 10 },
  wdh: { wdh: 10, zusatz_kg: 0 },
  koerpergewicht_plus: { zusatz_kg: 0, wdh: 8 },
  assistiert: { hilfe_kg: 20, wdh: 8 },
  zeit: { zeit_s: 30 },
  zeit_gewicht: { gewicht_kg: 10, zeit_s: 30 },
  distanz_zeit: { distanz_m: 1000, zeit_s: 300 },
  distanz_gewicht: { distanz_m: 20, gewicht_kg: 40 },
  zeit_cardio: { zeit_s: 600 },
};

/** Ohne Gewichtsvorschlag: ohne Verlauf und Plangewicht bleibt das Feld leer, eingetragen wird beim ersten Satz. */
const OHNE_STARTGEWICHT: ReadonlySet<string> = new Set(["goblet-squat"]);

// ------------------------------------------------------------------ Einstellungen
export function einstellung<T>(schluessel: string): T {
  const z = appStore().hole("settings", schluessel);
  return (z && z["wert"] !== undefined ? z["wert"] : settingStandard(schluessel)) as T;
}

export function scheibenKonfig(): Scheibenkonfig {
  const ort = aktuellerOrt(null);
  const liste = (ort?.["scheiben_kg"] as number[] | undefined)?.length ? (ort?.["scheiben_kg"] as number[]) : einstellung<number[]>("scheiben_kg");
  return { stange_kg: einstellung<number>("stange_kg"), scheiben: liste };
}

/** Schritt in lb zu einem kg-Schritt: 2,5 kg → 5 lb, 1,25 kg → 2,5 lb, sonst auf 0,5 lb gerundet. */
export function lbSchritt(kg: number): number {
  if (kg >= 2.5) return 5 * Math.round(kg / 2.5);
  if (kg >= 1.25) return 2.5;
  return Math.max(0.5, Math.round(kg * 2.2046226218 * 2) / 2);
}

export function feldDef(x: UiUebung, tracking: TrackingTyp, feld: Feld): FeldDef {
  const einst = uebungsEinst(x.id);
  const schiene = x.gewicht_eingabe === "stange+scheiben" || x.gewicht_eingabe === "scheiben-einseitig";
  const kleinste = Math.min(...(scheibenKonfig().scheiben ?? [1.25]).map((s) => (typeof s === "number" ? s : s.kg)));
  const kgSchritt = einst.gewicht_schritt_kg ?? x.gewicht_schritt_kg ?? (schiene ? (x.gewicht_eingabe === "stange+scheiben" ? kleinste * 2 : kleinste) : 2.5);
  switch (feld) {
    case "gewicht_kg": return { feld, einheit: "kg", schritt: kgSchritt, min: 0, max: 1000, dez: 2 };
    case "zusatz_kg": return { feld, einheit: "kg", schritt: kgSchritt, min: -200, max: 500, dez: 2 };
    case "hilfe_kg": return { feld, einheit: "kg", schritt: 2.5, min: 0, max: 300, dez: 1 };
    case "wdh": return { feld, einheit: "Wdh", schritt: 1, min: 0, max: 1000, dez: 0 };
    case "zeit_s": return { feld, einheit: "s", schritt: tracking === "zeit_cardio" || tracking === "distanz_zeit" ? 30 : 5, min: 0, max: 86400, dez: 0 };
    case "distanz_m": return { feld, einheit: "m", schritt: tracking === "distanz_gewicht" ? 5 : 100, min: 0, max: 1000000, dez: 0 };
  }
}

// ------------------------------------------------------------------ Lesen
export const heuteDatum = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function aktivesWorkout(): Workout | undefined {
  return (appStore().alleMit("workouts", "status", "aktiv", { sichtbar: true })).sort((a, b) => b["gestartet_am"] - a["gestartet_am"])[0];
}
export const workoutUebungen = (wid: string): WorkoutUebung[] => appStore().nachPositionMit("workout_uebungen", "workout_id", wid, { sichtbar: true });
export const saetzeVon = (wuId: string): Satz[] => appStore().nachPositionMit("saetze", "workout_uebung_id", wuId, { sichtbar: true });

// ------------------------------------------------------------------ Historie-Index (UX Nr. 5)
// Früher wurden Vorwerte und Rekorde bei jedem Zeichnen aus dem ganzen Satzbestand berechnet (10 Jahre = 31 000 Sätze ≈ 0,8 s).
// Jetzt: ein Index je Übung über die BEENDETEN Trainings, einmal aufgebaut und nur bei Änderungen an beendeten Trainings
// verworfen. Laufende Trainings (klein) werden bei jeder Abfrage frisch dazugenommen.
interface UebungsHistorie {
  /** erledigte Sätze aus beendeten Trainings (sortiert, mit Datum) */
  saetze: RekordSatz[];
  /** je Training (neueste zuerst): Startzeit + erledigte Nicht-Aufwärmsätze in Positionsfolge – „Vorher“ */
  trainings: { gestartet: number; workoutId: string; saetze: Satz[] }[];
  /** PR-Stand nach allen beendeten Sätzen (einmal berechnet, danach nur die laufenden Sätze nachgezogen) */
  pr?: { rekorde: Rekorde; map: Map<string, string[]> };
}
let histIndex: Map<string, UebungsHistorie> | null = null;
let histAbo = false;

function baueHistIndex(): Map<string, UebungsHistorie> {
  const s = appStore();
  const roh = new Map<string, { saetze: RekordSatz[]; trainings: UebungsHistorie["trainings"] }>();
  for (const w of s.alleMit("workouts", "status", "beendet", { sichtbar: true })) {
    for (const wu of s.alleMit("workout_uebungen", "workout_id", w["id"])) {
      let e = roh.get(wu["uebung_id"]);
      if (!e) roh.set(wu["uebung_id"], (e = { saetze: [], trainings: [] }));
      const erledigt = (s.nachPositionMit("saetze", "workout_uebung_id", wu["id"])).filter((z) => z["erledigt"] === true);
      for (const z of erledigt) e.saetze.push({ ...z, id: z["id"], datum: w["datum"], erledigt_am: z["erledigt_am"], koerpergewicht_kg: w["koerpergewicht_kg"] } as RekordSatz);
      e.trainings.push({ gestartet: w["gestartet_am"] as number, workoutId: w["id"], saetze: erledigt.filter((z) => z["satz_typ"] !== "aufwaerm") });
    }
  }
  const aus = new Map<string, UebungsHistorie>();
  for (const [k, e] of roh) aus.set(k, { saetze: sortiereSaetze(e.saetze), trainings: e.trainings.sort((a, b) => b.gestartet - a.gestartet) });
  return aus;
}

function histAbonnieren(): void {
  if (histAbo) return;
  histAbo = true;
  const s = appStore();
  s.abonniere((e) => {
    if (histIndex === null) return;
    // Fremdänderungen (Sync/Import/Migration) → neu aufbauen; lokale nur, wenn ein BEENDETES Training betroffen ist
    if (e.quelle !== "lokal") { histIndex = null; return; }
    for (const g of e.geaendert) {
      if (g.tbl !== "workouts" && g.tbl !== "workout_uebungen" && g.tbl !== "saetze") continue;
      const r = s.rohZeile(g.tbl, g.id);
      const w = g.tbl === "workouts" ? r : s.rohZeile("workouts", String(r?.data["workout_id"] ?? ""));
      if (!w || w.data["status"] !== "aktiv") { histIndex = null; return; }
    }
  });
}

function historieIndex(): Map<string, UebungsHistorie> {
  histAbonnieren();
  return (histIndex ??= baueHistIndex());
}
/** Index im Leerlauf vorwärmen (z. B. auf „Heute“), damit „Training starten“ nicht den ersten Aufbau trägt. */
export function waermeHistorieVor(): void {
  const f = (): void => { try { historieIndex(); } catch { /* egal */ } };
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
  if (ric) ric(f); else window.setTimeout(f, 50);
}

/** Sätze der Übung aus laufenden Trainings (Status „aktiv“), optional ohne einen Satz. */
function laufendeSaetze(uebungId: string, ohneSatz?: string): RekordSatz[] {
  const s = appStore();
  const aus: RekordSatz[] = [];
  for (const w of s.alleMit("workouts", "status", "aktiv", { sichtbar: true })) {
    for (const wu of s.alleMit("workout_uebungen", "workout_id", w["id"])) {
      if (wu["uebung_id"] !== uebungId) continue;
      for (const z of s.alleMit("saetze", "workout_uebung_id", wu["id"])) {
        if (z["erledigt"] !== true || z["id"] === ohneSatz) continue;
        aus.push({ ...z, id: z["id"], datum: w["datum"], erledigt_am: z["erledigt_am"], koerpergewicht_kg: w["koerpergewicht_kg"] } as RekordSatz);
      }
    }
  }
  return aus;
}

/** Erledigte Sätze der Übung aus allen nicht verworfenen Trainings (mit Datum), optional ohne einen Satz. */
function historie(uebungId: string, ohneSatz?: string): RekordSatz[] {
  const alt = historieIndex().get(uebungId)?.saetze ?? [];
  const lauf = laufendeSaetze(uebungId, ohneSatz);
  return lauf.length ? sortiereSaetze([...alt, ...lauf]) : alt;
}

/** Satz der letzten früheren Einheit an gleicher Stelle („Vorher“). */
export function vorherSaetze(uebungId: string, aktuellesWorkout: string): Satz[] {
  const t = historieIndex().get(uebungId)?.trainings.find((z) => z.workoutId !== aktuellesWorkout);
  return t ? t.saetze : [];
}

// ------------------------------------------------------------------ Schreiben
export interface PlanSatzZiel { wdh_min?: number; wdh_max?: number; gewicht_kg?: number; zeit_s?: number; distanz_m?: number }
export interface PlanSatz { typ: "aufwaerm" | "arbeit" | "drop"; ziel: PlanSatzZiel }

function startwerte(x: UiUebung, wid: string, ziel: PlanSatzZiel | undefined, vorher: Satz | undefined, davor: Satz | undefined): Record<string, number> {
  const tr = x.tracking as TrackingTyp;
  const w: Record<string, number> = {};
  for (const f of FELDER[tr]) {
    const quelle = vorher?.[f] ?? davor?.[f] ?? (f === "wdh" ? ziel?.wdh_max ?? ziel?.wdh_min : ziel?.[f as keyof PlanSatzZiel]) ?? (f === "gewicht_kg" && OHNE_STARTGEWICHT.has(x.id) ? undefined : STANDARD[tr][f]);
    if (typeof quelle === "number") w[f] = quelle;
  }
  void wid;
  return w;
}

export function legeSatzAn(wid: string, wuId: string, x: UiUebung, typ: "aufwaerm" | "arbeit" | "drop" | "failure", ziel?: PlanSatzZiel): string {
  const s = appStore();
  const vorhandene = saetzeVon(wuId);
  const ohneAufwaerm = vorhandene.filter((z) => z["satz_typ"] !== "aufwaerm");
  const vorher = vorherSaetze(x.id, wid)[typ === "aufwaerm" ? -1 : ohneAufwaerm.length];
  const davor = vorhandene.filter((z) => z["satz_typ"] !== "aufwaerm").at(-1) ?? vorhandene.at(-1);
  const felder: Record<string, unknown> = {
    workout_uebung_id: wuId, workout_id: wid, satz_typ: typ, tracking: x.tracking,
    position: s.positionAmEndeMit("saetze", "workout_uebung_id", wuId),
    erledigt: false, ...startwerte(x, wid, ziel, vorher, davor),
  };
  if (x.gewicht_eingabe) felder["gewicht_modus"] = x.gewicht_eingabe;
  return s.einfuegen("saetze", felder as never);
}

export function starteWorkout(o: { name?: string; plan_id?: string; einheit_id?: string }): string {
  const s = appStore();
  const ort = aktuellerOrt(null);
  const f: Record<string, unknown> = {
    gestartet_am: s.jetzt(), datum: heuteDatum(), zeitzone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin", status: "aktiv",
    ...(o.name ? { name: o.name.slice(0, 80) } : {}), ...(o.plan_id ? { plan_id: o.plan_id } : {}), ...(o.einheit_id ? { einheit_id: o.einheit_id } : {}), ...(ort?.["id"] ? { ort_id: ort["id"] } : {}),
  };
  return s.einfuegen("workouts", f as never);
}

export function fuegeUebungHinzu(inh: Inhalt, wid: string, uebungId: string, plan?: { eintragId?: string; saetze?: PlanSatz[]; pause_s?: number; block?: unknown }): string | null {
  const x = inh.byId.get(uebungId);
  if (!x) return null;
  const s = appStore();
  const bestehend = workoutUebungen(wid).find((w) => w["uebung_id"] === uebungId);
  if (bestehend) return bestehend["id"];
  const f: Record<string, unknown> = {
    workout_id: wid, uebung_id: uebungId, position: s.positionAmEndeMit("workout_uebungen", "workout_id", wid),
    ...(plan?.eintragId ? { plan_eintrag_id: plan.eintragId } : {}), ...(plan?.pause_s !== undefined ? { pause_s: plan.pause_s } : {}), ...(plan?.block ? { block: plan.block } : {}),
  };
  const einst = uebungsEinst(uebungId);
  if (einst.anpassung_nutzen) f["anpassung_id"] = einst.anpassung_nutzen;
  const wuId = s.einfuegen("workout_uebungen", f as never);
  const satzListe: PlanSatz[] = plan?.saetze?.length ? plan.saetze : [{ typ: "arbeit", ziel: {} }, { typ: "arbeit", ziel: {} }, { typ: "arbeit", ziel: {} }];
  for (const ps of satzListe) legeSatzAn(wid, wuId, x, ps.typ, ps.ziel);
  return wuId;
}

export function aendereSatz(satzId: string, felder: Record<string, number | string | boolean | null>): void {
  const teil: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(felder)) if (v !== null) teil[k] = v;
  appStore().aendere("saetze", satzId, teil as never);
}

export interface FertigErgebnis { ok: boolean; fehler?: string[]; treffer: PrTreffer[]; pauseS: number | null }

/** Satz abschließen: Werte über Core-Prüfung (A6.2-Linie: nie ungeprüft speichern), PR-Prüfung gegen die Historie, Pausendauer. */
export function schliesseSatz(wid: string, x: UiUebung, wu: WorkoutUebung, satz: Satz): FertigErgebnis {
  const pr = validiereSatz(x.tracking as TrackingTyp, satz as never, { erledigt: true });
  if (!pr.ok) return { ok: false, fehler: pr.fehler.map((f) => f.feld), treffer: [], pauseS: null };
  const s = appStore();
  const w = s.hole("workouts", wid);
  const jetzt = s.jetzt();
  const profil = profilVon(x);
  const anstrengung = einstellung<"rir" | "rpe" | "aus">("anstrengung");
  void anstrengung;
  const kandidat = { ...satz, erledigt: true, erledigt_am: jetzt, datum: w?.["datum"] ?? heuteDatum(), koerpergewicht_kg: w?.["koerpergewicht_kg"] } as RekordSatz;
  let treffer: PrTreffer[] = [];
  if (satz["satz_typ"] !== "aufwaerm") {
    const rekorde: Rekorde = berechneRekorde(profil, historie(x.id, satz["id"]));
    treffer = pruefeRekorde(profil, rekorde, kandidat).treffer;
  }
  s.aendere("saetze", satz["id"], { erledigt: true, erledigt_am: jetzt } as never);
  // Leer angelegte Folgesätze (OHNE_STARTGEWICHT) übernehmen das gerade eingetragene Gewicht
  const kg = satz["gewicht_kg"];
  if (typeof kg === "number" && satz["satz_typ"] !== "aufwaerm") {
    for (const z of saetzeVon(wu["id"])) if (z["erledigt"] !== true && z["satz_typ"] !== "aufwaerm" && z["gewicht_kg"] === undefined && FELDER[x.tracking as TrackingTyp].includes("gewicht_kg")) s.aendere("saetze", z["id"], { gewicht_kg: kg } as never);
  }
  const alle = workoutUebungen(wid);
  const letzteUebung = alle.at(-1)?.["id"] === wu["id"];
  const offen = saetzeVon(wu["id"]).some((z) => z["erledigt"] !== true && z["id"] !== satz["id"]);
  const pauseS = pauseDauer({
    tracking: x.tracking as TrackingTyp, satz_typ: satz["satz_typ"], workout_uebung_pause_s: wu["pause_s"], einstellung_pause_s: uebungsEinst(x.id).pause_s,
    standard_je_typ: einstellung<Record<string, number>>("pause_standard_s") as never, auto: einstellung<boolean>("pause_auto"), letzter_satz_des_trainings: letzteUebung && !offen,
  });
  return { ok: true, treffer, pauseS };
}

export function oeffneSatz(satzId: string): void {
  appStore().aendere("saetze", satzId, { erledigt: false } as never);
}

/** PR-Sätze (Satz-ID → Arten) der Übung über die gesamte Historie – für Badges im aktiven Training. Inkrementell: der Stand der beendeten Trainings wird gecacht. */
export function prKarte(x: UiUebung): Map<string, string[]> {
  const profil = profilVon(x);
  const e = historieIndex().get(x.id);
  if (!e) return prSaetze(profil, laufendeSaetze(x.id)) as Map<string, string[]>;
  if (!e.pr) {
    let rekorde: Rekorde = {} as Rekorde;
    const map = new Map<string, string[]>();
    for (const a of e.saetze) {
      const u = pruefeRekorde(profil, rekorde, a);
      rekorde = u.rekorde;
      if (u.treffer.length) map.set(a.id as string, u.treffer.map((tr) => tr.art));
    }
    e.pr = { rekorde, map };
  }
  const lauf = laufendeSaetze(x.id);
  if (lauf.length === 0) return e.pr.map;
  const map = new Map(e.pr.map);
  let rekorde = e.pr.rekorde;
  for (const a of sortiereSaetze(lauf)) {
    const u = pruefeRekorde(profil, rekorde, a);
    rekorde = u.rekorde;
    if (u.treffer.length) map.set(a.id as string, u.treffer.map((tr) => tr.art));
  }
  return map;
}

// ------------------------------------------------------------------ Beenden
export interface Zusammenfassung {
  dauerS: number; saetze: number; volumenKg: number; uebungen: number;
  prs: { uebungId: string; satzId: string; arten: string[] }[];
  muskeln: string[];
}

export function fasseZusammen(inh: Inhalt, wid: string): Zusammenfassung {
  const s = appStore();
  const w = s.hole("workouts", wid);
  const ende = (w?.["beendet_am"] as number | undefined) ?? s.jetzt();
  let saetze = 0, volumen = 0;
  const prs: Zusammenfassung["prs"] = [];
  const muskeln = new Map<string, number>();
  let uebungen = 0;
  for (const wu of workoutUebungen(wid)) {
    const x = inh.byId.get(wu["uebung_id"]);
    if (!x) continue;
    const fertig = saetzeVon(wu["id"]).filter((z) => z["erledigt"] === true);
    if (fertig.length === 0) continue;
    uebungen++;
    const profil = profilVon(x);
    const pm = prSaetze(profil, historie(x.id));
    for (const z of fertig) {
      if (z["satz_typ"] === "aufwaerm") continue;
      saetze++;
      const v = satzVolumen(profil, z as never, w?.["koerpergewicht_kg"]);
      if (typeof v === "number") volumen += v;
      const arten = pm.get(z["id"]);
      if (arten?.length) prs.push({ uebungId: x.id, satzId: z["id"], arten: arten as string[] });
    }
    const haupt = (inh.basis.muskeln[x.id]?.primary ?? x.muscles_hint.primary) as string[];
    for (const m of haupt) muskeln.set(m, (muskeln.get(m) ?? 0) + fertig.length);
  }
  const namen = [...muskeln.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m]) => inh.basis.muskelNamen[m]?.kurz ?? inh.basis.muskelNamen[m]?.name ?? m);
  return { dauerS: Math.max(0, Math.round((ende - (w?.["gestartet_am"] ?? ende)) / 1000)), saetze, volumenKg: Math.round(volumen), uebungen, prs, muskeln: namen };
}

/** Beendet das Training: offene Sätze entfallen, leere Übungen ebenfalls; ohne einen einzigen erledigten Satz wird verworfen. */
export function beendeWorkout(wid: string, notiz?: string, gefuehl?: number): "beendet" | "verworfen" {
  const s = appStore();
  let erledigt = 0;
  for (const wu of workoutUebungen(wid)) {
    const sz = saetzeVon(wu["id"]);
    for (const z of sz) {
      if (z["erledigt"] === true) erledigt++;
      else s.loesche("saetze", z["id"]);
    }
    if (sz.every((z) => z["erledigt"] !== true)) s.loesche("workout_uebungen", wu["id"]);
  }
  const status = erledigt > 0 ? "beendet" : "verworfen";
  s.aendere("workouts", wid, { status, beendet_am: s.jetzt(), ...(notiz ? { notiz: notiz.slice(0, 4000) } : {}), ...(gefuehl ? { gefuehl } : {}) } as never);
  return status;
}

// ------------------------------------------------------------------ Streak
export function streakDaten(): { streak: ReturnType<typeof wochenStreak>; tage: Set<string> } {
  const daten = (appStore().alle("workouts", { sichtbar: true })).filter((w) => w["status"] === "beendet").map((w) => w["datum"] as string);
  return { streak: wochenStreak(daten, heuteDatum(), einstellung<number>("wochenziel")), tage: new Set(daten) };
}

export { scheibenFuerSatz };
