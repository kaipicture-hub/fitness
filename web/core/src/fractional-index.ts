/**
 * Fractional-Index (Reihenfolge-Schlüssel als String, Basis 62), nach dem Verfahren von David Greenspan
 * ("Implementing Fractional Indexing"), eigene Umsetzung. `position` ist nie eine Ganzzahl (datenmodell.md §2).
 * Erste Schlüssel: "a0", "a1" …; zwischen "a0" und "a1": "a0V".
 */

const ZIFFERN = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const NULL_ZIFFER = ZIFFERN[0]!;
const LETZTE_ZIFFER = ZIFFERN[ZIFFERN.length - 1]!;
const KLEINSTER = "A" + NULL_ZIFFER.repeat(26);

function ziffer(i: number): string {
  return ZIFFERN[i]!;
}

function mittelpunkt(a: string, b: string | null): string {
  if (b !== null && a >= b) throw new Error(`${a} >= ${b}`);
  if (a.endsWith(NULL_ZIFFER) || (b !== null && b.endsWith(NULL_ZIFFER))) throw new Error("Schlüssel endet auf 0");
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? NULL_ZIFFER) === b[n]) n++;
    if (n > 0) return b.slice(0, n) + mittelpunkt(a.slice(n), b.slice(n));
  }
  const da = a.length > 0 ? ZIFFERN.indexOf(a[0]!) : 0;
  const db = b !== null ? ZIFFERN.indexOf(b[0]!) : ZIFFERN.length;
  if (db - da > 1) return ziffer(Math.round(0.5 * (da + db)));
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return ziffer(da) + mittelpunkt(a.slice(1), null);
}

function ganzzahlLaenge(kopf: string): number {
  if (kopf >= "a" && kopf <= "z") return kopf.charCodeAt(0) - 97 + 2;
  if (kopf >= "A" && kopf <= "Z") return 90 - kopf.charCodeAt(0) + 2;
  throw new Error(`Ungültiger Schlüsselkopf: ${kopf}`);
}

function ganzzahlTeil(key: string): string {
  const l = ganzzahlLaenge(key[0] ?? "");
  if (l > key.length) throw new Error(`Ungültiger Schlüssel: ${key}`);
  return key.slice(0, l);
}

function pruefeSchluessel(key: string): void {
  if (key === KLEINSTER) throw new Error(`Ungültiger Schlüssel: ${key}`);
  const i = ganzzahlTeil(key);
  if (key.slice(i.length).endsWith(NULL_ZIFFER)) throw new Error(`Ungültiger Schlüssel: ${key}`);
}

/** true, wenn `key` ein gültiger Positionsschlüssel ist. */
export function istPosition(key: unknown): key is string {
  if (typeof key !== "string" || key === "") return false;
  try {
    pruefeSchluessel(key);
    return /^[0-9A-Za-z]+$/.test(key);
  } catch {
    return false;
  }
}

function erhoehe(x: string): string | null {
  const kopf = x[0]!;
  const ziffern = x.slice(1).split("");
  let uebertrag = true;
  for (let i = ziffern.length - 1; uebertrag && i >= 0; i--) {
    const d = ZIFFERN.indexOf(ziffern[i]!) + 1;
    if (d === ZIFFERN.length) ziffern[i] = NULL_ZIFFER;
    else {
      ziffern[i] = ziffer(d);
      uebertrag = false;
    }
  }
  if (uebertrag) {
    if (kopf === "Z") return "a" + NULL_ZIFFER;
    if (kopf === "z") return null;
    const h = String.fromCharCode(kopf.charCodeAt(0) + 1);
    if (h > "a") ziffern.push(NULL_ZIFFER);
    else ziffern.pop();
    return h + ziffern.join("");
  }
  return kopf + ziffern.join("");
}

function erniedrige(x: string): string | null {
  const kopf = x[0]!;
  const ziffern = x.slice(1).split("");
  let borgen = true;
  for (let i = ziffern.length - 1; borgen && i >= 0; i--) {
    const d = ZIFFERN.indexOf(ziffern[i]!) - 1;
    if (d === -1) ziffern[i] = LETZTE_ZIFFER;
    else {
      ziffern[i] = ziffer(d);
      borgen = false;
    }
  }
  if (borgen) {
    if (kopf === "a") return "Z" + LETZTE_ZIFFER;
    if (kopf === "A") return null;
    const h = String.fromCharCode(kopf.charCodeAt(0) - 1);
    if (h < "Z") ziffern.push(LETZTE_ZIFFER);
    else ziffern.pop();
    return h + ziffern.join("");
  }
  return kopf + ziffern.join("");
}

/** Schlüssel strikt zwischen `a` und `b` (null = offenes Ende). */
export function positionZwischen(a: string | null, b: string | null): string {
  if (a !== null) pruefeSchluessel(a);
  if (b !== null) pruefeSchluessel(b);
  if (a !== null && b !== null && a >= b) throw new Error(`${a} >= ${b}`);
  if (a === null) {
    if (b === null) return "a" + NULL_ZIFFER;
    const ib = ganzzahlTeil(b);
    const fb = b.slice(ib.length);
    if (ib === KLEINSTER) return ib + mittelpunkt("", fb);
    if (ib < b) return ib;
    const r = erniedrige(ib);
    if (r === null) throw new Error("Kann nicht weiter verkleinern");
    return r;
  }
  if (b === null) {
    const ia = ganzzahlTeil(a);
    const fa = a.slice(ia.length);
    const i = erhoehe(ia);
    return i === null ? ia + mittelpunkt(fa, null) : i;
  }
  const ia = ganzzahlTeil(a);
  const fa = a.slice(ia.length);
  const ib = ganzzahlTeil(b);
  const fb = b.slice(ib.length);
  if (ia === ib) return ia + mittelpunkt(fa, fb);
  const i = erhoehe(ia);
  if (i === null) throw new Error("Kann nicht weiter vergrößern");
  if (i < b) return i;
  return ia + mittelpunkt(fa, null);
}

/** `n` aufsteigende Schlüssel strikt zwischen `a` und `b`. */
export function positionenZwischen(a: string | null, b: string | null, n: number): string[] {
  if (n <= 0) return [];
  if (n === 1) return [positionZwischen(a, b)];
  if (b === null) {
    let c = positionZwischen(a, b);
    const r = [c];
    for (let i = 0; i < n - 1; i++) {
      c = positionZwischen(c, b);
      r.push(c);
    }
    return r;
  }
  if (a === null) {
    let c = positionZwischen(a, b);
    const r = [c];
    for (let i = 0; i < n - 1; i++) {
      c = positionZwischen(a, c);
      r.push(c);
    }
    return r.reverse();
  }
  const mitte = Math.floor(n / 2);
  const c = positionZwischen(a, b);
  return [...positionenZwischen(a, c, mitte), c, ...positionenZwischen(c, b, n - mitte - 1)];
}

/** Gleichstände (gleichzeitiges Umordnen auf zwei Geräten) werden nach ID entschieden. */
export function vergleichePosition(a: { position?: unknown; id: string }, b: { position?: unknown; id: string }): number {
  const pa = typeof a.position === "string" ? a.position : "";
  const pb = typeof b.position === "string" ? b.position : "";
  if (pa !== pb) return pa < pb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Position für das Einfügen an Index `ziel` (0 = Anfang) in eine bereits sortierte Liste
 * (ohne das zu verschiebende Element!). Liefert den neuen Positionsschlüssel.
 */
export function positionFuerIndex(sortiert: ReadonlyArray<{ position?: unknown }>, ziel: number): string {
  const i = Math.max(0, Math.min(ziel, sortiert.length));
  const vor = i > 0 ? sortiert[i - 1]?.position : null;
  const nach = i < sortiert.length ? sortiert[i]?.position : null;
  const a = typeof vor === "string" ? vor : null;
  const b = typeof nach === "string" ? nach : null;
  // Gleichstände (a === b) kommen nach gleichzeitigem Umordnen vor: dann hinter dem Gleichstand einfügen.
  if (a !== null && b !== null && a >= b) return positionZwischen(a, null);
  return positionZwischen(a, b);
}
