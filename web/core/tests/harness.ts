/**
 * Test-Harness: unter Vitest (Env VITEST) werden `describe/it/expect` von Vitest verwendet, sonst läuft ein
 * minimaler Ersatz auf `node:test` + `node:assert` (keine Fremdpakete, Netz gesperrt).
 * Die Testdateien benutzen nur die Schnittmenge: describe, it, expect(...).{toBe,toEqual,toBeTruthy,toBeFalsy,
 * toBeUndefined,toBeNull,toBeGreaterThan,toBeLessThan,toHaveLength,toContain,toMatch,toThrow} und `.not` dafür.
 */
interface Erwartung {
  toBe(e: unknown): void;
  toEqual(e: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toBeUndefined(): void;
  toBeNull(): void;
  toBeGreaterThan(e: number): void;
  toBeLessThan(e: number): void;
  toHaveLength(n: number): void;
  toContain(e: unknown): void;
  toMatch(re: RegExp): void;
  toThrow(teil?: string | RegExp | (new (...a: never[]) => Error)): void;
  not: Omit<Erwartung, "not">;
}
type Fn = () => void | Promise<void>;
type Suite = (name: string, fn: Fn) => void;

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const imVitest = env?.["VITEST"] !== undefined;

export let describe: Suite;
export let it: Suite;
export let expect: (wert: unknown) => Erwartung;

if (imVitest) {
  const name = "vitest";
  const v = (await import(/* @vite-ignore */ name)) as { describe: Suite; it: Suite; expect: (w: unknown) => Erwartung };
  describe = v.describe;
  it = v.it;
  expect = v.expect;
} else {
  // @ts-ignore – nur ohne installierte Node-Typen nötig
  const nt = (await import("node:test")) as { describe: Suite; it: Suite };
  // @ts-ignore – nur ohne installierte Node-Typen nötig
  const assertMod = (await import("node:assert/strict")) as { default: Record<string, (...a: unknown[]) => void> };
  const a = assertMod.default;
  describe = nt.describe;
  it = nt.it;
  const bauen = (w: unknown, negiert: boolean): Omit<Erwartung, "not"> => {
    const pruefe = (ok: boolean, meldung: string): void => {
      if (ok === negiert) a["fail"]!(`${negiert ? "nicht " : ""}erwartet: ${meldung}`);
    };
    const gleich = (x: unknown, y: unknown): boolean => {
      try {
        a["deepStrictEqual"]!(x, y);
        return true;
      } catch {
        return false;
      }
    };
    const zeige = (x: unknown): string => {
      try {
        return JSON.stringify(x);
      } catch {
        return String(x);
      }
    };
    return {
      toBe: (e) => pruefe(Object.is(w, e), `${zeige(w)} === ${zeige(e)}`),
      toEqual: (e) => pruefe(gleich(w, e), `${zeige(w)} deep-equal ${zeige(e)}`),
      toBeTruthy: () => pruefe(Boolean(w), `${zeige(w)} truthy`),
      toBeFalsy: () => pruefe(!w, `${zeige(w)} falsy`),
      toBeUndefined: () => pruefe(w === undefined, `${zeige(w)} undefined`),
      toBeNull: () => pruefe(w === null, `${zeige(w)} null`),
      toBeGreaterThan: (e) => pruefe((w as number) > e, `${zeige(w)} > ${e}`),
      toBeLessThan: (e) => pruefe((w as number) < e, `${zeige(w)} < ${e}`),
      toHaveLength: (n) => pruefe((w as { length: number }).length === n, `Länge ${(w as { length: number }).length} == ${n}`),
      toContain: (e) => pruefe(typeof w === "string" ? w.includes(e as string) : (w as unknown[]).includes(e), `${zeige(w)} enthält ${zeige(e)}`),
      toMatch: (re) => pruefe(re.test(w as string), `${zeige(w)} passt auf ${String(re)}`),
      toThrow: (teil) => {
        let meldung: string | null = null;
        let fehlerObj: unknown;
        try {
          (w as () => void)();
        } catch (e) {
          fehlerObj = e;
          meldung = e instanceof Error ? e.message : String(e);
        }
        let trifft: boolean;
        if (meldung === null) trifft = false;
        else if (teil === undefined) trifft = true;
        else if (typeof teil === "function") trifft = fehlerObj instanceof teil;
        else if (typeof teil === "string") trifft = meldung.includes(teil);
        else trifft = teil.test(meldung);
        pruefe(trifft, `Funktion wirft${teil ? " " + String(teil) : ""} (war: ${meldung})`);
      },
    };
  };
  expect = (w) => ({ ...bauen(w, false), not: bauen(w, true) });
}

/**
 * Faktor für reine Leistungs-Grenzen (Env `ZEIT_FAKTOR`, Standard 1; CI setzt 2, weil die Runner langsamer sind).
 * Nur für Zeit-Asserts verwenden, nie für Verhaltens-Prüfungen.
 */
export const zeitFaktor = Math.max(1, Number(env?.["ZEIT_FAKTOR"]) || 1);

/** Deterministischer Zufall (mulberry32) für Eigenschaftstests. */
export function zufall(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
