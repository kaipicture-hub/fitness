/**
 * Fasten-Gate (FACHGRUNDLAGEN.md §7, SCHEMA.md §5a, Auflage A6.1): reine Funktionen.
 * Gespeichert wird nur das Ergebnis (`FastenPlanEin.gate`), nie die Einzelantworten.
 *
 * Auswertung `bewerteFastenGate` (Opus-Fassung der Ernährungs-Freigabe):
 *  - `gesperrt` (hart, kein Umgehen): unter 18 Jahre; Schwangerschaft/Stillzeit „ja“; Essstörung „ja“ oder „möchte ich nicht sagen“;
 *    Typ-1-Diabetes „ja“; BMI < 18,5, ab 70 Jahren BMI < 22.
 *  - `aerztlich`: ab 65 Jahren; jede andere Frage mit „ja“ oder „möchte ich nicht sagen“ (auch Schwangerschaft/Typ 1 bei „möchte ich nicht
 *    sagen“); Beschwerden khk, bluthochdruck, herz-kreislauf-sonstiges, osteoporose, schwindel-gleichgewicht, diabetes (Opus 20.12.2026:
 *    jede Diabetes-Form nur mit Arzt; Typ-1-Sperre und Dosis-Bestätigung hängen an den Gate-Fragen; Vorbelegung aus der Beschwerde ist UI-Auflage).
 *    Nur wirksam mit Bestätigung (`bestaetigt_am`); bei Unterzucker-Risiko zusätzlich die Dosis-Bestätigung.
 *  - `frei` sonst. `unvollstaendig`: Alter/BMI oder eine Antwort fehlt und es steht keine harte Sperre fest.
 * Freigabe `gateFreigabe` (A6.1): Ein Fastenplan wirkt nur bei `frei` oder `aerztlich` mit `bestaetigt_am`; ohne Gate, mit leerem Ergebnis,
 * pausiert oder nach `naechste_pruefung` (12 Monate) ist jeder Tag ein Esstag.
 */
import { tagNummer } from "./streak.ts";

export type GateAntwort = "ja" | "nein" | "keine_angabe";
export const GATE_FRAGEN = ["schwangerschaft", "essstoerung", "diabetes_typ1", "diabetes_unterzucker", "medikamente_essen", "erkrankung", "op_gewichtsverlust"] as const;
export type GateFrage = (typeof GATE_FRAGEN)[number];
export type GateErgebnisWert = "frei" | "gesperrt" | "aerztlich";
export type GateBestaetigung = "aerztlich" | "dosis";

export interface GateEingabe {
  /** Alter in Jahren (aus dem Profil); `null` = unbekannt. */
  alter: number | null;
  bmi: number | null;
  antworten: Partial<Record<GateFrage, GateAntwort>>;
  /** IDs aktiver Beschwerden (conditions.json), nur lesend. */
  beschwerden?: readonly string[];
}
export interface GateBewertung {
  ergebnis: GateErgebnisWert | "unvollstaendig";
  /** Nötige Bestätigungen vor dem Speichern (nur bei `aerztlich`). */
  bestaetigungen: GateBestaetigung[];
  /** Was fehlt (nur bei `unvollstaendig`). */
  fehlt: ("alter" | "bmi" | GateFrage)[];
}

export const GATE_VERSION = 2;
const AERZTLICH_BESCHWERDEN = ["khk", "bluthochdruck", "herz-kreislauf-sonstiges", "osteoporose", "schwindel-gleichgewicht", "diabetes"];

export function bmiVon(gewicht_kg: number, groesse_cm: number): number | null {
  if (!(gewicht_kg > 0) || !(groesse_cm > 0)) return null;
  const m = groesse_cm / 100;
  return gewicht_kg / (m * m);
}

/** Harte Sperre aus Alter/BMI (auch für die Verlaufsprüfung ohne gespeicherte Antworten). */
export function sperreAusProfil(alter: number | null, bmi: number | null): boolean {
  if (alter !== null && alter < 18) return true;
  if (bmi !== null && (bmi < 18.5 || (alter !== null && alter >= 70 && bmi < 22))) return true;
  return false;
}

export function bewerteFastenGate(e: GateEingabe): GateBewertung {
  const a = e.antworten;
  const beschw = e.beschwerden ?? [];
  const gesperrt =
    sperreAusProfil(e.alter, e.bmi) ||
    a.schwangerschaft === "ja" || beschw.includes("schwangerschaft") ||
    a.essstoerung === "ja" || a.essstoerung === "keine_angabe" ||
    a.diabetes_typ1 === "ja";
  if (gesperrt) return { ergebnis: "gesperrt", bestaetigungen: [], fehlt: [] };
  const fehlt: GateBewertung["fehlt"] = [];
  if (e.alter === null) fehlt.push("alter");
  if (e.bmi === null) fehlt.push("bmi");
  for (const f of GATE_FRAGEN) if (a[f] === undefined) fehlt.push(f);
  if (fehlt.length) return { ergebnis: "unvollstaendig", bestaetigungen: [], fehlt };
  const unsicher = (x: GateAntwort | undefined): boolean => x === "ja" || x === "keine_angabe";
  const aerztlich =
    (e.alter !== null && e.alter >= 65) ||
    GATE_FRAGEN.some((f) => unsicher(a[f])) ||
    beschw.some((b) => AERZTLICH_BESCHWERDEN.includes(b));
  if (!aerztlich) return { ergebnis: "frei", bestaetigungen: [], fehlt: [] };
  return { ergebnis: "aerztlich", bestaetigungen: unsicher(a.diabetes_unterzucker) ? ["aerztlich", "dosis"] : ["aerztlich"], fehlt: [] };
}

export interface GateEin {
  version?: number;
  geprueft_am?: string | null;
  ergebnis?: GateErgebnisWert | null;
  bestaetigt_am?: string | null;
  pausiert_seit?: string | null;
  naechste_pruefung?: string | null;
}

/** Datum + n Monate (Kalendertag auf den letzten Tag des Zielmonats begrenzt). */
export function addiereMonate(datum: string, n: number): string {
  tagNummer(datum); // validiert
  const y0 = Number(datum.slice(0, 4)), m0 = Number(datum.slice(5, 7)) - 1, d0 = Number(datum.slice(8, 10));
  const m = m0 + n;
  const y = y0 + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
  const letzter = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(mm + 1).padStart(2, "0")}-${String(Math.min(d0, letzter)).padStart(2, "0")}`;
}

/**
 * Gate-Datensatz zum Speichern (nur Ergebnis). `null`, wenn unvollständig oder die nötigen Bestätigungen fehlen.
 * `bestaetigt` = Bestätigungen, die der Nutzer gegeben hat.
 */
export function erstelleGate(b: GateBewertung, heute: string, bestaetigt: readonly GateBestaetigung[] = []): Required<Pick<GateEin, "version" | "geprueft_am" | "ergebnis" | "naechste_pruefung">> & Pick<GateEin, "bestaetigt_am"> | null {
  if (b.ergebnis === "unvollstaendig") return null;
  if (b.ergebnis === "aerztlich" && !b.bestaetigungen.every((x) => bestaetigt.includes(x))) return null;
  return {
    version: GATE_VERSION, geprueft_am: heute, ergebnis: b.ergebnis, naechste_pruefung: addiereMonate(heute, 12),
    ...(b.ergebnis === "aerztlich" ? { bestaetigt_am: heute } : {}),
  };
}

export type GateFreigabe = "frei" | "aerztlich_bestaetigt" | "gesperrt" | "pausiert" | "aerztlich_offen" | "abgelaufen" | "offen";
/** Freigabe eines Plans für `datum` (A6.1). Nur `frei` und `aerztlich_bestaetigt` erlauben Fasttage. */
export function gateFreigabe(gate: GateEin | null | undefined, datum: string): GateFreigabe {
  if (!gate || !gate.ergebnis) return "offen";
  if (gate.ergebnis === "gesperrt") return "gesperrt";
  if (gate.pausiert_seit && gate.pausiert_seit <= datum) return "pausiert";
  if (gate.naechste_pruefung && datum > gate.naechste_pruefung) return "abgelaufen";
  if (gate.ergebnis === "aerztlich") return gate.bestaetigt_am ? "aerztlich_bestaetigt" : "aerztlich_offen";
  return "frei";
}
export const fastenErlaubt = (gate: GateEin | null | undefined, datum: string): boolean => {
  const f = gateFreigabe(gate, datum);
  return f === "frei" || f === "aerztlich_bestaetigt";
};

export interface GateVerlauf {
  /** Neue harte Sperre (Alter, BMI, Schwangerschaft): Plan pausieren (`pausiert_seit` = heute), neutrale Meldung ohne Zahl. */
  pausieren: boolean;
  /** Gate muss neu gemacht werden (12 Monate um, oder `frei`, aber jetzt ≥ 65 Jahre / Beschwerde mit Arztbezug). */
  neuPruefen: boolean;
}
/** Verlaufsprüfung (Gewichtseintrag, Profil-/Beschwerdeänderung). Antworten sind nicht gespeichert: nur Profilwerte und Beschwerden. */
export function pruefeGateImVerlauf(gate: GateEin | null | undefined, p: { alter: number | null; bmi: number | null; beschwerden?: readonly string[]; heute: string }): GateVerlauf {
  if (!gate || !gate.ergebnis || gate.ergebnis === "gesperrt" || (gate.pausiert_seit && gate.pausiert_seit <= p.heute)) return { pausieren: false, neuPruefen: false };
  const pausieren = sperreAusProfil(p.alter, p.bmi) || !!p.beschwerden?.includes("schwangerschaft");
  const abgelaufen = !!gate.naechste_pruefung && p.heute > gate.naechste_pruefung;
  const arzt = (p.alter !== null && p.alter >= 65) || !!p.beschwerden?.some((b) => AERZTLICH_BESCHWERDEN.includes(b));
  return { pausieren, neuPruefen: !pausieren && (abgelaufen || (gate.ergebnis === "frei" && arzt)) };
}
