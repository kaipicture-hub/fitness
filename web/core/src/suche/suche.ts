// Suche: Normalisierung, Synonyme, Tippfehler-Toleranz, Füllwörter, Orts-Wörter, Ranking.
// Port von data/merge.py baue_suche(); Rangfolge: Score absteigend, prioritaet, Namenslänge, Name, dann Katalogreihenfolge.
// Golden: suche.json (42 Suchtests + 2765 erweiterte Anfragen). Einzige bewusste Festlegung: bei Gleichstand der
// Tippfehler-Korrektur (gleicher Abstand UND gleiche Häufigkeit) gewinnt das zuerst indizierte Wort (Katalogreihenfolge,
// wie Python-Counter; nur innerhalb EINER Übung hängt Python von der Set-Reihenfolge ab, dort Einfügereihenfolge).
import { dl, laenge, norm, stem, tokens, vergleiche } from "./normalisierung.ts";
import type { KatalogUebung, MuskelNamen, SuchDaten } from "./typen.ts";

interface IndexEintrag {
  x: KatalogUebung;
  strong: Set<string>;
  weak: Set<string>;
  phrases: Set<string>;
  kat: Set<string>;
}

export interface Suchindex {
  suche(q: string): KatalogUebung[];
}

const hat = <T>(a: ReadonlySet<T>, b: Iterable<T>): boolean => {
  for (const v of b) if (a.has(v)) return true;
  return false;
};

export function baueSuche(katalog: readonly KatalogUebung[], daten: SuchDaten, muskelNamen: MuskelNamen = {}): Suchindex {
  const syn = new Map(Object.entries(daten.synonyme).filter(([k]) => !k.startsWith("_")));
  const stopp = new Set(daten.stoppwoerter);
  const orte = new Map(Object.entries(daten.ortswoerter));
  const index: IndexEintrag[] = [];
  for (const x of katalog) {
    if (x.entfernt) continue;
    const strong = new Set<string>();
    let weak = new Set<string>();
    const phrasen = [x.name, x.kurzname, x.name_en, ...x.aliases];
    for (const ph of phrasen) {
      const toks = tokens(ph);
      for (const t of toks) strong.add(stem(t));
      strong.add(stem(toks.join("")));
      for (let i = 0; i + 1 < toks.length; i++) strong.add(stem(toks[i]! + toks[i + 1]!));
    }
    for (const w of [x.category, x.typ, stem(x.familie.replaceAll("-", "")), ...x.familie.split("-")]) weak.add(w);
    for (const m of x.muscles_hint.primary) {
      for (const w of [...m.split("-"), m.replaceAll("-", ""), m]) weak.add(w);
      const mn = muskelNamen[m];
      if (mn) for (const t of tokens(mn.name ?? "")) weak.add(stem(t));
    }
    const phrases = new Set([x.name, x.kurzname, x.name_en, ...x.aliases].map((ph) => stem(norm(ph).replaceAll(" ", ""))));
    const kat = new Set([x.category, x.typ, ...x.muscles_hint.primary]);
    weak = new Set([...[...weak].map(stem), ...weak]);
    index.push({ x, strong, weak, phrases, kat });
  }

  const vokab = new Map<string, number>();
  const zaehle = (w: string): void => void vokab.set(w, (vokab.get(w) ?? 0) + 1);
  for (const e of index) for (const w of new Set([...e.strong, ...e.weak])) zaehle(w);
  for (const w of new Set([...syn.keys()].map(stem))) zaehle(w);
  const vokabWoerter = [...vokab.keys()];

  /** Tippfehler-Toleranz: unbekanntes Wort -> nächstes bekanntes (DL ≤ 1 ab 5, ≤ 2 ab 9 Zeichen). */
  const korrigiere = (t: string): string => {
    const st = stem(t);
    if (vokab.has(st) || syn.has(t) || (st.length >= 3 && vokabWoerter.some((w) => w.startsWith(st)))) return t;
    const maxd = t.length >= 9 ? 2 : t.length >= 5 ? 1 : 0;
    let best: { d: number; n: number; w: string } | null = null;
    for (const [w, n] of vokab) {
      if (Math.abs(w.length - st.length) > maxd) continue;
      const d = dl(st, w, maxd);
      if (d > maxd) continue;
      if (best === null || d < best.d || (d === best.d && n > best.n)) best = { d, n, w };
    }
    return best ? best.w : t;
  };

  const suche = (q: string): KatalogUebung[] => {
    const toks = tokens(q).map((t) => (orte.has(t) ? t : korrigiere(t)));
    const ortfilter = new Set(toks.filter((t) => orte.has(t)).map((t) => orte.get(t)!));
    const qt = toks.filter((t) => !stopp.has(t) && !orte.has(t));
    if (qt.length === 0) return [];
    const qphrase = stem(qt.join(""));
    const res: { score: number; x: KatalogUebung }[] = [];
    for (const { x, strong, weak, phrases, kat } of index) {
      if (ortfilter.size > 0 && ![...ortfilter].every((o) => x.orte.includes(o))) continue;
      let score = phrases.has(qphrase) ? 5 : 0;
      let ok = true;
      for (const t of qt) {
        const sy = syn.get(t) ?? [];
        const cands = new Set<string>([stem(t), ...sy.map(stem), ...sy]);
        let s = 0;
        if (hat(strong, cands)) s = 3;
        else if (hat(weak, cands)) s = hat(kat, cands) ? 3 : 2;
        else if (t.length >= 3 && [...cands].some((c) => [...strong].some((w) => w.startsWith(c)))) s = 1;
        if (s === 0) { ok = false; break; }
        if (hat(kat, cands)) s += 1;
        score += s;
      }
      if (ok) res.push({ score, x });
    }
    // Array.prototype.sort ist stabil (Katalogreihenfolge bei Gleichstand)
    res.sort((a, b) =>
      b.score - a.score || a.x.prioritaet - b.x.prioritaet || laenge(a.x.name) - laenge(b.x.name) || vergleiche(a.x.name, b.x.name));
    return res.map((r) => r.x);
  };
  return { suche };
}
