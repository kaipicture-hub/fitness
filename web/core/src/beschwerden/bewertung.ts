// Bewertung: Port von antworten_komplett, grenzen_berechnen, status_mit, sperre_trifft, seiten_wirkung und bewerte_alle
// (tools/conditions_engine.py) inkl. Seitenmodell, Stützfaktoren (Opus-Auflage F1: `traegt` deckelt auf „Vorsicht“, die
// Stützfaktoren der Gliedmaße zählen voll; `steht` gilt für Bein UND Arm) und Anpassungssuche.
import type { BeschwerdenDb } from "./db.ts";
import type {
  AktiveBeschwerde,
  Antworten,
  Beschwerde,
  BewertungsUebung,
  Empfohlen,
  Gegenseite,
  Grenze,
  Grenzen,
  GrenzenErgebnis,
  Grund,
  Rueckfrage,
  SeiteWert,
  SeitenErgebnis,
  SeitenmodellEintrag,
  Sperre,
  StatusName,
  UebungsBewertung,
} from "./typen.ts";

const RANG: Record<StatusName, number> = { ok: 0, vorsicht: 1, ausblenden: 2 };
const NAME: StatusName[] = ["ok", "vorsicht", "ausblenden"];
/** Rang eines Status aus dem Inhalt. Unbekannte Werte (Tippfehler, neueres Inhaltsformat) zählen als „ausblenden“ –
 *  nie stillschweigend als „ok“ (sonst NaN in min/max und die Sperre/Grenze fiele weg). Python wirft hier (KeyError). */
function rang(s: string | undefined, standard: StatusName): number {
  const r = (RANG as Record<string, number | undefined>)[s ?? standard];
  return r === undefined ? RANG.ausblenden : r;
}
/** Gegebene Antwort nur, wenn sie eine Option der Frage ist; sonst gilt die Frage als unbeantwortet (Standard greift).
 *  Schutz bei geänderten Rückfragen nach Inhaltsupdates und bei fremden Daten aus dem Sync. */
export function gueltigeAntwort(fr: Pick<Rueckfrage, "optionen">, wert: unknown): string | null {
  return typeof wert === "string" && wert !== "" && fr.optionen.some((o) => o.id === wert) ? wert : null;
}

/** Antworten je Frage in Reihenfolge. Sichtbare Frage: gegebene Antwort, sonst `standard` (Inhaltsregel A4.2: bei Herz-, Schwangerschafts- und OP-Fragen die strengste Option ohne Stopp-Zustand bzw. „unklar“ = „Weiß ich nicht“; sonst letzte Option).
 *  Versteckte Frage (zeige_wenn nicht erfüllt): `null` -> Regeln auf dieser Frage greifen nicht. */
export function antwortenKomplett(c: Beschwerde, ant?: Antworten | null): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const fr of c.rueckfragen) {
    const zw = fr.zeige_wenn;
    if (zw && !Object.entries(zw).every(([q, opts]) => opts.includes(out[q] ?? (null as never)))) {
      out[fr.id] = null;
      continue;
    }
    const gegeben = ant && Object.hasOwn(ant, fr.id) ? ant[fr.id] : undefined;
    out[fr.id] = gueltigeAntwort(fr, gegeben) || fr.standard || fr.optionen[fr.optionen.length - 1]!.id;
  }
  return out;
}

function passt(wenn: Record<string, string[]>, ant: Record<string, string | null>): boolean {
  return Object.entries(wenn).every(([q, opts]) => opts.includes(ant[q] ?? (null as never)));
}

/** Grenzen je Faktor, Banner (hinweis_global) und Sperren für die gegebenen Antworten. */
export function grenzenBerechnen(c: Beschwerde, antRoh?: Antworten | null): GrenzenErgebnis & { antworten: Record<string, string | null> } {
  const ant = antwortenKomplett(c, antRoh);
  return { ...grenzenMit(c, ant), antworten: ant };
}

function grenzenMit(c: Beschwerde, ant: Record<string, string | null>): GrenzenErgebnis {
  const g: Grenzen = {};
  for (const [f, v] of Object.entries(c.basis_grenzen)) g[f] = { ...v };
  for (const r of c.regeln) {
    if (r.modus === "ersetzen" && passt(r.wenn, ant)) {
      for (const [f, v] of Object.entries(r.grenzen ?? {})) g[f] = { ...v };
    }
  }
  for (const r of c.regeln) {
    if ((r.modus ?? "verschaerfen") === "verschaerfen" && passt(r.wenn, ant)) {
      for (const [f, v] of Object.entries(r.grenzen ?? {})) {
        const cur: Grenze = g[f] ?? { vorsicht_ab: null, ausblenden_ab: null };
        const neu: Grenze = {};
        for (const key of ["vorsicht_ab", "ausblenden_ab", "hinweis_ab"] as const) {
          const a = cur[key];
          const b = v[key];
          const vals = [a, b].filter((x): x is number => x !== null && x !== undefined);
          neu[key] = vals.length ? Math.min(...vals) : null;
        }
        g[f] = neu;
      }
    }
  }
  const banner: string[] = [];
  const sperren: Sperre[] = [];
  for (const r of c.regeln) {
    if (!passt(r.wenn, ant)) continue;
    if (r.hinweis_global) banner.push(r.hinweis_global);
    for (const sp of r.sperre ?? []) sperren.push(sp);
  }
  return { grenzen: g, banner, sperren };
}

function sperreTrifft(sp: Sperre, x: BewertungsUebung): boolean {
  if (sp.typ && sp.typ.length && !sp.typ.includes(x.typ)) return false;
  const mh = x.muscles_hint ?? {};
  const musk = [...(mh.primary ?? []), ...(mh.secondary ?? [])];
  const s = sp.muskel ?? [];
  return musk.some((m) => s.includes(m));
}

/** -> höchster Rang und Gründe [faktor, wert, rang]; rang -1 = Hinweis (nur `hinweis_ab` greift). */
function statusMit(grenzen: Grenzen, belastung: Record<string, number>): { worst: number; gruende: [string, number, number][] } {
  let worst = 0;
  const gruende: [string, number, number][] = [];
  for (const f in grenzen) {
    const w = belastung[f] ?? 0;
    if (!w) continue;
    const g = grenzen[f]!;
    const a = g.ausblenden_ab;
    const v = g.vorsicht_ab;
    const h = g.hinweis_ab;
    let r: number | null = null;
    if (a != null && w >= a) r = 2;
    else if (v != null && w >= v) r = 1;
    else if (h != null && w >= h) r = -1;
    if (r !== null) {
      gruende.push([f, w, r]);
      if (r > worst) worst = r;
    }
  }
  return { worst, gruende };
}

type Wirkung = "voll" | "max-vorsicht" | "keine";

/** Wirkt die Beschwerde (betroffene `seite`) auf die einseitige Übung, die mit `arbeitsseite` ausgeführt wird?
 *  Ohne Seitenmodell, bei beide/unklar/null oder anderer Gliedmaße: „voll“. */
export function seitenWirkung(c: Beschwerde, seite: SeiteWert | null | undefined, modellX: SeitenmodellEintrag | undefined | null, arbeitsseite: "links" | "rechts" | null): Wirkung {
  if (arbeitsseite === null || !modellX || (seite !== "links" && seite !== "rechts") || !c.seitenbezogen) return "voll";
  if (c.glied !== modellX.glied || arbeitsseite === seite) return "voll";
  const m: Record<Gegenseite, Wirkung> = { frei: "keine", traegt: "max-vorsicht", steht: "voll" };
  const w = m[modellX.gegenseite];
  if (!w) throw new Error(`Unbekannte Gegenseite: ${String(modellX.gegenseite)}`);
  return w;
}

interface Vorb {
  c: Beschwerde;
  g: Grenzen;
  empf: Map<string, Empfohlen>;
  aFull: Record<string, string | null>;
  sperren: Sperre[];
  seite: SeiteWert | null;
  empfIds: Set<string>;
}

function sortiere(gr: Grund[]): Grund[] {
  return gr.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] !== b[2] ? a[2] - b[2] : a[3] - b[3]));
}

export interface BewertungsOptionen {
  /** Seitenmodell je Übung; Vorgabe: das der Datenbank. */
  modell?: Record<string, SeitenmodellEintrag>;
  /** Stützfaktoren je Gliedmaße; Vorgabe: die der Datenbank. */
  stuetz?: Record<string, string[]>;
}

/** Bewertet Übungen für alle aktiven Beschwerden. `gruende` sind nach [beschwerde, faktor, wert, rang] sortiert.
 *  Bei einseitigen Übungen mit einseitiger Beschwerde: `seiten` je Seite; `status` = BESTER Seitenstatus (Übung bleibt
 *  sichtbar), `status_schlechteste` = schlechtester (= Wertung ohne Seitenmodell). */
export function bewerteAlle(db: BeschwerdenDb, aktiv: readonly AktiveBeschwerde[], uebungen: readonly BewertungsUebung[], opt: BewertungsOptionen = {}): UebungsBewertung[] {
  const modell = opt.modell ?? db.modell;
  const stuetz = opt.stuetz ?? db.stuetz;
  const pre: Vorb[] = aktiv.map((e) => {
    const c = db.cond.get(e[0]);
    if (!c) throw new Error(`Unbekannte Beschwerde: ${e[0]}`);
    const aFull = antwortenKomplett(c, e[1]);
    const { grenzen, sperren } = grenzenMit(c, aFull);
    const empf = new Map<string, Empfohlen>();
    for (const x of c.empfohlen ?? []) empf.set(x.uebung, x);
    return { c, g: grenzen, empf, aFull, sperren, seite: e[2] ?? null, empfIds: new Set((c.empfohlen ?? []).map((x) => x.uebung)) };
  });
  const res: UebungsBewertung[] = [];
  for (const x of uebungen) {
    if (x.entfernt) continue;
    const mx = x.unilateral ? modell[x.id] : undefined;

    const bew = (bel: Record<string, number>, ws: "links" | "rechts" | null): { s: number; gr: Grund[]; hint: boolean } => {
      let gesamt = 0;
      const gr: Grund[] = [];
      let hint = false;
      for (const p of pre) {
        const wirk = seitenWirkung(p.c, p.seite, mx, ws);
        if (wirk === "keine") continue;
        const st = statusMit(p.g, bel);
        let r = st.worst;
        const gg: [string, number, number][] = st.gruende;
        const e = p.empf.get(x.id);
        if (e && !(e.nicht_wenn && passt(e.nicht_wenn, p.aFull))) r = Math.min(r, rang(e.max_status, "vorsicht"));
        if (gg.some((q) => q[2] === -1)) hint = true;
        for (const sp of p.sperren) {
          // Sperren gelten immer, auch für empfohlene Übungen
          if (sperreTrifft(sp, x)) {
            const rr = rang(sp.status, "ausblenden");
            r = Math.max(r, rr);
            gg.push(["@sperre", 0, rr]);
          }
        }
        if (wirk === "max-vorsicht") {
          // Gegenseite trägt mit: höchstens „Vorsicht“ – AUSSER bei den Stützfaktoren der Gliedmaße (F1).
          const sf: Grenzen = {};
          for (const f of stuetz[mx!.glied] ?? []) if (f in p.g) sf[f] = p.g[f]!;
          const rs = statusMit(sf, bel).worst;
          r = Math.max(Math.min(r, 1), rs);
        }
        if (r > gesamt) gesamt = r;
        for (const [f, w, rr] of gg) gr.push([p.c.id, f, w, rr]);
      }
      return { s: gesamt, gr, hint };
    };

    const auswerten = (ws: "links" | "rechts" | null): { s: number; s0: number; anp: string | null; gr: Grund[]; h: boolean } => {
      const b0 = bew(x.belastung, ws);
      let { s, gr, hint: h } = b0;
      let anp: string | null = null;
      if (b0.s > 0) {
        let best: { s: number; gr: Grund[]; h: boolean; id: string } | null = null;
        for (const a of x.anpassungen ?? []) {
          const b2: Record<string, number> = { ...x.belastung };
          for (const [f, v] of Object.entries(a.aendert)) {
            if (v === 0) delete b2[f];
            else b2[f] = v;
          }
          const r2 = bew(b2, ws);
          if (r2.s < b0.s && (best === null || r2.s < best.s)) best = { s: r2.s, gr: r2.gr, h: r2.hint, id: a.id };
        }
        if (best) {
          // mit Anpassung: mindestens „Vorsicht + So geht's“, nie „ok“
          s = Math.max(best.s, 1);
          gr = best.gr;
          h = best.h;
          anp = best.id;
        }
      }
      return { s, s0: b0.s, anp, gr: sortiere(gr), h: h && s === 0 };
    };

    const geteilt =
      mx !== undefined && pre.some((p) => seitenWirkung(p.c, p.seite, mx, "links") !== seitenWirkung(p.c, p.seite, mx, "rechts"));
    const em = pre.some((p) => p.empfIds.has(x.id));
    if (!geteilt) {
      const r = auswerten(null);
      res.push({ id: x.id, status: NAME[r.s]!, status_ohne_anpassung: NAME[r.s0]!, anpassung: r.anp, hinweis: r.h, gruende: r.gr, empfohlen: em });
      continue;
    }
    const L = auswerten("links");
    const R = auswerten("rechts");
    const beste = R.s < L.s || (R.s === L.s && R.s0 < L.s0) ? R : L; // min mit Schlüssel (s, s0): erster Minimalwert
    const seitenErg = (r: typeof L): SeitenErgebnis => ({
      status: NAME[r.s]!, status_ohne_anpassung: NAME[r.s0]!, anpassung: r.anp, hinweis: r.h, gruende: r.gr,
    });
    res.push({
      id: x.id, status: NAME[beste.s]!, status_ohne_anpassung: NAME[beste.s0]!, anpassung: beste.anp, hinweis: beste.h,
      gruende: beste.gr, empfohlen: em, status_schlechteste: NAME[Math.max(L.s, R.s)]!,
      seiten: { links: seitenErg(L), rechts: seitenErg(R) },
    });
  }
  return res;
}

/** Bewertung einer einzelnen Beschwerde (Kurzform). */
export function bewerteEine(db: BeschwerdenDb, id: string, antworten: Antworten | null | undefined, seite: SeiteWert | null | undefined, uebungen: readonly BewertungsUebung[]): UebungsBewertung[] {
  return bewerteAlle(db, [[id, antworten ?? null, seite ?? null]], uebungen);
}
