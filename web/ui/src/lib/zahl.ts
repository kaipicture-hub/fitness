// Zahlenformat de-DE ohne Intl-Abhängigkeit der Laufzeit-Locale (WebView-Locale kann abweichen).
export function formatZahl(wert: number, dezimalen = 1): string {
  const f = 10 ** dezimalen;
  const r = Math.round(wert * f) / f;
  return String(Object.is(r, -0) ? 0 : r).replace(".", ",");
}

/** Nutzereingabe („47,5“, „47.5“, „ 12 “) → Zahl oder null. */
export function parseZahl(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (s === "" || s === "." || s === "-") return null;
  if (!/^-?\d*\.?\d*$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Auf Schrittweite und Grenzen bringen (Gleitkomma-sicher). */
export function klemmen(wert: number, min: number, max: number, schritt: number): number {
  const rund = Math.round(wert / schritt) * schritt;
  const sicher = Math.round(rund * 1e6) / 1e6;
  return Math.min(max, Math.max(min, sicher));
}

/** ± ohne Einrasten auf das Raster (47 + 2,5 = 49,5), nur Grenzen und Gleitkomma-Bereinigung. */
export function schrittWeiter(wert: number, richtung: 1 | -1, schritt: number, min: number, max: number): number {
  const neu = Math.round((wert + richtung * schritt) * 1e6) / 1e6;
  return Math.min(max, Math.max(min, neu));
}
