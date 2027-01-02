// Beschwerden-Datenbank: Inhaltspaket (`beschwerden.json` + `seitenmodell.json`) mit Indizes und vorberechneten
// Normalformen. Die Vorberechnung ändert kein Ergebnis (Python berechnet norm() bei jedem Aufruf neu).
import { norm, normKeep } from "./norm.ts";
import type {
  Beschwerde,
  BeschwerdenQuelle,
  Kombination,
  Region,
  Rueckfrage,
  SeitenmodellEintrag,
  SeitenmodellQuelle,
} from "./typen.ts";

export interface BegriffsListe {
  /** normalisierte Begriffe in Datenreihenfolge */
  begriffe: string[];
}
export interface BeschwerdeIndex {
  c: Beschwerde;
  phrasen: string[]; // norm(phrasen + umgangssprache)
  kombinationen: Kombination[];
  /** antwort_aus_text je Frage; Regex mit Flag "g" (nur über matchAll benutzen, siehe musterTrifft) */
  frageRegex: Map<Rueckfrage, { regex: RegExp; option: string; frageId: string }[]>;
  regionen: Set<string>;
}
export interface BeschwerdenDb {
  quelle: BeschwerdenQuelle;
  conditions: Beschwerde[];
  cond: Map<string, Beschwerde>;
  reg: Map<string, Region>;
  /** vorberechnete Normalformen */
  regBegriffe: Map<string, string[]>;
  artBegriffe: Map<string, string[]>;
  idx: BeschwerdeIndex[];
  idxById: Map<string, BeschwerdeIndex>;
  neg: Set<string>;
  negNach: Set<string>;
  fenster: number;
  trenner: { k: string; alpha: boolean; nl: boolean }[];
  /** Redewendungen als Muster über den normalisierten Text (Wortgrenzen, Leerzeichen dazwischen) */
  redewendungen: RegExp[];
  /** Hinweiswörter für lange Sätze (normalisiert) */
  hinweise: Set<string>;
  /** Alltagswörter ohne Tippfehler-Suche */
  alltag: Set<string>;
  /** Region + Art -> erste Beschwerde mit dieser Kombination (Schlüssel `region|art`) */
  kombi: Map<string, string>;
  seitenWoerter: Map<string, Set<string>>;
  seitenAlle: Set<string>;
  /** lexikon.bezug als Regex (fremd/frueher ohne Flag "g", ausgeheilt mit "g" für musterTrifft) */
  bezug: { fremd: RegExp[]; frueher: RegExp[]; ausgeheilt: RegExp[] };
  /** lexikon.warnzeichen, Muster mit Flag "g" */
  warnzeichen: { id: string; text: string; notruf: boolean; muster: RegExp[] }[];
  modell: Record<string, SeitenmodellEintrag>;
  stuetz: Record<string, string[]>;
}

/** Baut die Datenbank. `seitenmodell` fehlt -> Seitenmodell leer (alle Übungen werden voll gewertet). */
export function ladeBeschwerdenDb(quelle: BeschwerdenQuelle, seitenmodell?: SeitenmodellQuelle | null): BeschwerdenDb {
  const lex = quelle.lexikon;
  const cond = new Map(quelle.conditions.map((c) => [c.id, c] as const));
  const reg = new Map(quelle.regionen.map((r) => [r.id, r] as const));
  const regBegriffe = new Map(quelle.regionen.map((r) => [r.id, r.begriffe.map(norm)] as const));
  const artBegriffe = new Map(Object.entries(lex.arten).map(([id, a]) => [id, a.begriffe.map(norm)] as const));
  const idx = quelle.conditions.map((c): BeschwerdeIndex => {
    const er = c.erkennung;
    const frageRegex = new Map<Rueckfrage, { regex: RegExp; option: string; frageId: string }[]>();
    for (const fr of c.rueckfragen) {
      frageRegex.set(
        fr,
        (fr.antwort_aus_text ?? []).map((am) => ({ regex: new RegExp(am.muster, "g"), option: am.option, frageId: fr.id })),
      );
    }
    return {
      c,
      phrasen: [...er.phrasen, ...(er.umgangssprache ?? [])].map(norm),
      kombinationen: er.kombinationen ?? [],
      frageRegex,
      regionen: new Set(c.region ?? []),
    };
  });
  const trenner = lex.trenner.map((x) => {
    const k = normKeep(x).trim();
    return { k, alpha: /^[a-z]+$/.test(k), nl: x.includes("\n") };
  });
  const redewendungen: RegExp[] = [];
  for (const r of lex.redewendungen ?? []) {
    const w = norm(r).split(" ").filter((x) => x);
    if (w.length) redewendungen.push(new RegExp("\\b" + w.join(" +") + "\\b", "g"));
  }
  const kombi = new Map<string, string>();
  for (const ix of idx) {
    for (const k of ix.kombinationen) {
      const key = k.region + "|" + k.art;
      if (!kombi.has(key)) kombi.set(key, ix.c.id);
    }
  }
  const seitenWoerter = new Map(Object.entries(lex.seiten).map(([sd, ws]) => [sd, new Set(ws.map(norm))] as const));
  const seitenAlle = new Set<string>();
  for (const s of seitenWoerter.values()) for (const w of s) seitenAlle.add(w);
  return {
    quelle,
    conditions: quelle.conditions,
    cond,
    reg,
    regBegriffe,
    artBegriffe,
    idx,
    idxById: new Map(idx.map((i) => [i.c.id, i] as const)),
    neg: new Set(lex.negationen.map(norm)),
    negNach: new Set((lex.negationen_nach ?? ["nein", "ausgeschlossen", "negativ"]).map(norm)),
    fenster: lex.negation_fenster ?? 2,
    trenner,
    redewendungen,
    hinweise: new Set((lex.beschwerde_hinweise ?? []).map(norm)),
    alltag: new Set(lex.fuzzy.alltagswoerter ?? []),
    kombi,
    seitenWoerter,
    seitenAlle,
    bezug: {
      fremd: (lex.bezug?.fremd ?? []).map((m) => new RegExp(m)),
      frueher: (lex.bezug?.frueher ?? []).map((m) => new RegExp(m)),
      ausgeheilt: (lex.bezug?.ausgeheilt ?? []).map((m) => new RegExp(m, "g")),
    },
    warnzeichen: (lex.warnzeichen ?? []).map((w) => ({ id: w.id, text: w.text, notruf: !!w.notruf, muster: w.muster.map((m) => new RegExp(m, "g")) })),
    modell: seitenmodell?.uebungen ?? {},
    stuetz: seitenmodell?.stuetzfaktoren ?? {},
  };
}
