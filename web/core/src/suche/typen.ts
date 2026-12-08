// Minimale Sichten auf die Inhaltsdaten (katalog.json, equipment.json, suche.json, muskelnamen.json).

export type OrtName = "zuhause" | "gym" | "unterwegs";

export interface KatalogUebung {
  id: string;
  name: string;
  kurzname: string;
  name_en: string;
  aliases: string[];
  category: string;
  typ: string;
  prioritaet: number;
  familie: string;
  schwierigkeit: number;
  equipment: string[][]; // UND über Gruppen, ODER innerhalb einer Gruppe
  umgebung: { draussen: boolean; platz?: "klein" | "mittel" | "gross"; leise?: boolean };
  muster: string;
  bewegung: string[];
  muscles_hint: { primary: string[] };
  muskel_rolle: string;
  orte: string[];
  /** Stub gelöschter Übungen (id_register): wird übersprungen. */
  entfernt?: boolean;
}

export interface EquipmentEintrag {
  id: string;
  ort: string[];
  standard_vorhanden: boolean;
  ersetzt: string[];
}

export interface SuchDaten {
  synonyme: Record<string, string[]>;
  stoppwoerter: string[];
  ortswoerter: Record<string, string>;
}

export type MuskelNamen = Record<string, { name?: string; kurz?: string }>;
