// Equipment-Logik: „ersetzt“-Abschluss, Verfügbarkeit (ODER-Gruppen), Orte-Ableitung, „Was ich habe“.
// Referenz: data/merge.py equipment_logik() / orte_fuer(). Golden: equipment.json.
import type { EquipmentEintrag, KatalogUebung } from "./typen.ts";

export type Verfuegbar = (x: Pick<KatalogUebung, "equipment">, have: ReadonlySet<string>) => boolean;

/** Abschluss über „ersetzt“ (transitiv). Unbekannte IDs bleiben erhalten. */
export function equipmentLogik(equipment: readonly EquipmentEintrag[]): { expand: (have: Iterable<string>) => Set<string>; available: Verfuegbar } {
  const eq = new Map(equipment.map((e) => [e.id, e]));
  const expand = (have: Iterable<string>): Set<string> => {
    const h = new Set(have);
    let changed = true;
    while (changed) {
      changed = false;
      for (const i of [...h]) {
        for (const r of eq.get(i)?.ersetzt ?? []) {
          if (!h.has(r)) { h.add(r); changed = true; }
        }
      }
    }
    return h;
  };
  // Jede Gruppe (ODER) muss mindestens ein vorhandenes Gerät enthalten (UND über Gruppen).
  const available: Verfuegbar = (x, have) => x.equipment.every((g) => g.some((q) => have.has(q)));
  return { expand, available };
}

/** Equipment je Ort (erweitert um „ersetzt“) aus den `ort`-Angaben der Equipment-Einträge. */
export function ortEquipment(equipment: readonly EquipmentEintrag[], orte: readonly string[]): Record<string, Set<string>> {
  const { expand } = equipmentLogik(equipment);
  const r: Record<string, Set<string>> = {};
  for (const o of orte) r[o] = expand(equipment.filter((e) => e.ort.includes(o)).map((e) => e.id));
  return r;
}

/** Orte, an denen die Übung machbar ist (Draußen-Übungen nie im Gym). */
export function orteFuer(x: KatalogUebung, ortEq: Record<string, ReadonlySet<string>>, orte: readonly string[], available: Verfuegbar): string[] {
  return orte.filter((o) => available(x, ortEq[o] ?? new Set()) && !(o === "gym" && x.umgebung.draussen));
}

/** Leitet `orte` für den ganzen Katalog ab (id → Orte in der Reihenfolge von `orte`). */
export function leiteOrteAb(katalog: readonly KatalogUebung[], equipment: readonly EquipmentEintrag[], orte: readonly string[]): Map<string, string[]> {
  const { available } = equipmentLogik(equipment);
  const ortEq = ortEquipment(equipment, orte);
  return new Map(katalog.filter((x) => !x.entfernt).map((x) => [x.id, orteFuer(x, ortEq, orte, available)]));
}

/** Haushalts-Standardgeräte (standard_vorhanden). */
export const standardVorhanden = (equipment: readonly EquipmentEintrag[]): string[] => equipment.filter((e) => e.standard_vorhanden).map((e) => e.id);

/** „Was ich habe“ eines Orts: Standardgeräte (außer abgewählten, einzeln) + gewählte Geräte, noch nicht erweitert. */
export function habeVonOrt(equipment: readonly EquipmentEintrag[], ort: { equipment: readonly string[]; standard_abgewaehlt?: readonly string[] }): Set<string> {
  const ab = new Set(ort.standard_abgewaehlt ?? []);
  return new Set([...standardVorhanden(equipment).filter((i) => !ab.has(i)), ...ort.equipment]);
}

/** Hotelmodus (SPEC „Orte und Umgebung“): unterwegs machbar ∧ platz = klein ∧ leise ∧ nicht draußen.
 *  `moebel_last` filtert nicht, sondern ist nur ein Hinweistext. Referenz: tools/ersatz_referenz.py hotel_tauglich(). */
export function hotelTauglich(x: Pick<KatalogUebung, "orte" | "umgebung">): boolean {
  return x.orte.includes("unterwegs") && x.umgebung.platz === "klein" && x.umgebung.leise === true && !x.umgebung.draussen;
}

/** Übungen, die mit dem Equipment machbar sind (Katalogreihenfolge). `have` ist unerweitert; optional Ort- und Hotelfilter. */
export function uebungenMitEquipment(katalog: readonly KatalogUebung[], equipment: readonly EquipmentEintrag[], have: Iterable<string>, ort?: string, hotel = false): KatalogUebung[] {
  const { expand, available } = equipmentLogik(equipment);
  const h = expand(have);
  return katalog.filter((x) => !x.entfernt && available(x, h) && (ort === undefined || x.orte.includes(ort)) && (!hotel || hotelTauglich(x)));
}

/** Zähler „N von M Übungen möglich“. */
export function zaehleMoeglich(katalog: readonly KatalogUebung[], equipment: readonly EquipmentEintrag[], have: Iterable<string>): { moeglich: number; gesamt: number } {
  return { moeglich: uebungenMitEquipment(katalog, equipment, have).length, gesamt: katalog.filter((x) => !x.entfernt).length };
}
