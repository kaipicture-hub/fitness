// Lädt die Golden-Dateien (erzeugt von tools/golden_export.py). Nur für Tests (Node).
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

export const GOLDEN_DIR = join(dirname(fileURLToPath(import.meta.url)), "golden");

/** Liest `golden/<rel>`; `.gz` wird entpackt. */
export function ladeGolden<T = unknown>(rel: string): T {
  const roh = readFileSync(join(GOLDEN_DIR, rel));
  const text = (rel.endsWith(".gz") ? gunzipSync(roh) : roh).toString("utf-8");
  return JSON.parse(text) as T;
}

/** Alle Bewertungsdateien (`bewertung/*.json.gz`), sortiert. */
export function listeBewertungen(): string[] {
  return readdirSync(join(GOLDEN_DIR, "bewertung"))
    .filter((f) => f.endsWith(".json.gz"))
    .sort()
    .map((f) => `bewertung/${f}`);
}
