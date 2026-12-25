// Dauerprüfung: jede Übung der Kategorie Dehnung/Mobilität – Muskelkarte und Figur zeigen Gedehntes (auch sekundär) schraffiert grün.
// Aufruf: node checks/dehnung_check.mjs <dist-ordner mit content/> <screens-ordner (ungenutzt)>
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
const req = createRequire(import.meta.url);
let pw; try { pw = req("playwright"); } catch { pw = createRequire("/opt/npm-tools/")("playwright"); }
const [dist] = process.argv.slice(2);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const server = createServer((rq, rs) => { let p = normalize(decodeURIComponent((rq.url ?? "/").split("?")[0])); if (p.endsWith("/")) p += "index.html"; const f = join(dist, p); if (!existsSync(f) || !statSync(f).isFile()) { rs.writeHead(404).end(); return; } rs.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f)); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const lies = (n) => JSON.parse(readFileSync(join(dist, "content", n), "utf8"));
const muskeln = lies("muskeln.json");
const faelle = lies("katalog.json").filter((x) => !x.entfernt && (x.category === "mobilitaet" || muskeln[x.id]?.art === "dehnung")).map((x) => x.id);
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 1700 } });
const konsole = [];
page.on("pageerror", (e) => konsole.push(String(e)));
const fehler = [];
let figuren = 0;
for (const id of faelle) {
  const m = muskeln[id], dehnung = m.art === "dehnung";
  await page.goto(`${BASE}#/dev/clip/${id}`);
  await page.reload();
  await page.waitForSelector("[data-bereit]", { timeout: 20000 });
  await page.waitForSelector(".muskelkarte svg [data-m]", { state: "attached" });
  const ist = await page.evaluate(() => ({
    karte: [...document.querySelectorAll(".muskelkarte svg [data-m]")].map((e) => [e.getAttribute("data-m"), e.getAttribute("fill")]),
    legende: [...document.querySelectorAll(".muskelkarte .muskel-eintrag")].map((e) => [e.dataset.muskel, !!e.querySelector(".muskel-punkt-schraffur")]),
    figur: [...document.querySelectorAll(".clip-dbl .ff-mp, .clip-dbl .ff-ms")].map((e) => [e.getAttribute("class"), e.getAttribute("fill")]),
  }));
  const gedehnt = new Set(dehnung ? [...m.primary, ...(m.gedehnt ?? [])] : []);
  for (const [mid, fill] of ist.karte) {
    const aktiv = m.primary.includes(mid) || m.secondary.includes(mid);
    if (gedehnt.has(mid) ? !fill?.startsWith("url(#ffDehnung") : fill?.startsWith("url(") || fill === "#43A047" || (aktiv && m.secondary.includes(mid) && fill !== "#1E88E5")) fehler.push(`${id}: Karte ${mid} = ${fill}`);
  }
  for (const mid of gedehnt) if (!ist.karte.some(([k]) => k === mid)) fehler.push(`${id}: ${mid} ohne Kartenfläche`);
  for (const [mid, schraffiert] of ist.legende) if (schraffiert !== gedehnt.has(mid)) fehler.push(`${id}: Legende ${mid} Schraffur=${schraffiert}`);
  if (ist.figur.length) figuren++;
  for (const [klasse, fill] of ist.figur) {
    if (dehnung && klasse === "ff-mp" && !fill.startsWith("url(#")) fehler.push(`${id}: Figur gedehnt ohne Muster (${fill})`);
    if (dehnung && klasse === "ff-ms" && (m.gedehnt ?? []).length === m.secondary.length) fehler.push(`${id}: Figur zeigt blaue Fläche, obwohl alles gedehnt`);
  }
}
const bad = fehler.length + konsole.length + (faelle.length >= 60 && figuren >= 1 ? 0 : 1);
console.log(`${bad ? "FEHL" : "OK  "} Dehnung/Mobilität: ${faelle.length} Übungen geprüft (${figuren} mit Figur), ${fehler.length} Abweichungen`);
[...new Set(fehler)].slice(0, 30).forEach((f) => console.log("  " + f));
konsole.slice(0, 5).forEach((f) => console.log("  Konsole: " + f));
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
