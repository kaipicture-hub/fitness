// WP10e-Prüfung: Tab „Fortschritt“ + Körper (Playwright, 390 px). Aufruf:
//   node checks/fortschritt_check.mjs <dist mit content/> <screens> [ergebnis.txt]
// Beispieldaten entstehen über window.__fit.store (Galerie-Build); Leistungstest mit 10-Jahres-Datensatz am Ende.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { deflateSync } from "node:zlib";
import { grenze } from "./zeit.mjs";
const req = createRequire(import.meta.url);
let pw; try { pw = req("playwright"); } catch { pw = createRequire("/opt/npm-tools/")("playwright"); }
const [dist, shots, ausgabe] = process.argv.slice(2);
mkdirSync(shots, { recursive: true });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const fremd = [];
const server = createServer((rq, rs) => { let p = normalize(decodeURIComponent((rq.url ?? "/").split("?")[0])); if (p.endsWith("/")) p += "index.html"; const f = join(dist, p); if (!existsSync(f) || !statSync(f).isFile()) { rs.writeHead(404).end(); return; } rs.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f)); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const log = []; let bad = 0;
const ok = (name, c, d = "") => { if (!c) bad++; const z = `${c ? "OK  " : "FEHL"} ${name}${!c && d ? " – " + d : ""}`; log.push(z); console.log(z); };
const info = (z) => { log.push(`INFO ${z}`); console.log(`INFO ${z}`); };
const browser = await pw.chromium.launch();

async function seite(o = {}) {
  const { dunkel = false, zoom = false, reduziert = false, ohneSpeicher = false } = o;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", timezoneId: "Europe/Berlin", colorScheme: dunkel ? "dark" : "light", reducedMotion: reduziert ? "reduce" : "no-preference" });
  const page = await ctx.newPage(); page.fehler = [];
  await page.addInitScript(([d, z, os]) => {
    if (!sessionStorage.getItem("init")) { sessionStorage.setItem("init", "1"); localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); }
    if (z) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; });
    // Leistungstest: der 10-Jahres-Datensatz passt nicht in localStorage und soll das Messen nicht bremsen
    if (os) { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "fit.store.v1") return; return set.call(this, k, v); }; }
  }, [dunkel, zoom, ohneSpeicher]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith("blob:") && !r.url().startsWith("data:")) fremd.push(r.url()); else if (r.method() !== "GET") fremd.push(`${r.method()} ${r.url()}`); });
  page.ctx = ctx; return page;
}
const warte = async (p) => { await p.waitForSelector(".seite-fortschritt[data-bereit]", { timeout: 30000 }); await p.waitForTimeout(250); };
const gehe = async (p, hash = "#/fortschritt") => { await p.goto(`${BASE}${hash}`); await warte(p); };
const start = async (p) => { await p.goto(`${BASE}#/uebungen`); await p.waitForFunction(() => window.__fit); };
const bereich = async (p, name) => { await p.click(`.fp-segment [role=radio]:has-text("${name}")`); await p.waitForTimeout(200); };
const ueberlauf = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1; });
const breiter = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); const w = m.getBoundingClientRect().right + 1; return [...m.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > w && e.getBoundingClientRect().width > 0).slice(0, 4).map((e) => `${e.tagName}.${(e.getAttribute("class") ?? "").toString().slice(0, 30)} r=${Math.round(e.getBoundingClientRect().right)} w=${Math.round(e.getBoundingClientRect().width)}`); });
const shot = async (p, n) => { await p.waitForFunction(() => document.querySelectorAll(".toast").length === 0, null, { timeout: 8000 }).catch(() => {}); return p.screenshot({ path: join(shots, `${n}.png`) }); };
const T = (p) => p.evaluate(() => document.querySelector("main.inhalt").innerText);
const kleineZiele = (p) => p.evaluate(() => [...document.querySelectorAll("main.inhalt button, main.inhalt a, main.inhalt select, main.inhalt input, main.inhalt summary")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44) && getComputedStyle(e).display !== "inline"; }).map((e) => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
const svgKontrast = (p) => p.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgVon = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a === 1) return c; } return { r: 255, g: 255, b: 255 }; };
  const rat = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const probleme = []; let n = 0;
  for (const el of document.querySelectorAll("main.inhalt svg text")) { n++; const bg = bgVon(el); const r = rat(parse(getComputedStyle(el).fill), bg); if (r < 4.5) probleme.push(`Text ${r.toFixed(2)} "${el.textContent}"`); }
  for (const el of document.querySelectorAll("main.inhalt svg .dg-linie, main.inhalt svg .dg-marke, main.inhalt svg .dg-marke-ring, main.inhalt svg .dg-balken, main.inhalt svg .dg-punkt")) { n++; const cs = getComputedStyle(el); const farbe = parse(cs.fill) && parse(cs.fill).a > 0 && !el.classList.contains("dg-marke-ring") && !el.classList.contains("dg-punkt") ? cs.fill : cs.stroke; const r = rat(parse(farbe), bgVon(el)); if (r < 3) probleme.push(`Grafik ${r.toFixed(2)} ${el.getAttribute("class")}`); }
  return { n, probleme };
});

// ---------- Beispieldaten ----------
const SEED = (opt) => {
  const s = window.__fit.store;
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const heute = new Date(); heute.setHours(12, 0, 0, 0);
  const montag = new Date(heute); montag.setDate(montag.getDate() - ((montag.getDay() + 6) % 7));
  const UE = [["lh-bankdruecken", 60, 2.5], ["lh-kniebeuge", 80, 2.5], ["lh-rudern", 50, 2], ["kh-schulterdruecken", 14, 0.5], ["klimmzug", 0, 0]];
  const wochenAnzahl = opt.wochen, proWoche = opt.proWoche ?? [0, 2, 4];
  const sammle = { workouts: [], tage: [] };
  s.transaktion((tx) => {
    for (let w = wochenAnzahl - 1; w >= 0; w--) {
      for (const tag of proWoche) {
        const d = new Date(montag); d.setDate(d.getDate() - 7 * w + tag);
        if (d > heute) continue;
        const wid = tx.einfuegen("workouts", { gestartet_am: d.getTime() - 3600000, datum: fmt(d), zeitzone: "Europe/Berlin", status: "beendet", beendet_am: d.getTime(), name: tag === 0 ? "Oberkörper A" : tag === 2 ? "Beine" : "Oberkörper B", koerpergewicht_kg: 82 });
        sammle.tage.push(fmt(d));
        UE.forEach(([uid, basis, plus], i) => {
          const wu = tx.einfuegen("workout_uebungen", { workout_id: wid, uebung_id: uid, position: `a${i}` });
          const n = wochenAnzahl - 1 - w;
          const kapp = basis + plus * (opt.lang ? n % 40 : n); // 10 Jahre: Sägezahn über 40 Wochen, damit die Werte plausibel bleiben
          const arten = ["aufwaerm", "arbeit", "arbeit", "arbeit"];
          arten.forEach((typ, j) => {
            const z = uid === "klimmzug" ? { zusatz_kg: typ === "aufwaerm" ? 0 : (wochenAnzahl - 1 - w) % 6 * 2.5, wdh: 6 + (j % 2) } : { gewicht_kg: typ === "aufwaerm" ? Math.round(kapp * 0.5 / 2.5) * 2.5 : kapp, wdh: 8 };
            tx.einfuegen("saetze", { workout_uebung_id: wu, workout_id: wid, position: `a${j}`, satz_typ: typ, tracking: uid === "klimmzug" ? "koerpergewicht_plus" : "gewicht_wdh", ...(uid === "lh-bankdruecken" || uid === "lh-kniebeuge" || uid === "lh-rudern" ? { gewicht_modus: "stange+scheiben" } : uid === "kh-schulterdruecken" ? { gewicht_modus: "pro-hand" } : {}), ...z, erledigt: true, erledigt_am: d.getTime() - 3000000 + j * 60000 });
          });
        });
      }
    }
    // Gewicht: alle 3 Tage, leicht fallend mit Streuung
    const tage = opt.wochen * 7;
    for (let i = tage; i >= 0; i -= (opt.gewichtAlle ?? 3)) {
      const d = new Date(heute); d.setDate(d.getDate() - i);
      const kg = Math.round((84 - (tage - i) * (opt.lang ? 0.0015 : 0.045) + Math.sin(i / 2) * 0.4) * 10) / 10;
      tx.einfuegen("koerperwerte", { datum: fmt(d), gewicht_kg: kg, quelle: "manuell" });
    }
    // Maße alle 4 Wochen
    for (let m = Math.floor(opt.wochen / 4); m >= 0; m--) {
      const d = new Date(heute); d.setDate(d.getDate() - 28 * m - 1);
      const k = Math.floor(opt.wochen / 4) - m;
      tx.einfuegen("koerperwerte", { datum: fmt(d), quelle: "manuell", masse_cm: { taille: Math.round((92 - (k % 20) * 0.8) * 10) / 10, brust: 101 + (k % 20) * 0.5, oberarm_l: 34.5 + (k % 20) * 0.3, oberarm_r: 35 + (k % 20) * 0.3, oberschenkel_l: 58 + (k % 20) * 0.4, huefte: 99 } });
    }
  });
  return sammle;
};

function pngErzeugen(b, hh) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (typ, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(typ), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(b, 0); ihdr.writeUInt32BE(hh, 4); ihdr[8] = 8; ihdr[9] = 2;
  const roh = Buffer.alloc((b * 3 + 1) * hh); for (let y = 0; y < hh; y++) for (let x = 0; x < b; x++) { const o = y * (b * 3 + 1) + 1 + x * 3; roh[o] = 40 + x % 200; roh[o + 1] = 120; roh[o + 2] = 200 - y % 150; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(roh)), chunk("IEND", Buffer.alloc(0))]);
}
const PNG = pngErzeugen(240, 320);

async function main() {
  // ================================================ A. Leerzustände
  let p = await seite();
  await gehe(p);
  ok("Leer · Übersicht: Leerzustand mit Aktion „Training starten“", (await p.locator(".fp-inhalt .leer").count()) === 1 && /Training starten/.test(await T(p)));
  ok("Leer · Segment mit 4 Bereichen", (await p.locator(".fp-segment [role=radio]").count()) === 4);
  await shot(p, "01_leer_uebersicht_hell");
  await bereich(p, "Kraft");
  ok("Leer · Kraft: Leerzustand", (await p.locator('[data-bereich="kraft"] .leer').count()) === 1);
  await bereich(p, "Körper");
  ok("Leer · Körper: Gewicht, Maße, Fotos mit eigenem Leertext und Aktion", (await p.locator('[data-karte="gewicht"] [data-leer]').count()) === 1 && (await p.locator('[data-karte="masse"] [data-leer]').count()) === 1 && (await p.locator('[data-karte="fotos"] [data-leer]').count()) === 1 && (await p.locator('[data-aktion="messung"]').count()) === 1);
  await shot(p, "02_leer_koerper_hell");
  await bereich(p, "Kalender");
  ok("Leer · Kalender: Monatsraster ohne Trainingstage, Hinweis", (await p.locator(".fp-tag").count()) >= 28 && (await p.locator(".fp-tag-training").count()) === 0 && /kein Training/.test(await T(p)));
  await shot(p, "03_leer_kalender_hell");
  ok("Leer: kein Überlauf, keine Konsolenfehler", !(await ueberlauf(p)) && p.fehler.length === 0, p.fehler.join("|"));

  // Körper ohne Trainings: erste Messung eintragen (Sheet, Validierung, Speichern)
  await bereich(p, "Körper");
  await p.click('[data-aktion="messung"]');
  await p.waitForSelector("dialog.sheet[open]");
  await p.click('[data-aktion="speichern"]');
  ok("Eingabe leer: Fehlermeldung (role=alert)", /mindestens ein Gewicht/.test(await p.locator(".fp-fehler:not([hidden])").innerText()));
  await p.fill('input[name="gewicht"]', "5"); await p.click('[data-aktion="speichern"]');
  ok("Eingabe Gewicht 5 kg: Fehlermeldung Bereich", /zwischen 20 und 400/.test(await p.locator(".fp-fehler:not([hidden])").innerText()));
  await p.fill('input[name="gewicht"]', "81,4"); await p.fill('input[name="taille"]', "300"); await p.click('[data-aktion="speichern"]');
  ok("Eingabe Taille 300 cm: Fehlermeldung nennt das Maß", /Taille/.test(await p.locator(".fp-fehler:not([hidden])").innerText()));
  await shot(p, "04_messung_sheet_hell");
  await p.fill('input[name="taille"]', "88,5"); await p.fill('input[name="brust"]', "101"); await p.click('[data-aktion="speichern"]');
  await p.waitForTimeout(300);
  ok("Eingabe: gespeichert, Sheet zu, Gewicht + Maße erscheinen", (await p.locator("dialog.sheet[open]").count()) === 0 && /81,4 kg/.test(await p.locator('[data-wert="gewicht"]').innerText()) && /88,5 cm/.test(await p.locator('[data-karte="masse"]').innerText()), await p.locator('[data-karte="masse"]').innerText());
  ok("Eingabe: Ein Punkt → Diagramm ohne Absturz, Tabelle vorhanden", (await p.locator('[data-karte="gewicht"] svg.dg-svg').count()) === 1);
  // gleiches Datum überschreibt, ergänzt Maße
  await p.click('[data-aktion="messung"]'); await p.waitForSelector("dialog.sheet[open]");
  await p.fill('input[name="oberarm_l"]', "34,5"); await p.click('[data-aktion="speichern"]'); await p.waitForTimeout(300);
  ok("Gleiches Datum: ein Eintrag, Maße ergänzt", (await p.locator('[data-liste="koerper-eintraege"] li').count()) === 1 && /34,5 cm/.test(await p.locator('[data-karte="masse"]').innerText()));
  await p.click('[data-aktion="eintrag-loeschen"]'); await p.waitForTimeout(300);
  ok("Eintrag löschen: wieder Leerzustand", (await p.locator('[data-karte="gewicht"] [data-leer]').count()) === 1);
  await p.ctx.close();

  // ================================================ B. 12 Wochen Beispieldaten (hell)
  p = await seite();
  await start(p);
  await p.waitForFunction(() => window.__fit);
  const sammle = await p.evaluate(SEED, { wochen: 12 });
  await p.evaluate(() => { location.hash = "#/fortschritt"; });
  await warte(p);
  ok("Übersicht: 3 Kennzahlen-Kacheln", (await p.locator(".fp-kachel").count()) === 3, (await p.locator(".fp-kacheln").innerText()).replace(/\n/g, " | "));
  const kz = await p.locator(".fp-kacheln").innerText();
  ok("Übersicht: Serie ≥ 11 Wochen (Ziel 3/Woche erreicht)", /1[12] Wochen/.test(kz), kz.replace(/\n/g, " "));
  ok("Übersicht: Wochenvolumen in Sätzen und kg", /\d+ Sätze/.test(kz) && /kg bewegt/.test(kz));
  ok("Übersicht: Wochen-Diagramm = 12 Säulen, role=img mit Titel", (await p.locator('[data-karte="wochen"] svg rect.dg-balken').count()) === 12 && (await p.locator('[data-karte="wochen"] svg[role=img] title').count()) === 1);
  await p.click('[data-karte="wochen"] details summary'); await p.waitForTimeout(150);
  ok("Übersicht: Tabellenalternative (12 Zeilen, Spaltenköpfe)", (await p.locator('[data-karte="wochen"] table tbody tr').count()) === 12 && (await p.locator('[data-karte="wochen"] table th[scope=col]').count()) === 4);
  ok("Übersicht: letzte Rekorde (PR) gelistet", (await p.locator('[data-liste="prs"] li').count()) >= 1 && /PR/.test(await p.locator('[data-liste="prs"]').innerText()), (await p.locator('[data-liste="prs"]').innerText()).replace(/\n/g, " | "));
  await shot(p, "05_uebersicht_hell");
  await p.evaluate(() => document.querySelector('[data-karte="muskel"]').scrollIntoView());
  await p.waitForTimeout(200);
  await shot(p, "06_uebersicht_muskel_hell");
  // Vorherige volle Woche: bekannte Satzzahlen (3 Trainings × 3 Arbeitssätze je Übung)
  await p.click('[data-aktion="woche-zurueck"]'); await p.waitForTimeout(200);
  const muskelText = await p.locator('[data-liste="muskeln"]').innerText();
  const zeile = (id) => p.locator(`[data-liste="muskeln"] [data-muskel="${id}"]`).innerText();
  const brust = await zeile("brust");
  ok("Muskelvolumen Vorwoche: Brust 9 Sätze (3 × 3 Bankdrücken, Haupt)", /\b9 Sätze/.test(brust) && /Haupt/.test(brust), brust.replace(/\n/g, " "));
  const trizeps = await zeile("trizeps");
  ok("Muskelvolumen: Trizeps 9 Sätze … Nebenmuskel zählt 0,5 (Bank 4,5 + Schulterdrücken 4,5)", /\b9 Sätze/.test(trizeps) && /Neben/.test(trizeps), trizeps.replace(/\n/g, " "));
  const quad = await zeile("quadrizeps");
  ok("Muskelvolumen: Quadrizeps 9 Sätze, Wort „unter dem Zielband“", /9 Sätze/.test(quad) && /unter dem Zielband/.test(quad), quad.replace(/\n/g, " "));
  const farben = await p.evaluate(() => {
    const f = (id) => { const e = document.querySelector(`.fp-karte-bild [data-m="${id}"]`); if (!e) return null; const cs = getComputedStyle(e); return { fill: cs.fill, opacity: +cs.opacity }; };
    return { brust: f("brust"), trizeps: f("trizeps"), rueck: f("oberer-ruecken"), quad: f("quadrizeps"), gesaess: f("gesaess"), bizeps: f("bizeps") };
  });
  ok("Muskelkarte: Haupt rot #E53935 (Brust)", farben.brust?.fill === "rgb(229, 57, 53)", JSON.stringify(farben.brust));
  ok("Muskelkarte: Neben blau #1E88E5 (Trizeps nur als Nebenmuskel)", farben.trizeps?.fill === "rgb(30, 136, 229)", JSON.stringify(farben.trizeps));
  ok("Muskelkarte: Intensität über Deckkraft (Brust 9 Sätze < oberer Rücken 13,5 Sätze, Werte 0,3–1)", farben.brust && farben.brust.opacity >= 0.3 && farben.brust.opacity <= 1 && farben.rueck && farben.rueck.opacity > farben.brust.opacity, `brust ${farben.brust?.opacity} oberer Rücken ${farben.rueck?.opacity}`);
  ok("Muskelkarte: Muskel ohne Training nicht eingefärbt (Bizeps liegt bei Klimmzug als Neben → eingefärbt; Beinbeuger nicht)", await p.evaluate(() => { const e = document.querySelector('.fp-karte-bild [data-m="beinbeuger"]'); return !e || +getComputedStyle(e).opacity === 1 && getComputedStyle(e).fill !== "rgb(229, 57, 53)"; }));
  ok("Muskelkarte: Alternativtext (role=img + aria-label) und Liste mit Wörtern", /Muskelkarte der Woche/.test(await p.locator(".fp-karte-bild").getAttribute("aria-label")) && muskelText.length > 40);
  await p.evaluate(() => document.querySelector('[data-karte="muskel"]').scrollIntoView());
  await shot(p, "07_muskel_vorwoche_hell");
  const mehr = p.locator('[data-aktion="muskeln-mehr"]');
  if (await mehr.count()) { const vorher = await p.locator(".mv-zeile").count(); await mehr.click(); ok("Muskelvolumen: „Alle anzeigen“ blendet weitere Muskeln ein", (await p.locator(".mv-zeile").count()) > vorher); await p.click('[data-aktion="muskeln-mehr"]'); }
  ok("Muskelvolumen: nächste Woche vorwärts, danach „Vor“ gesperrt", await (async () => { await p.click('[data-aktion="woche-vor"]'); await p.waitForTimeout(100); return (await p.locator('[data-aktion="woche-vor"]').getAttribute("aria-disabled")) === "true"; })());
  // Leere Woche (weit zurück)
  for (let i = 0; i < 14; i++) await p.click('[data-aktion="woche-zurueck"]');
  ok("Muskelvolumen: Woche ohne Sätze → Leertext", (await p.locator('[data-karte="muskel"] [data-leer]').count()) === 1);
  await shot(p, "08_muskel_leer_hell");

  // ---------- Kraft
  await bereich(p, "Kraft");
  const liste = await p.locator('[data-liste="kraft"] .fp-zeile').allInnerTexts();
  ok("Kraft: Liste der 5 trainierten Übungen mit Sätze/Trainings/Datum", liste.length === 5 && /Sätze/.test(liste[0]), liste.map((x) => x.replace(/\n/g, " ")).join(" | "));
  await p.fill(".fp-suche", "xyz"); await p.waitForTimeout(100);
  ok("Kraft: Suche ohne Treffer → Leertext", /Keine Übung/.test(await p.locator('[data-liste="kraft"]').innerText()));
  await p.fill(".fp-suche", "bank"); await p.waitForTimeout(100);
  ok("Kraft: Suche „bank“ filtert", (await p.locator('[data-liste="kraft"] .fp-zeile').count()) === 1);
  await shot(p, "09_kraft_liste_hell");
  await p.click('[data-uebung="lh-bankdruecken"]'); await p.waitForTimeout(250);
  ok("Kraft-Detail: e1RM-Liniendiagramm (role=img, Titel mit Übung)", (await p.locator('[data-karte="kraft-verlauf"] svg.dg-svg path.dg-linie').count()) === 1 && /Bankdrücken/.test(await p.locator('[data-karte="kraft-verlauf"] svg title').innerHTML()));
  const kurz = await p.locator('[data-karte="kraft-verlauf"] .dg-kurz').innerText();
  // letzte Einheit: 60 + 2,5 × 11 = 87,5 kg × 8 → Epley 87,5 × (1 + 8/30) = 110,8 kg (Core)
  const erw = Math.floor((87.5 * (1 + 8 / 30)) * 10 + 0.5 + 1e-9) / 10;
  const gef = parseFloat((kurz.match(/Zuletzt ([\d,]+) kg/) ?? [])[1]?.replace(",", "."));
  ok(`Kraft-Detail: e1RM zuletzt = Core-Wert (Epley, ${erw} kg)`, Math.abs(gef - erw) < 0.06, kurz);
  const e1 = await p.evaluate(() => { const ys = [...document.querySelectorAll('[data-karte="kraft-verlauf"] svg .dg-punkt, [data-karte="kraft-verlauf"] svg .dg-marke')].length; return ys; });
  ok("Kraft-Detail: Punkte/Marken gezeichnet, PR-Marken vorhanden (steigende Last)", e1 >= 10 && (await p.locator('[data-karte="kraft-verlauf"] .dg-marke').count()) >= 1, `${e1} Punkte`);
  ok("Kraft-Detail: Legende für Rekord-Marke", /Rekord an diesem Tag/.test(await p.locator('[data-karte="kraft-verlauf"]').innerText()));
  await p.click('[data-karte="kraft-verlauf"] details summary'); await p.waitForTimeout(150);
  ok("Kraft-Detail: Tabellenalternative mit Rekord-Spalte", (await p.locator('[data-karte="kraft-verlauf"] table tbody tr').count()) >= 10 && /ja/.test(await p.locator('[data-karte="kraft-verlauf"] table').innerText()));
  ok("Kraft-Detail: Bestwerte + PR-Liste (Core)", /Höchstes Gewicht/.test(await p.locator('[data-karte="kraft-pr"]').innerText()) && (await p.locator('[data-liste="pr-saetze"] li').count()) >= 1);
  ok("Kraft-Detail Langhantel: kein „je Hand“-Hinweis", (await p.locator('[data-hinweis="je-hand"]').count()) === 0);
  await p.evaluate(() => document.querySelector("main.inhalt").scrollTo(0, 0));
  await shot(p, "10_kraft_detail_hell");
  await p.evaluate(() => document.querySelector('[data-karte="kraft-pr"]').scrollIntoView());
  await shot(p, "11_kraft_pr_hell");
  await p.click('[data-aktion="zurueck"]'); await p.waitForTimeout(150);
  await p.fill(".fp-suche", "schulter"); await p.waitForTimeout(100);
  await p.click('[data-uebung="kh-schulterdruecken"]'); await p.waitForTimeout(250);
  ok("Kraft-Detail Kurzhantel (pro Hand): Hinweis „beide Hanteln“ + je-Hand-Angabe in Sätzen", (await p.locator('[data-hinweis="je-hand"]').count()) === 1 && (await p.locator('[data-hinweis="je-hand-chart"]').count()) === 1 && /je Hand \(39 kg\)|je Hand \(\d+ kg\)/i.test(await p.locator('[data-liste="pr-saetze"]').innerText()), (await p.locator('[data-liste="pr-saetze"] li').first().innerText()).replace(/\n/g, " "));
  await shot(p, "12_kraft_pro_hand_hell");
  await p.click('[data-aktion="zurueck"]');
  await p.fill(".fp-suche", "klimm"); await p.waitForTimeout(100);
  await p.click('[data-uebung="klimmzug"]'); await p.waitForTimeout(250);
  ok("Kraft-Detail Körpergewichtsübung: Diagramm vorhanden", (await p.locator('[data-karte="kraft-verlauf"] svg.dg-svg').count()) === 1);
  // Zeitraum 3 Monate / 1 Jahr / Alles
  await p.click('.fp-segment-klein [role=radio]:has-text("3 Monate")'); await p.waitForTimeout(150);
  ok("Zeitraum „3 Monate“ schaltet um (Diagramm bleibt)", (await p.locator('[data-karte="kraft-verlauf"] svg.dg-svg').count()) === 1);
  // PR-Link aus Übersicht führt in Kraft-Detail
  await bereich(p, "Übersicht");
  await p.click('[data-liste="prs"] button >> nth=0'); await p.waitForTimeout(250);
  ok("Übersicht: Rekord antippen öffnet Kraft-Detail der Übung", (await p.locator('.fp-detail[data-uebung]').count()) === 1 && (await p.locator('.fp-segment [role=radio][aria-checked=true]').innerText()) === "Kraft");

  // ---------- Körper
  await bereich(p, "Körper");
  const gew = await p.locator('[data-wert="gewicht"]').innerText();
  ok("Körper: aktuelles Gewicht, Änderung gegenüber 30 Tagen, Diagramm", /\d+,\d kg/.test(gew) && (await p.locator('[data-karte="gewicht"] [data-aenderung="1"]').count()) === 1 && (await p.locator('[data-karte="gewicht"] svg path.dg-linie').count()) === 1, gew + " | " + (await p.locator('[data-aenderung]').innerText()));
  await p.click('[data-karte="gewicht"] details summary'); await p.waitForTimeout(150);
  ok("Körper: Gewicht-Tabellenalternative", (await p.locator('[data-karte="gewicht"] table tbody tr').count()) >= 10);
  await shot(p, "13_koerper_gewicht_hell");
  await p.evaluate(() => document.querySelector('[data-karte="masse"]').scrollIntoView());
  ok("Körper: Maße mit Änderung zur vorherigen Messung (Taille, Brust, Oberarm, Oberschenkel)", (await p.locator(".fp-mass-zeile").count()) >= 5 && /seit/.test(await p.locator('[data-liste="masse"]').innerText()), (await p.locator('[data-liste="masse"]').innerText()).replace(/\n/g, " | "));
  const diagT = await p.locator('[data-karte="masse"] svg title').innerHTML();
  await p.selectOption('[data-karte="masse"] select', "brust"); await p.waitForTimeout(150);
  ok("Körper: Maß wählen ändert Diagramm (Titel)", /Brust/.test(await p.locator('[data-karte="masse"] svg title').innerHTML()) && (await p.locator('[data-karte="masse"] svg title').innerHTML()) !== diagT);
  await shot(p, "14_koerper_masse_hell");
  // Fotos
  await p.evaluate(() => document.querySelector('[data-karte="fotos"]').scrollIntoView());
  ok("Körper: Foto-Hinweis „nur auf diesem Gerät“", /nur auf diesem Gerät/.test(await p.locator('[data-karte="fotos"]').innerText()));
  await p.click('[data-aktion="foto-neu"]'); await p.waitForSelector("dialog.sheet[open]");
  await p.click('dialog [role=radio]:has-text("Seite")');
  await shot(p, "15_foto_sheet_hell");
  const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click('[data-aktion="foto-waehlen"]')]);
  await fc.setFiles({ name: "test.png", mimeType: "image/png", buffer: PNG });
  await p.waitForSelector('[data-liste="fotos"] .fp-foto', { timeout: 8000 }); await p.waitForTimeout(400);
  ok("Foto: gespeichert, Kachel mit Datum + Ansicht, Bild geladen (Blob)", (await p.locator(".fp-foto").count()) === 1 && /seite/.test(await p.locator(".fp-foto").innerText()) && (await p.evaluate(() => document.querySelector(".fp-foto-bild").naturalWidth)) > 0, `${await p.locator(".fp-foto").count()} | ${await p.locator(".fp-foto").first().innerText()} | w=${await p.evaluate(() => document.querySelector(".fp-foto-bild")?.naturalWidth)}`);
  const idb = await p.evaluate(async () => { const db = await new Promise((ok, f) => { const r = indexedDB.open("fit-fotos", 1); r.onsuccess = () => ok(r.result); r.onerror = f; }); const n = await new Promise((ok) => { const r = db.transaction("bilder").objectStore("bilder").count(); r.onsuccess = () => ok(r.result); }); const st = JSON.stringify(window.__fit.store.alle("fotos")); db.close(); return { n, meta: st }; });
  ok("Foto: Bilddaten in IndexedDB, im Store nur Metadaten (datei_ref, nur_lokal)", idb.n === 1 && /datei_ref/.test(idb.meta) && /"nur_lokal":true/.test(idb.meta) && !/data:image|iVBOR/.test(idb.meta), idb.meta.slice(0, 160));
  await shot(p, "16_fotos_hell");
  await p.click(".fp-foto"); await p.waitForSelector("dialog.sheet[open] .fp-foto-gross"); await p.waitForTimeout(300);
  await shot(p, "17_foto_ansicht_hell");
  await p.click('[data-aktion="foto-loeschen"]'); await p.waitForTimeout(400);
  const idb2 = await p.evaluate(async () => { const db = await new Promise((ok, f) => { const r = indexedDB.open("fit-fotos", 1); r.onsuccess = () => ok(r.result); r.onerror = f; }); const n = await new Promise((ok) => { const r = db.transaction("bilder").objectStore("bilder").count(); r.onsuccess = () => ok(r.result); }); db.close(); return n; });
  ok("Foto löschen: Kachel und IndexedDB-Eintrag weg", (await p.locator(".fp-foto").count()) === 0 && idb2 === 0);
  ok("Fotos: kein Netzwerkzugriff nach außen (kein Upload)", fremd.length === 0, fremd.join(", "));

  // ---------- Kalender
  await bereich(p, "Kalender");
  const heuteDatum = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
  const erwartetMonat = new Set(sammle.tage.filter((d) => d.startsWith(heuteDatum))).size;
  ok(`Kalender: Trainingstage des Monats markiert (${erwartetMonat})`, (await p.locator(".fp-tag-training").count()) === erwartetMonat, `${await p.locator(".fp-tag-training").count()}`);
  ok("Kalender: Tag-Schaltflächen mit Beschriftung (Datum + Anzahl), Tabelle mit Spaltenköpfen", (await p.locator("table.fp-kalender th[scope=col]").count()) === 7 && /Training/.test(await p.locator(".fp-tag-training").first().getAttribute("aria-label")), await p.locator(".fp-tag-training").first().getAttribute("aria-label"));
  ok("Kalender: heute markiert und im aria-label", (await p.locator(".fp-tag-heute").count()) === 1 && /heute/.test(await p.locator(".fp-tag-heute").getAttribute("aria-label")));
  ok("Kalender: „Nächster Monat“ im laufenden Monat gesperrt", (await p.locator('[data-aktion="monat-vor"]').getAttribute("aria-disabled")) === "true");
  if (erwartetMonat > 0) { await p.locator(".fp-tag-training").first().click(); await p.waitForTimeout(150); ok("Kalender: Tag antippen zeigt Training (Name, Dauer, Sätze)", /Sätze/.test(await p.locator('[data-karte="tag"]').innerText()) && /(Oberkörper|Beine)/.test(await p.locator('[data-karte="tag"]').innerText()), (await p.locator('[data-karte="tag"]').innerText()).replace(/\n/g, " | ")); }
  await shot(p, "18_kalender_hell");
  await p.click('[data-aktion="monat-zurueck"]'); await p.waitForTimeout(150);
  ok("Kalender: Vormonat hat Trainingstage", (await p.locator(".fp-tag-training").count()) > 0);
  await p.locator(".fp-tag:not(.fp-tag-training)").first().click(); await p.waitForTimeout(100);
  ok("Kalender: Tag ohne Training → „Kein Training an diesem Tag“", /Kein Training/.test(await p.locator('[data-karte="tag"]').innerText()));
  for (const b of ["Übersicht", "Kraft", "Körper", "Kalender"]) { await bereich(p, b); ok(`Layout ${b}: kein Überlauf`, !(await ueberlauf(p))); }
  const klein = [];
  for (const b of ["Übersicht", "Kraft", "Körper", "Kalender"]) { await bereich(p, b); klein.push(...(await kleineZiele(p))); }
  ok("Touch-Ziele ≥ 44 px (alle Bereiche)", klein.length === 0, klein.slice(0, 6).join("; "));
  const kont = [];
  for (const b of ["Übersicht", "Kraft", "Körper", "Kalender"]) { await bereich(p, b); const r = await svgKontrast(p); kont.push(...r.probleme); }
  ok("SVG-Kontrast (Text ≥ 4,5, Grafik ≥ 3) hell", kont.length === 0, kont.slice(0, 5).join("; "));
  ok("Konsole 12-Wochen-Lauf fehlerfrei", p.fehler.length === 0, p.fehler.slice(0, 3).join("|"));
  await p.ctx.close();

  // ================================================ C. Dunkel, 200 % Schrift, reduzierte Bewegung
  for (const [name, o] of [["dunkel", { dunkel: true }], ["zoom200", { zoom: true }], ["dunkel_zoom", { dunkel: true, zoom: true }], ["reduziert", { reduziert: true }]]) {
    const q = await seite(o);
    await start(q); await q.waitForFunction(() => window.__fit);
    await q.evaluate(SEED, { wochen: 12 });
    await q.evaluate(() => { location.hash = "#/fortschritt"; }); await warte(q);
    const probleme = [];
    const bilder = [["uebersicht", "Übersicht"], ["kraft", "Kraft"], ["koerper", "Körper"], ["kalender", "Kalender"]];
    for (const [n, b] of bilder) {
      await bereich(q, b);
      if (n === "kraft") { await q.click('[data-uebung="lh-bankdruecken"]'); await q.waitForTimeout(250); }
      if (await ueberlauf(q)) probleme.push(`Überlauf ${n}: ${(await breiter(q)).join(" ; ")}`);
      const k = await kleineZiele(q); if (k.length) probleme.push(`Touch ${n}: ${k.slice(0, 3).join(",")}`);
      const sc = await svgKontrast(q); if (sc.probleme.length) probleme.push(`Kontrast ${n}: ${sc.probleme.slice(0, 3).join(",")}`);
      await shot(q, `${name === "dunkel" ? "20" : name === "zoom200" ? "30" : name === "dunkel_zoom" ? "40" : "50"}_${n}_${name}`);
      if (n === "uebersicht") { await q.evaluate(() => document.querySelector('[data-karte="muskel"]').scrollIntoView()); await shot(q, `${name === "dunkel" ? "20" : name === "zoom200" ? "30" : name === "dunkel_zoom" ? "40" : "50"}_muskel_${name}`); }
    }
    ok(`Dunkel/Zoom/Bewegung „${name}“: Überlauf, Touch-Ziele, SVG-Kontrast, Konsole`, probleme.length === 0 && q.fehler.length === 0, probleme.concat(q.fehler).slice(0, 4).join(" | "));
    await q.ctx.close();
  }

  // ================================================ D. Leistung: 10-Jahres-Datensatz
  const l = await seite({ ohneSpeicher: true });
  await start(l); await l.waitForFunction(() => window.__fit);
  const t0 = Date.now();
  const stat = await l.evaluate((SEEDTEXT) => { const f = new Function(`return (${SEEDTEXT})`)(); const s = window.__fit.store; const a = performance.now(); f({ wochen: 520, lang: true, gewichtAlle: 2 }); return { ms: Math.round(performance.now() - a), saetze: s.alle("saetze").length, workouts: s.alle("workouts").length, koerper: s.alle("koerperwerte").length }; }, SEED.toString());
  info(`10-Jahres-Datensatz angelegt: ${stat.workouts} Trainings, ${stat.saetze} Sätze, ${stat.koerper} Körperwerte (Anlegen ${stat.ms} ms, ${Date.now() - t0} ms inkl. Umgebung)`);
  await l.evaluate(() => { window.__lang = []; new PerformanceObserver((li) => { for (const e of li.getEntries()) window.__lang.push(Math.round(e.duration)); }).observe({ entryTypes: ["longtask"] }); });
  const messe = async (name, f) => { const a = Date.now(); await f(); await l.waitForTimeout(50); const ms = Date.now() - a - 50; info(`Messung ${name}: ${ms} ms`); return ms; };
  const m = {};
  await l.evaluate(() => { location.hash = "#/fortschritt"; });
  m.erst = await messe("Erstaufbau Fortschritt (Index über alle Sätze + Übersicht)", async () => { await warte(l); });
  m.kraft = await messe("Wechsel Kraft (Liste aller trainierten Übungen)", async () => { await bereich(l, "Kraft"); });
  m.detail = await messe("Kraft-Detail Bankdrücken (e1RM-Verlauf, 1 Jahr)", async () => { await l.click('[data-uebung="lh-bankdruecken"]'); await l.waitForSelector('[data-karte="kraft-verlauf"] svg path'); });
  m.alles = await messe("Kraft-Detail Zeitraum „Alles“ (10 Jahre, verdichtet)", async () => { await l.click('.fp-segment-klein [role=radio]:has-text("Alles")'); await l.waitForSelector('[data-karte="kraft-verlauf"] svg path'); });
  const punkte = await l.evaluate(() => document.querySelector('[data-karte="kraft-verlauf"] svg path.dg-linie').getAttribute('d').split('L').length);
  const dom1 = await l.evaluate(() => document.querySelectorAll("*").length);
  await shot(l, "60_lang_kraft_alles_hell");
  await l.click('[data-karte="kraft-verlauf"] details summary'); await l.waitForTimeout(200);
  m.koerper = await messe("Wechsel Körper (Gewichtsverlauf 10 Jahre)", async () => { await bereich(l, "Körper"); });
  await l.click('.fp-segment-klein [role=radio]:has-text("Alles")'); await l.waitForTimeout(300);
  await shot(l, "61_lang_koerper_alles_hell");
  m.tab = await messe("Tabellenalternative Gewicht öffnen (400 Zeilen)", async () => { await l.click('[data-karte="gewicht"] details summary'); await l.waitForSelector('[data-karte="gewicht"] table tbody tr'); });
  m.kal = await messe("Wechsel Kalender", async () => { await bereich(l, "Kalender"); });
  m.monat = await messe("Monat zurück im Kalender (×12)", async () => { for (let i = 0; i < 12; i++) await l.click('[data-aktion="monat-zurueck"]'); });
  await shot(l, "62_lang_kalender_hell");
  m.uebers = await messe("Wechsel Übersicht (Wochen, Rekorde, Muskelkarte)", async () => { await bereich(l, "Übersicht"); });
  m.woche = await messe("Muskelwoche zurück (×10)", async () => { for (let i = 0; i < 10; i++) await l.click('[data-aktion="woche-zurueck"]'); });
  await shot(l, "63_lang_uebersicht_hell");
  // Scrollen in der Übersicht: Bildzeiten
  const frames = await l.evaluate(async () => {
    const main = document.querySelector("main.inhalt"); main.scrollTo(0, 0);
    const dt = []; let last = performance.now(); let y = 0;
    await new Promise((fertig) => { const schritt = (now) => { dt.push(now - last); last = now; y += 40; main.scrollTo(0, y); if (y < Math.max(400, main.scrollHeight - main.clientHeight) && dt.length < 120) requestAnimationFrame(schritt); else fertig(); }; requestAnimationFrame(schritt); });
    dt.shift(); dt.sort((a, b) => a - b); return { n: dt.length, median: dt[Math.floor(dt.length / 2)], p95: dt[Math.floor(dt.length * 0.95)], max: dt[dt.length - 1] };
  });
  info(`Scrollen Übersicht (${frames.n} Bilder à 40 px): Median ${frames.median.toFixed(1)} ms, p95 ${frames.p95.toFixed(1)} ms, max ${frames.max.toFixed(1)} ms`);
  const lang = await l.evaluate(() => window.__lang);
  info(`Long Tasks (>50 ms) im gesamten Lauf: ${lang.length}${lang.length ? ` (${lang.join(", ")} ms)` : ""}; Linienpunkte im Diagramm „Alles“: ${punkte}; DOM-Knoten Kraft-Detail: ${dom1}`);
  const speicher = await l.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
  info(`JS-Heap nach dem Lauf: ${speicher ?? "k. A."} MB`);
  ok("Leistung 10 Jahre: Erstaufbau ≤ 1500 ms (Software-Rendering)", m.erst <= grenze(1500), `${m.erst} ms`);
  ok("Leistung 10 Jahre: Bereichswechsel/Detail jeweils ≤ 600 ms", [m.kraft, m.detail, m.alles, m.koerper, m.kal, m.uebers].every((x) => x <= grenze(600)), JSON.stringify(m));
  ok("Leistung 10 Jahre: Monat/Woche je Klick ≤ 150 ms", m.monat / 12 <= grenze(150) && m.woche / 10 <= grenze(150), `${(m.monat / 12).toFixed(0)} / ${(m.woche / 10).toFixed(0)} ms`);
  ok("Leistung 10 Jahre: Diagramm verdichtet (≤ 60 Punkte, DOM klein)", punkte <= 61 && dom1 < 2500, `${punkte} Punkte, ${dom1} Knoten`);
  ok("Leistung 10 Jahre: Scrollen flüssig (Median ≤ 20 ms)", frames.median <= grenze(20), `Median ${frames.median.toFixed(1)}`);
  ok("Leistung 10 Jahre: keine Konsolenfehler", l.fehler.length === 0, l.fehler.slice(0, 3).join("|"));
  await l.ctx.close();
}

try { await main(); } catch (e) { bad++; log.push(`FEHL Ausnahme: ${e.stack ?? e}`); console.error(e); }
await browser.close(); server.close();
log.push(`\n${log.filter((z) => z.startsWith("OK")).length} OK, ${bad} FEHL`);
console.log(`\n${log.filter((z) => z.startsWith("OK")).length} OK, ${bad} FEHL`);
if (ausgabe) writeFileSync(ausgabe, log.join("\n") + "\n");
process.exit(bad ? 1 : 0);
