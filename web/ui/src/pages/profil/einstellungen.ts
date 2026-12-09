// Einrichtung (F1): Ziele, Level, Orte mit „Was ich habe“. Liest/schreibt nur über den Store (Tabellen `settings` und `orte`).
import { SETTINGS } from "@fitness/core";
import { appStore, orte, type OrtArt } from "../../lib/app.ts";
import type { Inhalt } from "../../lib/inhalt.ts";

export type Ziel = "kraft" | "muskel" | "fitness" | "beweglichkeit" | "reha-nah";
export type Level = "anfaenger" | "fortgeschritten" | "profi";
export const ZIELE: Ziel[] = ["kraft", "muskel", "fitness", "beweglichkeit", "reha-nah"];
export const LEVEL: Level[] = ["anfaenger", "fortgeschritten", "profi"];
export const ORT_ARTEN: OrtArt[] = ["zuhause", "gym"];

export function einstellung<T>(schluessel: string): T {
  const z = appStore().hole("settings", schluessel) as { wert?: unknown } | undefined;
  return (z && z.wert !== undefined && z.wert !== null ? z.wert : SETTINGS[schluessel]?.standard) as T;
}
export function setzeEinstellung(schluessel: string, wert: unknown): void {
  appStore().setze("settings", schluessel, { wert: wert as never });
}
export const einrichtungFertig = (): boolean => einstellung<boolean>("onboarding_fertig") === true;

/** Orte der Einrichtung (Zuhause/Gym) – andere Arten (Unterwegs/Hotel) bleiben unberührt. */
export const einrichtungsOrte = (): ReturnType<typeof orte> => orte().filter((o) => o.art === "zuhause" || o.art === "gym");
export const ortDerArt = (art: OrtArt): ReturnType<typeof orte>[number] | undefined => orte().find((o) => o.art === art);

const NAME: Record<string, string> = { zuhause: "Zuhause", gym: "Gym" };

/** Ort der Art anlegen (falls nötig) und „Was ich habe“ setzen: `haben` = alle vorhandenen Geräte; Haushaltsstandards, die fehlen, werden abgewählt. */
export function speichereOrt(inh: Inhalt, art: OrtArt, haben: ReadonlySet<string>, standard: boolean): string {
  const s = appStore();
  const eq: string[] = [];
  const ab: string[] = [];
  for (const e of inh.equipment) {
    if (e.standard_vorhanden) {
      if (!haben.has(e.id)) ab.push(e.id);
    } else if (haben.has(e.id)) eq.push(e.id);
  }
  const vorhanden = ortDerArt(art);
  if (vorhanden) {
    s.aendere("orte", vorhanden.id, { equipment: eq, standard_abgewaehlt: ab, ...(standard ? { ist_standard: true } : {}) });
    return vorhanden.id;
  }
  return s.einfuegen("orte", { name: NAME[art] ?? art, art, equipment: eq, standard_abgewaehlt: ab, ist_standard: standard });
}

/** Wählt `standardArt` als Standardort (genau einer). */
export function setzeStandardort(art: OrtArt): void {
  const s = appStore();
  for (const o of orte()) if (o.id && (o.ist_standard ?? false) !== (o.art === art)) s.aendere("orte", o.id, { ist_standard: o.art === art });
}
export function entferneOrt(art: OrtArt): void {
  const o = ortDerArt(art);
  if (o) appStore().loesche("orte", o.id);
}

// ------------------------------------------------------------------ Voreinstellungen für „Was ich habe“
export type Vorlage = "koerper" | "homegym" | "studio";
/** Kleines Homegym: Matte, Kurzhanteln, Flachbank, Bänder, Klimmzugstange (nur, was der Katalog kennt). */
const HOMEGYM = ["matte", "kurzhanteln", "hantelbank", "band-loop", "band-tube", "miniband", "klimmzugstange"];

export function vorlage(inh: Inhalt, v: Vorlage, art: OrtArt): Set<string> {
  const basis = new Set(inh.equipment.filter((e) => e.standard_vorhanden).map((e) => e.id));
  if (v === "koerper") return basis;
  if (v === "homegym") {
    for (const id of HOMEGYM) if (inh.eqById.has(id)) basis.add(id);
    return basis;
  }
  const ort = art === "gym" ? "gym" : "zuhause";
  for (const e of inh.equipment) if (e.ort.includes(ort)) basis.add(e.id);
  return basis;
}
