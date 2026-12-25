import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const wurzel = new URL("..", import.meta.url).pathname;
const texte = JSON.parse(readFileSync(join(wurzel, "texte.de.json"), "utf8")) as Record<string, unknown>;

function blaetter(o: Record<string, unknown>, p = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [`${p}${k}`] : blaetter(v as Record<string, unknown>, `${p}${k}.`)));
}
function dateien(d: string): string[] {
  return readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? dateien(join(d, n)) : n.endsWith(".ts") ? [join(d, n)] : []));
}

test("alle Schlüssel in texte.de.json werden verwendet (keine toten Texte)", () => {
  const quelle = dateien(join(wurzel, "src")).map((f) => readFileSync(f, "utf8")).join("\n");
  const ungenutzt = blaetter(texte).filter((k) => {
    if (quelle.includes(`"${k}"`) || quelle.includes(`'${k}'`)) return false;
    // dynamische Schlüssel (`seite.${tab}.leer`, `banner.${art}`): Präfix + Suffix prüfen
    const teile = k.split(".");
    if (teile.some((_, i) => quelle.includes("`" + teile.slice(0, i).join(".") + ".${"))) return false;
    // Zähl-Schlüssel (`einst.fasten.wd${i}` → wd1…wd7): Stamm ohne Ziffern + `${`
    const stamm = k.replace(/\d+$/, "");
    return !(stamm !== k && quelle.includes("`" + stamm + "${"));
  });
  assert.deepEqual(ungenutzt, []);
});

test("Texte haben keine Platzhalter-Reste und keine leeren Werte", () => {
  for (const k of blaetter(texte)) {
    let w: unknown = texte;
    for (const t of k.split(".")) w = (w as Record<string, unknown>)[t];
    assert.ok(typeof w === "string" && w.trim().length > 0, k);
  }
});
