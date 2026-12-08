// Normalisierung, Wortstamm, Damerau-Levenshtein – exakt wie data/merge.py (norm, stem, dl). Golden: primitive.json.

/** klein, ä→ae, ö→oe, ü→ue, ß→ss, Diakritika weg, alles außer a-z0-9 → Leerzeichen, getrimmt. */
export function norm(s: string): string {
  const t = s.toLowerCase().replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss");
  // eslint-disable-next-line no-control-regex
  const a = t.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  return a.replace(/[^a-z0-9]+/g, " ").trim();
}

export function tokens(s: string): string[] {
  const n = norm(s);
  return n === "" ? [] : n.split(" ");
}

/** Einfacher Wortstamm (Endungen en/er/e/n/s); Kurzformen mit 4 Zeichen verlieren ein „s“. */
export function stem(t: string): string {
  if (t.length > 4) {
    for (const suf of ["en", "er", "e", "n", "s"]) {
      if (t.endsWith(suf) && t.length - suf.length >= 3) return t.slice(0, t.length - suf.length);
    }
  }
  if (t.length === 4 && t.endsWith("s")) return t.slice(0, -1);
  return t;
}

/** Damerau-Levenshtein (optimal string alignment); liefert maxd+1, sobald der Abstand > maxd ist. */
export function dl(a: string, b: string, maxd: number): number {
  if (Math.abs(a.length - b.length) > maxd) return maxd + 1;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    d.push(new Array<number>(b.length + 1).fill(0));
    d[i]![0] = i;
  }
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = maxd + 1;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
      best = Math.min(best, v);
    }
    if (best > maxd) return maxd + 1;
  }
  return d[a.length]![b.length]!;
}

/** Codepoint-Länge (wie Python len). */
export const laenge = (s: string): number => [...s].length;

/** Vergleich nach Codepoints (wie Python-Stringvergleich). */
export function vergleiche(a: string, b: string): number {
  const x = [...a], y = [...b];
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const p = x[i]!.codePointAt(0)!, q = y[i]!.codePointAt(0)!;
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length === y.length ? 0 : x.length < y.length ? -1 : 1;
}
