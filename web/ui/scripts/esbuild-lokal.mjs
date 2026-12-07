// Lokaler Bundle-Bau ohne Vite (Vite ist in dieser Umgebung nicht installiert; CI nutzt `npm run build`).
// Erzeugt ein Verzeichnis mit index.html + Bundle inkl. Galerie-Route: node scripts/esbuild-lokal.mjs <ausgabeordner>
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const hier = (p) => fileURLToPath(new URL(p, import.meta.url));
const req = createRequire(import.meta.url);
let esbuild;
try { esbuild = req("esbuild"); } catch { esbuild = createRequire("/opt/npm-tools/")("esbuild"); }

const aus = process.argv[2];
if (!aus) { console.error("Ausgabeordner fehlt"); process.exit(2); }
rmSync(aus, { recursive: true, force: true });
mkdirSync(aus, { recursive: true });

await esbuild.build({
  entryPoints: { app: hier("../src/main.ts") },
  bundle: true, format: "esm", target: "es2022", minify: true, outdir: aus,
  loader: { ".json": "json" },
  define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "true", "import.meta.env.VITE_GALERIE": '"1"' },
  logLevel: "warning",
});
await esbuild.build({ entryPoints: { app: hier("../src/styles/index.css") }, bundle: true, minify: true, outdir: aus, logLevel: "warning" });
const html = readFileSync(hier("../index.html"), "utf8")
  .replace('href="./src/styles/index.css"', 'href="./app.css"')
  .replace('src="./src/main.ts"', 'src="./app.js"');
writeFileSync(`${aus}/index.html`, html);
console.log("gebaut:", aus);
