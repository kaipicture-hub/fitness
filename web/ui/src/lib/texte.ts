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
  if (!werte) return wert;
  return wert.replace(/\{(\w+)\}/g, (_, n: string) => String(werte[n] ?? `{${n}}`));
}
