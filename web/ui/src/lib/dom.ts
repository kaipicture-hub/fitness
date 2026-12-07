// Kleine DOM-Hilfen (ohne Framework). Setzt nie innerHTML mit Fremdtext.
type Attr = string | number | boolean | null | undefined;
export type Kind = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, Attr> = {},
  ...kinder: Kind[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const k of kinder) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k);
  }
  return el;
}

let zaehler = 0;
export function neueId(praefix = "fit"): string {
  zaehler += 1;
  return `${praefix}-${zaehler}`;
}

export function bewegungReduziert(): boolean {
  const root = document.documentElement;
  if (root.dataset["bewegung"] === "reduziert") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const FOKUSBAR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
