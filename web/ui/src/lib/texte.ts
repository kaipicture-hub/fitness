import texte from "../../texte.de.json";

// Typisierte Schlüssel: „seite.heute.titel“ usw. Alle sichtbaren Texte kommen aus texte.de.json.
type Blatt<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Blatt<T[K], `${P}${K}.`>;
}[keyof T & string];

export type TextKey = Blatt<typeof texte>;

export function t(key: TextKey, werte?: Record<string, string | number>): string {
  let wert: unknown = texte;
  for (const teil of key.split(".")) {
    wert = (wert as Record<string, unknown> | undefined)?.[teil];
  }
  if (typeof wert !== "string") return key;
  let text: string = wert;
  if (!werte) return text;
  // Plural: {n¦# Frage¦# Fragen} – Einzahl bei n = 1, sonst Mehrzahl; # wird durch die Zahl ersetzt (kein „Frage(n)“, UX Nr. 28)
  text = text.replace(/\{(\w+)¦([^¦{}]*)¦([^¦{}]*)\}/g, (_m: string, n: string, ein: string, mehr: string) => (Number(werte[n]) === 1 ? ein : mehr).replace(/#/g, String(werte[n] ?? "")));
  return text.replace(/\{(\w+)\}/g, (_m: string, n: string) => String(werte[n] ?? `{${n}}`));
}
