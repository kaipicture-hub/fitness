// Tokens → CSS-Variablen. Quelle: ../tokens/design_tokens.json (Kopie von out/design/design_tokens.json, Design-System „Fit“ v1).
// Aufruf: node scripts/tokens-build.mjs [--check]   (--check: Fehler, wenn src/styles/tokens.css veraltet ist)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const hier = (p) => fileURLToPath(new URL(p, import.meta.url));
const tok = JSON.parse(readFileSync(hier("../tokens/design_tokens.json"), "utf8"));
const ZIEL = hier("../src/styles/tokens.css");

const rem = (px) => `${+(px / 16).toFixed(4)}rem`;
const farben = (satz) => Object.entries(satz).map(([k, v]) => `  --color-${k}: ${v};`);

const gemeinsam = [];
gemeinsam.push(`  --font-sans: ${tok.typography.family.sans};`);
for (const [name, s] of Object.entries(tok.typography.scale)) {
  gemeinsam.push(`  --font-${name}-size: ${rem(s.size)};`);
  gemeinsam.push(`  --font-${name}-line: ${rem(s.line)};`);
  gemeinsam.push(`  --font-${name}-weight: ${s.weight};`);
  if (s.tracking !== undefined) gemeinsam.push(`  --font-${name}-tracking: ${s.tracking}px;`);
}
for (const n of tok.space.scale) gemeinsam.push(`  --space-${n}: ${n}px;`);
gemeinsam.push(`  --screen-margin: ${tok.space["screen-margin"]}px;`);
gemeinsam.push(`  --card-padding: ${tok.space["card-padding"]}px;`);
gemeinsam.push(`  --gap-list: ${tok.space["gap-list"]}px;`);
gemeinsam.push(`  --gap-section: ${tok.space["gap-section"]}px;`);
for (const [k, v] of Object.entries(tok.radius)) gemeinsam.push(`  --radius-${k}: ${v}px;`);
for (const [k, v] of Object.entries(tok.size)) {
  if (typeof v === "number") gemeinsam.push(`  --size-${k}: ${v}px;`);
}
gemeinsam.push(`  --elev-card: ${tok.elevation.card};`);
gemeinsam.push(`  --elev-sheet: ${tok.elevation.sheet};`);
gemeinsam.push(`  --elev-none: none;`);
for (const [k, v] of Object.entries(tok.motion.duration)) {
  if (k !== "clip-cycle-min") gemeinsam.push(`  --dur-${k}: ${v}ms;`);
}
gemeinsam.push(`  --dur-clip-cycle-min: ${tok.motion.duration["clip-cycle-min"]}ms;`);
for (const k of ["standard", "enter", "exit"]) gemeinsam.push(`  --ease-${k}: ${tok.motion.easing[k]};`);

const block = (sel, zeilen, einzug = "") =>
  `${einzug}${sel} {\n${zeilen.map((z) => einzug + z).join("\n")}\n${einzug}}`;

const hell = farben(tok.color.light);
const dunkel = farben(tok.color.dark);
const reduziert = ["instant", "fast", "base", "slow"].map((k) => `  --dur-${k}: 0.01ms;`);
reduziert.push("  --dur-fade: 80ms;");

const css = [
  "/* ERZEUGT durch scripts/tokens-build.mjs aus tokens/design_tokens.json – nicht von Hand ändern. */",
  block(":root", [...gemeinsam, "  --dur-fade: 80ms;", ...hell, "  color-scheme: light;"]),
  "/* Dunkel: System (sofern nicht „hell“ gewählt) … */",
  `@media (prefers-color-scheme: dark) {\n${block(':root:not([data-theme="hell"])', [...dunkel, "  color-scheme: dark;"], "  ")}\n}`,
  "/* … oder App-Schalter „dunkel“ */",
  block(':root[data-theme="dunkel"]', [...dunkel, "  color-scheme: dark;"]),
  "/* Bewegung reduzieren: System oder App-Schalter (kein Loop, Fade ≤ 80 ms) */",
  `@media (prefers-reduced-motion: reduce) {\n${block(":root", reduziert, "  ")}\n}`,
  block(':root[data-bewegung="reduziert"]', reduziert),
  "",
].join("\n");

if (process.argv.includes("--check")) {
  const alt = existsSync(ZIEL) ? readFileSync(ZIEL, "utf8") : "";
  if (alt !== css) {
    console.error("tokens.css ist veraltet: npm run tokens -w ui");
    process.exit(1);
  }
  console.log("tokens.css aktuell");
} else {
  writeFileSync(ZIEL, css);
  console.log(`geschrieben: ${ZIEL}`);
}
