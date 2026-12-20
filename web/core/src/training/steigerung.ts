/**
 * L1 (Opus-Auflage Long Covid): Automatische Steigerungsvorschläge (schwerere Varianten, Progression) sind abgeschaltet, solange
 * eine aktive Beschwerde „Long Covid / ME/CFS“ mit Belastungsintoleranz (PEM) ≠ „nein“ vorliegt – auch bei „weiß ich nicht“
 * (fehlende oder unklare Antwort zählt streng wie „manchmal“/„oft“).
 */
export interface BeschwerdeZeileEin {
  condition_id: string;
  aktiv?: boolean;
  antworten?: Readonly<Record<string, string>>;
}

export function steigerungErlaubt(zeilen: readonly BeschwerdeZeileEin[]): boolean {
  for (const z of zeilen) {
    if (z.aktiv === false || z.condition_id !== "long-covid") continue;
    if (z.antworten?.["pem"] !== "nein") return false;
  }
  return true;
}
