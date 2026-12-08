// Gemeinsame Testdaten für suche*.test.ts: Inhaltsquellen aus data/ + Golden (nur Node).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ladeGolden } from "../../tests/golden-lader.ts";
import type { EquipmentEintrag, KatalogUebung, MuskelNamen, SuchDaten } from "../src/suche/index.ts";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data");
const lies = <T>(n: string): T => JSON.parse(readFileSync(join(DATA, n), "utf-8")) as T;

export const katalog: KatalogUebung[] = lies("exercises.json");
export const equipment: EquipmentEintrag[] = lies("equipment.json");
export const muskelNamen: MuskelNamen = lies("muscle_names.json");
const voka = lies<{ orte: string[]; stoppwoerter_suche: string[]; ortswoerter_suche: Record<string, string> }>("vokabular.json");
export const orteListe = voka.orte;
export const suchDaten: SuchDaten = {
  synonyme: lies("suchsynonyme.json"),
  stoppwoerter: voka.stoppwoerter_suche,
  ortswoerter: voka.ortswoerter_suche,
};
export { ladeGolden };
