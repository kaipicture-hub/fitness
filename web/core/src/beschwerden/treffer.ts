// Begriffssuche der Freitext-Erkennung, beschleunigt: dieselben Regeln wie `_term_treffer` (tools/conditions_engine.py),
// aber je Wort/Wortfenster nur einmal gegen alle Begriffe geprüft statt je Begriff gegen alle Wörter.
// Gemerkt wird nur innerhalb eines Aufrufs von erkenne(); die vorberechneten Begriffsdaten hängen an der Datenbank.
import type { BeschwerdenDb } from "./db.ts";
import { drittelFehlt, innerhalb1 } from "./norm.ts";

const SUFFIX_OK = new Set([
  "schmerz", "schmerzen", "gelenk", "gelenks", "probleme", "problem", "verletzung", "beschwerden", "arthrose",
  "op", "bruch", "riss", "prothese", "tep", "schaden", "weh", "ziehen", "stechen", "entzuendung", "instabil",
]);

/** A4.1: Tippfehler-Suche nur für Wörter bis zu dieser Länge. */
export const MAX_FUZZY_TOKEN = 40;

export type Fund = readonly [start: number, ende: number, fuzzy: boolean];

/** Fundstellen je Begriff in einem Abschnitt; Begriffe ohne Fund fehlen. */
export interface Funde {
  exakt: Map<string, Fund[]>;
  /** exakte und Tippfehler-Funde */
  alle: Map<string, Fund[]>;
}

interface Begriff {
  t: string;
  /** Fehlertoleranz nach Länge */
  k: number;
  /** vorkommende Zeichen als Bitmaske */
  maske: number;
  /** Kompositum-Ausnahmen, die den Begriff enthalten */
  rel: string[];
  /** Tippfehler-Suche erlaubt (nur Einwort-Begriffe) */
  fz: boolean;
  /** Mehrwort-Begriffe: Wörter, je Wort Tippfehler erlaubt (lang genug, keine Ausnahme) und Toleranz */
  teile: { t: string; fz: boolean; k: number }[];
}

interface Vokabular {
  einwort: Begriff[];
  /** Mehrwort-Begriffe nach Wortzahl */
  mehrwort: Map<number, Begriff[]>;
  leer: boolean;
  teilMin: number;
  /** Alltagswörter: nie unscharf getroffen */
  alltag: Set<string>;
}

function fehler(n: number): number {
  return n >= 9 ? 2 : n >= 5 ? 1 : 0;
}

/** Zeichen dürfen sich ein Bit teilen: Die Schranke in `zuWeit` bleibt dann gültig. */
function maske(s: string): number {
  let m = 0;
  for (let i = 0; i < s.length; i++) m |= 1 << (s.charCodeAt(i) - 97);
  return m;
}

/** True, wenn mehr als `k` verschiedene Zeichen des Begriffs im Wort fehlen: Dann ist die Distanz sicher größer als `k`
 *  (jede Einfügung/Ersetzung liefert höchstens ein neues Zeichen, ein Tausch keines). Gilt auch für Teilstrings. */
function zuWeit(begriff: number, wort: number, k: number): boolean {
  let fehlt = begriff & ~wort;
  for (let i = 0; i < k && fehlt !== 0; i++) fehlt &= fehlt - 1;
  return fehlt !== 0;
}

// Wiederverwendete Zeilen für abstandHoechstens (kein Anlegen einer Matrix je Vergleich).
let z0 = new Int32Array(64);
let z1 = new Int32Array(64);
let z2 = new Int32Array(64);

/** `dl(a, b, k) <= k` für ASCII-Strings (Ausgabe von norm), mit frühem Abbruch. */
function abstandHoechstens(a: string, b: string, k: number): boolean {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > k) return false;
  if (lb >= z0.length) {
    z0 = new Int32Array(lb + 64);
    z1 = new Int32Array(lb + 64);
    z2 = new Int32Array(lb + 64);
  }
  let vv = z0; // Zeile i-2
  let v = z1; // Zeile i-1
  let n = z2; // Zeile i
  for (let j = 0; j <= lb; j++) v[j] = j;
  for (let i = 1; i <= la; i++) {
    const ca = a.charCodeAt(i - 1);
    n[0] = i;
    let best = k + 1;
    for (let j = 1; j <= lb; j++) {
      const cb = b.charCodeAt(j - 1);
      let x = v[j - 1]! + (ca === cb ? 0 : 1);
      const weg = v[j]! + 1;
      if (weg < x) x = weg;
      const dazu = n[j - 1]! + 1;
      if (dazu < x) x = dazu;
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
        const tausch = vv[j - 2]! + 1;
        if (tausch < x) x = tausch;
      }
      n[j] = x;
      if (x < best) best = x;
    }
    if (best > k) return false;
    const frei = vv;
    vv = v;
    v = n;
    n = frei;
  }
  return v[lb]! <= k;
}

const vokabulare = new WeakMap<BeschwerdenDb, Vokabular>();

function vokabular(db: BeschwerdenDb): Vokabular {
  let v = vokabulare.get(db);
  if (v) return v;
  const fz = db.quelle.lexikon.fuzzy;
  const ausn = fz.kompositum_ausnahmen ?? [];
  const fzAusn = new Set(fz.ausnahmen ?? []);
  const terme = new Set<string>();
  for (const l of db.regBegriffe.values()) for (const t of l) terme.add(t);
  for (const l of db.artBegriffe.values()) for (const t of l) terme.add(t);
  for (const ix of db.idx) for (const t of ix.phrasen) terme.add(t);
  v = { einwort: [], mehrwort: new Map(), leer: terme.delete(""), teilMin: Math.max(6, fz.kompositum_min_laenge + 2), alltag: db.alltag };
  for (const t of terme) {
    const n = t.split(" ").length;
    const b: Begriff = {
      t,
      k: fehler(t.length),
      maske: maske(t),
      rel: n === 1 ? ausn.filter((x) => x.includes(t)) : [],
      fz: n === 1 && t.length >= fz.min_laenge_1_fehler && !fzAusn.has(t),
      teile: n === 1 ? [] : t.split(" ").map((x) => ({ t: x, fz: x.length >= fz.min_laenge_1_fehler && !fzAusn.has(x), k: fehler(x.length) })),
    };
    if (n === 1) v.einwort.push(b);
    else {
      const l = v.mehrwort.get(n);
      if (l) l.push(b);
      else v.mehrwort.set(n, [b]);
    }
  }
  vokabulare.set(db, v);
  return v;
}

/** Alle Einwort-Begriffe, die das Wort trifft: [Begriff, Tippfehler]. */
function wortTreffer(tok: string, v: Vokabular): [string, boolean][] {
  const out: [string, boolean][] = [];
  const m = maske(tok);
  const fzWort = tok.length >= 4 && tok.length <= MAX_FUZZY_TOKEN && !v.alltag.has(tok);
  for (const b of v.einwort) {
    const t = b.t;
    const n = t.length;
    if (tok === t) {
      out.push([t, false]);
      continue;
    }
    if (b.rel.length > 0 && b.rel.some((x) => tok.includes(x))) continue; // z. B. "bankdruecken" enthält nicht "ruecken"
    if (tok.length > n) {
      if (
        (n >= v.teilMin && tok.includes(t)) || // Kompositum: Teilstring
        (n >= 4 && tok.endsWith(t)) || // Grundwort hinten (kreuzbandriss, knoechelbruch)
        (n >= 4 && tok.startsWith(t) && SUFFIX_OK.has(tok.slice(n))) // knieschmerzen, kniegelenk
      ) {
        out.push([t, false]);
        continue;
      }
    }
    if (!fzWort || !b.fz || zuWeit(b.maske, m, b.k)) continue;
    if (abstandHoechstens(tok, t, b.k)) {
      out.push([t, true]);
    } else if (tok.length > n + 2 && n >= 6 && !zuWeit(b.maske, m, 1) && !drittelFehlt(tok, t)) {
      // Tippfehler im Kompositum: Teilstring-Fenster gleicher Länge ± 1
      fenster: for (let L = n - 1; L <= n + 1; L++) {
        for (let s = 0; s <= tok.length - L; s++) {
          if (innerhalb1(tok.slice(s, s + L), t)) {
            out.push([t, true]);
            break fenster;
          }
        }
      }
    }
  }
  return out;
}

/** Mehrwort-Begriff unscharf: jedes Wort gleich oder ein Tippfehler im langen Wort; kurze Wörter (op, tep, mein) und
 *  Alltagswörter müssen exakt stimmen ("Rücken an" ≠ "Rücken OP"). Wie `_wort_ok` in Python. */
function woerterOk(win: string[], b: Begriff, alltag: Set<string>): boolean {
  for (let i = 0; i < b.teile.length; i++) {
    const w = win[i]!;
    const x = b.teile[i]!;
    if (w === x.t) continue;
    if (!x.fz || alltag.has(w) || !abstandHoechstens(w, x.t, x.k)) return false;
  }
  return true;
}

/** Alle Mehrwort-Begriffe, die das Wortfenster (mit Leerzeichen verbunden) trifft. */
function fensterTreffer(win: string[], liste: Begriff[], alltag: Set<string>): [string, boolean][] {
  const out: [string, boolean][] = [];
  const a = win.join(" ");
  const m = maske(a);
  for (const b of liste) {
    if (a === b.t) out.push([b.t, false]);
    else if (b.k && !zuWeit(b.maske, m, b.k) && abstandHoechstens(a, b.t, b.k) && woerterOk(win, b, alltag)) out.push([b.t, true]);
  }
  return out;
}

/** Liefert die Suche für einen Aufruf von erkenne(): gleiche Wörter/Fenster werden nur einmal geprüft. */
export function sucher(db: BeschwerdenDb): (tokens: string[]) => Funde {
  const v = vokabular(db);
  const gemerkt = new Map<string, [string, boolean][]>(); // Wörter ohne, Fenster mit Leerzeichen: keine Überschneidung
  return (tokens) => {
    const exakt = new Map<string, Fund[]>();
    const alle = new Map<string, Fund[]>();
    const eintragen = (m: Map<string, Fund[]>, t: string, f: Fund): void => {
      const l = m.get(t);
      if (l) l.push(f);
      else m.set(t, [f]);
    };
    const uebernehmen = (treffer: [string, boolean][], s: number, e: number): void => {
      for (const [t, f] of treffer) {
        const fund: Fund = [s, e, f];
        eintragen(alle, t, fund);
        if (!f) eintragen(exakt, t, fund);
      }
    };
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      let r = gemerkt.get(tok);
      if (!r) gemerkt.set(tok, (r = wortTreffer(tok, v)));
      uebernehmen(r, i, i + 1);
    }
    for (const [n, liste] of v.mehrwort) {
      for (let i = 0; i <= tokens.length - n; i++) {
        const win = tokens.slice(i, i + n);
        const a = win.join(" ");
        let r = gemerkt.get(a);
        if (!r) gemerkt.set(a, (r = fensterTreffer(win, liste, v.alltag)));
        uebernehmen(r, i, i + n);
      }
    }
    // Leerer Begriff (Python: Fenster der Länge 0 an jeder Stelle)
    if (v.leer) for (let i = 0; i <= tokens.length; i++) uebernehmen([["", false]], i, i);
    return { exakt, alle };
  };
}
