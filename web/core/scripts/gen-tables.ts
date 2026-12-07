/**
 * Erzeugt `schema/tables.json` (Repo-Wurzel) aus den TS-Definitionen.
 *   node --experimental-strip-types web/core/scripts/gen-tables.ts           # schreiben
 *   node --experimental-strip-types web/core/scripts/gen-tables.ts --check   # Drift prüfen (CI), Exit 1 bei Abweichung
 * Ausgabe deterministisch (stabile Schlüsselreihenfolge, 2 Leerzeichen, abschließender Zeilenumbruch).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { erzeugeTabellenJson } from "../src/schema-export.ts";

const hier = dirname(fileURLToPath(import.meta.url));
const ziel = resolve(hier, "../../../schema/tables.json");
const inhalt = JSON.stringify(erzeugeTabellenJson(), null, 2) + "\n";
const pruefen = process.argv.includes("--check");

if (pruefen) {
  let alt = "";
  try {
    alt = readFileSync(ziel, "utf8");
  } catch {
    // fehlt → Drift
  }
  if (alt !== inhalt) {
    console.error("schema/tables.json ist veraltet. Neu erzeugen: node --experimental-strip-types web/core/scripts/gen-tables.ts");
    process.exit(1);
  }
  console.log("schema/tables.json ok");
} else {
  mkdirSync(dirname(ziel), { recursive: true });
  writeFileSync(ziel, inhalt);
  console.log(`geschrieben: ${ziel}`);
}
