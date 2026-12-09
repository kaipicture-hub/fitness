/**
 * Bühnen-Layout-Regeln (Opus R5 §5b, „Detailbühne“). Reine Logik ohne DOM, einzeln testbar.
 *
 *  1. Quotient q der Seitenverhältnisse (breit ÷ hoch der Ansichten) ≤ 1,6 → nebeneinander, gleiche Höhe, proportional.
 *  2. q > 1,6 → gestapelt: breite Ansicht oben in voller Breite, hohe darunter mit Höhe ≤ 0,9 × Bühnenbreite
 *     (seitliches Leerfeld ist dort zulässig).
 *  3. Die Ansicht mit dem aktiven Fehler-/Anpassungsmarker ist nie schmaler als 45 % der Bühnenbreite
 *     (sonst wird gestapelt). Marker: mindestens 24 px Durchmesser (CSS-Pixel).
 */
export const Q_GRENZE = 1.6;
export const MARKER_MIN_ANTEIL = 0.45;
export const MAX_HOEHE_GESTAPELT = 0.9;
export const MARKER_MIN_DURCHMESSER_PX = 24;
/** Liste B: zweites Feld = 68 % der Spaltenbreite des Hauptfelds, eigenes Feld ohne Überlappung. */
export const LISTE_ZWEITFELD_ANTEIL = 0.68;

export interface AnsichtMass {
  id: string;
  /** viewBox-Breite und -Höhe */
  breite: number;
  hoehe: number;
}

export type BuehnenModus = "einzeln" | "nebeneinander" | "gestapelt";

export interface FeldLayout {
  /** Index in der Ansichtenliste der Übung */
  index: number;
  id: string;
  /** Reihenfolge (CSS order); bei „gestapelt“ steht die breitere Ansicht oben */
  reihenfolge: number;
  /** flex-grow für „nebeneinander“ (= Seitenverhältnis → gleiche Höhe), sonst null */
  flex: number | null;
  /** maximale Höhe der Zeichnung in Pixeln (nur bei hoher Ansicht in „gestapelt“/„einzeln“), sonst null */
  maxHoehe: number | null;
  /** Breite der Figur in Anteilen der Bühnenbreite (0..1), nach allen Regeln */
  figurAnteil: number;
  /** Ansicht trägt den aktiven Marker */
  marker: boolean;
}

export interface BuehnenEingabe {
  ansichten: AnsichtMass[];
  /** Ansichten, in denen ein Fehler-/Anpassungsmarker aktiv ist (leer/undefined = keiner) */
  markerAnsichten?: readonly string[];
  /** Bühnenbreite in CSS-Pixeln */
  breite: number;
  /** nur diese Ansicht zeigen (Umschalter „Ansicht 1/2“) */
  nurIndex?: number | null;
  /** Abstand zwischen den Feldern in px (nur nebeneinander) */
  abstand?: number;
}

export interface BuehnenLayout {
  modus: BuehnenModus;
  quotient: number;
  felder: FeldLayout[];
  /** Begründung, warum gestapelt wurde (Tests/Protokoll) */
  grund: "q" | "marker" | null;
}

export function seitenverhaeltnis(a: AnsichtMass): number {
  return a.breite / a.hoehe;
}

export function quotient(ansichten: readonly AnsichtMass[]): number {
  if (ansichten.length < 2) return 1;
  const ars = ansichten.map(seitenverhaeltnis);
  return Math.max(...ars) / Math.min(...ars);
}

/** Höhenobergrenze für eine hohe Ansicht: 0,9 × Bühnenbreite; bei Marker so, dass die Figur ≥ 45 % Breite bekommt. */
export function maxHoehe(breite: number, ar: number, marker: boolean): number {
  const nachMarker = marker ? (MARKER_MIN_ANTEIL / ar) : 0;
  const rel = Math.max(MAX_HOEHE_GESTAPELT, nachMarker);
  // nie höher als bei voller Breite (Figur kann nicht breiter als die Bühne sein)
  return Math.round(Math.min(breite * rel, breite / ar));
}

export function berechneBuehne(e: BuehnenEingabe): BuehnenLayout {
  const alle = e.ansichten;
  const marker = new Set(e.markerAnsichten ?? []);
  const ars = alle.map(seitenverhaeltnis);
  const q = quotient(alle);
  const W = e.breite;
  const nur = e.nurIndex ?? null;

  if (nur !== null || alle.length < 2) {
    const i = nur ?? 0;
    const a = alle[i];
    const felder: FeldLayout[] = [];
    if (a) {
      const ar = ars[i] ?? 1;
      const istHoch = ar < 1.2;
      const mh = istHoch ? maxHoehe(W, ar, marker.has(a.id)) : null;
      const figB = mh === null ? 1 : Math.min(1, (mh * ar) / W);
      felder.push({ index: i, id: a.id, reihenfolge: 0, flex: null, maxHoehe: mh, figurAnteil: figB, marker: marker.has(a.id) });
    }
    return { modus: "einzeln", quotient: q, felder, grund: null };
  }

  const abstand = e.abstand ?? 6;
  const summe = ars.reduce((s, x) => s + x, 0);
  let nebeneinander = q <= Q_GRENZE;
  let grund: "q" | "marker" | null = nebeneinander ? null : "q";
  if (nebeneinander) {
    alle.forEach((a, i) => {
      if (marker.has(a.id) && (ars[i] ?? 0) / summe < MARKER_MIN_ANTEIL) nebeneinander = false;
    });
    if (!nebeneinander) grund = "marker";
  }

  if (nebeneinander) {
    const nutz = Math.max(1, W - abstand * (alle.length - 1));
    const hoehe = nutz / summe;
    const felder = alle.map<FeldLayout>((a, i) => ({
      index: i,
      id: a.id,
      reihenfolge: i,
      flex: Number((ars[i] ?? 1).toFixed(3)),
      maxHoehe: null,
      figurAnteil: ((ars[i] ?? 1) * hoehe) / W,
      marker: marker.has(a.id),
    }));
    return { modus: "nebeneinander", quotient: q, felder, grund };
  }

  const breitestes = Math.max(...ars);
  const sortiert = alle.map((_, i) => i).sort((a, b) => (ars[b] ?? 0) - (ars[a] ?? 0) || a - b);
  const felder = alle.map<FeldLayout>((a, i) => {
    const ar = ars[i] ?? 1;
    const hoch = ar < breitestes;
    const m = marker.has(a.id);
    const mh = hoch ? maxHoehe(W, ar, m) : null;
    return {
      index: i,
      id: a.id,
      reihenfolge: sortiert.indexOf(i),
      flex: null,
      maxHoehe: mh,
      figurAnteil: mh === null ? 1 : Math.min(1, (mh * ar) / W),
      marker: m,
    };
  });
  return { modus: "gestapelt", quotient: q, felder, grund };
}

/** Prüft ein Layout gegen die Opus-Regeln; liefert Verstöße (leer = in Ordnung). Für Tests und Laufzeit-Selbstprüfung. */
export function pruefeLayout(l: BuehnenLayout): string[] {
  const v: string[] = [];
  if (l.modus === "nebeneinander" && l.quotient > Q_GRENZE + 1e-9) v.push("nebeneinander bei q > 1,6");
  l.felder.forEach((f) => {
    if (f.marker && l.modus !== "einzeln" && f.figurAnteil < MARKER_MIN_ANTEIL - 1e-3) v.push(`Marker-Ansicht ${f.id} nur ${(f.figurAnteil * 100).toFixed(0)} % breit`);
    if (l.modus === "gestapelt" && f.maxHoehe !== null && f.figurAnteil < 1 && f.maxHoehe > 1e6) v.push("Höhe unbegrenzt");
  });
  return v;
}
