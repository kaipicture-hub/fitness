// Gemeinsame Ladehilfe der Beschwerden-Tests (Node): Quellen aus data/ (= Inhalt des Pakets), Golden aus web/tests/golden.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ladeBeschwerdenDb } from "../src/beschwerden/index.ts";
import type { BeschwerdenQuelle, BewertungsUebung, SeitenmodellQuelle } from "../src/beschwerden/index.ts";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data");
const lies = <T>(n: string): T => JSON.parse(readFileSync(join(DATA, n), "utf-8")) as T;

export const quelle = lies<BeschwerdenQuelle & { conditions: { id: string; testfaelle?: unknown }[] }>("conditions.json");
export const seitenmodell = lies<SeitenmodellQuelle>("seitenmodell.json");
export const uebungen = lies<BewertungsUebung[]>("exercises.json");
export const db = ladeBeschwerdenDb(quelle as unknown as BeschwerdenQuelle, seitenmodell);
