// Basisfunktionen der Erkennung: Port von norm / norm_keep / dl (tools/conditions_engine.py), Golden: primitive.json.
// Keine Locale-Funktionen: Umlaute werden vor NFKD ersetzt, danach alles außerhalb ASCII verworfen.

function zuAscii(s: string): string {
  const t = s.toLowerCase().replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss");
  // Python: normalize("NFKD").encode("ascii", "ignore")
  return t.normalize("NFKD").replace(/[^\u0000-\u007f]/g, "");
}

/** Kleinschreibung, ASCII, nur [a-z0-9], Wörter durch ein Leerzeichen getrennt. */
export function norm(s: string): string {
  return zuAscii(s).replace(/[^a-z0-9]+/g, " ").trim();
}

/** Wie `norm`, aber Trenner (, ; . Zeilenumbruch / + &) bleiben für die Abschnittsbildung erhalten. */
export function normKeep(s: string): string {
  return zuAscii(s).replace(/[:()"'!?]/g, " ").replaceAll("-", " ");
}

/** Damerau-Levenshtein (OSA); gibt `maxd + 1` zurück, sobald die Distanz sicher größer als `maxd` ist. */
export function dl(a: string, b: string, maxd: number): number {
  const A = Array.from(a);
  const B = Array.from(b);
  const la = A.length;
  const lb = B.length;
  if (Math.abs(la - lb) > maxd) return maxd + 1;
  const w = lb + 1;
  const d = new Int32Array((la + 1) * w);
  for (let i = 0; i <= la; i++) d[i * w] = i;
  for (let j = 0; j <= lb; j++) d[j] = j;
  for (let i = 1; i <= la; i++) {
    let best = maxd + 1;
    for (let j = 1; j <= lb; j++) {
      const c = A[i - 1] === B[j - 1] ? 0 : 1;
      let v = Math.min(d[(i - 1) * w + j]! + 1, d[i * w + j - 1]! + 1, d[(i - 1) * w + j - 1]! + c);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) v = Math.min(v, d[(i - 2) * w + j - 2]! + 1);
      d[i * w + j] = v;
      if (v < best) best = v;
    }
    if (best > maxd) return maxd + 1;
  }
  return d[la * w + lb]!;
}
