// WP10a-Prüfung: Playwright-Flows (Suche, Filter, Detail, Ersatz, Beschwerden-Banner, Verlauf), Leistung der Liste (702, virtualisiert),
// Screens 390 px hell/dunkel. Aufruf: node checks/uebungen_check.mjs <dist-ordner mit content/> <screens-ordner> [ergebnis.txt]
// (dist: `node scripts/esbuild-lokal.mjs <ordner>` + Kopie von dist/content nach <ordner>/content)
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { grenze } from "./zeit.mjs";
const req = createRequire(import.meta.url);
let pw; try { pw = req("playwright"); } catch { pw = createRequire("/opt/npm-tools/")("playwright"); }
const [dist, shots, ausgabe] = process.argv.slice(2);
mkdirSync(shots, { recursive: true });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const server = createServer((rq, rs) => { let p = normalize(decodeURIComponent((rq.url ?? "/").split("?")[0])); if (p.endsWith("/")) p += "index.html"; const f = join(dist, p); if (!existsSync(f) || !statSync(f).isFile()) { rs.writeHead(404).end(); return; } rs.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f)); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const log = []; let bad = 0;
const ok = (name, c, d = "") => { if (!c) bad++; const z = `${c ? "OK  " : "FEHL"} ${name}${d ? " – " + d : ""}`; log.push(z); console.log(z); };
const J = (f) => JSON.parse(readFileSync(join(dist, "content", f), "utf8"));
const katalog = J("katalog.json"), muskeln = J("muskeln.json"), manifest = J("manifest.json");
const posen = new Set(manifest.posen_verfuegbar);
const browser = await pw.chromium.launch();

async function seite(opts = {}) {
  const { dunkel = false, breite = 390, hoehe = 844, zoom = false } = opts;
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage(); page.fehler = [];
  await page.addInitScript(([d, z]) => { localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); if (z) document.documentElement.style.fontSize = "200%"; }, [dunkel, zoom]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.ctx = ctx; return page;
}
const liste = async (page) => { await page.goto(`${BASE}#/uebungen`); await page.waitForSelector(".seite-liste[data-bereit]", { timeout: 20000 }); await page.waitForTimeout(200); };
const detail = async (page, id) => { await page.goto(`${BASE}#/uebungen/${id}`); await page.waitForSelector(".seite-detail[data-bereit]", { timeout: 20000 }); await page.waitForTimeout(300); };
const zaehl = async (page) => { const s = await page.textContent(".liste-zusammenfassung"); const m = s.match(/^(\d+) von (\d+)/); return m ? +m[1] : -1; };
const zeilen = (page) => page.evaluate(() => [...document.querySelectorAll(".liste-zeile .uz-name")].map((e) => e.textContent));
const BEISPIEL = [["knie-arthrose", "links"], ["schulter-impingement", "rechts"]];
const seed = (page, profil) => page.evaluate((p) => { for (const [c, s] of p) window.__fit.store.einfuegen("beschwerden", { condition_id: c, seite: s, antworten: {}, aktiv: true, quelle: "chip" }); }, profil);
const ueberlauf = (page) => page.evaluate(() => { const m = document.querySelector("main.inhalt"); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1; });

// ------------------------------------------------------------------ Liste, Suche, Leistung
async function listeUndSuche() {
  const p = await seite();
  await liste(p);
  const n0 = await zaehl(p);
  ok("Liste: Standard „Was ich habe“ (Haushalt)", n0 > 100 && n0 < 702, `${n0} von 702`);
  ok("Liste B kompakt: Zeilen mit Name, Untertitel, Vorschaubild", await p.evaluate(() => { const z = document.querySelector(".liste-zeile"); return !!z.querySelector(".uz-name") && !!z.querySelector(".uz-unter") && !!z.querySelector(".uz-bild svg"); }));
  ok("Liste: ohne Beschwerden kein Status-Badge", (await p.locator(".liste-zeile .badge").count()) === 0);
  await p.click('.schnellfilter .chip:has-text("Was ich habe")'); await p.waitForTimeout(150);
  ok("Alle 702 Übungen bei „Was ich habe“ aus", (await zaehl(p)) === 702);
  ok("Virtualisiert: wenige Zeilen im DOM bei 702", (await p.locator(".liste-zeile").count()) < 25, `${await p.locator(".liste-zeile").count()} Zeilen`);
  // Scroll-Leistung: 60 Bildschritte durch die ganze Liste
  const perf = await p.evaluate(async () => {
    const l = document.querySelector(".liste"); const ende = l.scrollHeight - l.clientHeight; const ft = []; let last = performance.now();
    const t0 = last; let maxZeilen = 0;
    for (let i = 1; i <= 90; i++) { l.scrollTop = ende * i / 90; await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); ft.push(n - last); last = n; maxZeilen = Math.max(maxZeilen, document.querySelectorAll(".liste-zeile").length); }
    ft.sort((a, b) => a - b);
    return { ms: performance.now() - t0, med: ft[45], p95: ft[Math.floor(ft.length * .95)], max: ft[ft.length - 1], maxZeilen, letzte: document.querySelector(".liste-zeile:last-child")?.getAttribute("aria-posinset"), setsize: document.querySelector(".liste-zeile")?.getAttribute("aria-setsize") };
  });
  ok("Leistung Liste 702: Sprünge durch die ganze Liste (680 px je Bild, alle Zeilen neu) Stresstest (laufzeitabhängig, nur grobe Grenze), Median ≤ 60 ms, p95 ≤ 150 ms", perf.med <= grenze(60) && perf.p95 <= grenze(150), `Median ${perf.med.toFixed(1)} ms, p95 ${perf.p95.toFixed(1)} ms, max ${perf.max.toFixed(1)} ms, ≤ ${perf.maxZeilen} Zeilen im DOM`);
  const wisch = await p.evaluate(async () => {
    const l = document.querySelector(".liste"); l.scrollTop = 0; await new Promise((r) => requestAnimationFrame(r)); const ft = []; let last = performance.now();
    for (let i = 0; i < 120; i++) { l.scrollTop += 100; await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); ft.push(n - last); last = n; }
    ft.sort((a, b) => a - b); return { med: ft[60], p95: ft[Math.floor(ft.length * .95)], max: ft[ft.length - 1] };
  });
  ok("Leistung Liste 702: Wischen (100 px je Bild, ~6000 px/s) Median ≤ 20 ms, p95 ≤ 40 ms", wisch.med <= grenze(20) && wisch.p95 <= grenze(40), `Median ${wisch.med.toFixed(1)} ms, p95 ${wisch.p95.toFixed(1)} ms, max ${wisch.max.toFixed(1)} ms`);
  ok("Liste 702: Ende erreichbar, aria-setsize 702", +perf.setsize === 702 && perf.letzte !== null && +perf.letzte >= 695, `letzte Position ${perf.letzte}`);
  // Suche mit Tippfehler
  await p.evaluate(() => { document.querySelector(".liste").scrollTop = 0; });
  await p.fill("#uebungen-suche", "sqaut"); await p.waitForTimeout(400);
  const t = await zeilen(p);
  ok("Suche „sqaut“ findet Kniebeuge/Squat-Übungen", t.length > 3 && /squat|kniebeuge/i.test(t.slice(0, 3).join(" ")), t.slice(0, 4).join(" | "));
  await p.screenshot({ path: join(shots, "_tmp.png") });
  await p.fill("#uebungen-suche", "klimzug"); await p.waitForTimeout(400);
  const t2 = await zeilen(p);
  ok("Suche „klimzug“ (Umlaut/Tippfehler) findet Klimmzug", t2.some((x) => /klimmzug/i.test(x)), t2.slice(0, 3).join(" | "));
  await p.fill("#uebungen-suche", "xqzvwk"); await p.waitForTimeout(400);
  ok("Suche ohne Treffer: Leerzustand mit Aktion", (await p.locator(".leer").count()) === 1 && /xqzvwk/.test(await p.textContent(".leer")));
  await p.click(".suche-loeschen"); await p.waitForTimeout(300);
  ok("Suche leeren stellt Liste her", (await zaehl(p)) === 702);
  ok("Kein horizontaler Überlauf, keine Konsolenfehler (Liste)", !(await ueberlauf(p)) && p.fehler.length === 0, p.fehler.slice(0, 2).join(" | "));
  await p.ctx.close();
}

// ------------------------------------------------------------------ Filter
const erw = (fn) => katalog.filter((x) => !x.entfernt && fn(x)).length;
async function filterTests() {
  const p = await seite({ hoehe: 1200 });
  await liste(p);
  await p.click('.schnellfilter .chip:has-text("Was ich habe")'); await p.waitForTimeout(100);
  const chipIn = async (abschnitt, text) => { await p.click(`dialog.sheet [role=group][aria-label="${abschnitt}"] .chip:has-text("${text}")`); await p.waitForTimeout(80); };
  await p.click('[data-aktion="filter"]'); await p.waitForSelector("dialog.sheet[open]");
  const sheetZahl = async () => +(await p.textContent(".filter-zaehler")).match(/^(\d+)/)[1];
  await chipIn("Kategorie", "Brust");
  ok("Filter Kategorie Brust", (await sheetZahl()) === erw((x) => x.category === "brust"), `${await sheetZahl()}`);
  await chipIn("Kategorie", "Brust");
  await chipIn("Typ", "Dehnen");
  ok("Filter Typ Dehnen", (await sheetZahl()) === erw((x) => x.typ === "dehnen"), `${await sheetZahl()}`);
  await chipIn("Typ", "Dehnen");
  await chipIn("Level", "Profi");
  ok("Filter Level Profi", (await sheetZahl()) === erw((x) => x.level === "profi"), `${await sheetZahl()}`);
  await chipIn("Level", "Profi");
  await p.click('dialog.sheet [aria-label="Schwierigkeit"] .segment-opt:has-text("Schwer")'); await p.waitForTimeout(80);
  ok("Filter Schwierigkeit Schwer (7–10)", (await sheetZahl()) === erw((x) => x.schwierigkeit >= 7), `${await sheetZahl()}`);
  await p.click('dialog.sheet [aria-label="Schwierigkeit"] .segment-opt:has-text("Alle")'); await p.waitForTimeout(80);
  // Muskel Haupt/Neben
  const mus = (id, rolle) => erw((x) => { const m = muskeln[x.id] ?? x.muscles_hint; return (rolle !== "neben" && m.primary.includes(id)) || (rolle !== "haupt" && m.secondary.includes(id)); });
  await chipIn("Muskel", "Bizeps");
  ok("Filter Muskel Bizeps (Haupt + Neben)", (await sheetZahl()) === mus("bizeps", "beide"), `${await sheetZahl()}`);
  await p.click('dialog.sheet [aria-label="Rolle des Muskels"] .segment-opt:text-is("Haupt")'); await p.waitForTimeout(80);
  ok("Filter Muskel Bizeps nur Hauptmuskel", (await sheetZahl()) === mus("bizeps", "haupt"), `${await sheetZahl()}`);
  await p.click('dialog.sheet [aria-label="Rolle des Muskels"] .segment-opt:text-is("Neben")'); await p.waitForTimeout(80);
  ok("Filter Muskel Bizeps nur Nebenmuskel", (await sheetZahl()) === mus("bizeps", "neben"), `${await sheetZahl()}`);
  await chipIn("Muskel", "Bizeps");
  await p.click('dialog.sheet .chip:has-text("Nur mit Animation")'); await p.waitForTimeout(80);
  ok("Filter nur mit Animation (16)", (await sheetZahl()) === posen.size, `${await sheetZahl()} von ${posen.size}`);
  await p.click('dialog.sheet .chip:has-text("Nur mit Animation")');
  // Hotelmodus
  await p.click('dialog.sheet .chip:has-text("Hotelmodus")'); await p.waitForTimeout(100);
  const hotel = erw((x) => x.orte.includes("unterwegs") && x.umgebung.platz === "klein" && x.umgebung.leise === true && !x.umgebung.draussen);
  ok("Hotelmodus (unterwegs ∧ klein ∧ leise ∧ drinnen)", (await sheetZahl()) === hotel, `${await sheetZahl()}`);
  await p.click('dialog.sheet .chip:has-text("Hotelmodus")');
  await p.screenshot({ path: join(shots, "_tmp.png") });
  await p.click('[data-aktion="filter-fertig"]'); await p.waitForTimeout(200);
  ok("Filter-Knopf zeigt keine aktiven Filter nach Rücksetzen", /^Filter$/.test((await p.textContent('[data-aktion="filter"]')).trim()));
  // Kombination + Ergebnis in der Liste
  await p.click('[data-aktion="filter"]');
  await chipIn("Kategorie", "Beine"); await chipIn("Typ", "Kraft"); await chipIn("Level", "Anfänger");
  const komb = erw((x) => x.category === "beine" && x.typ === "kraft" && x.level === "anfaenger");
  await p.click('[data-aktion="filter-fertig"]'); await p.waitForTimeout(200);
  ok("Kombination Beine + Kraft + Anfänger = Liste", (await zaehl(p)) === komb, `${await zaehl(p)} erwartet ${komb}`);
  ok("Filter-Knopf nennt Anzahl (3)", /3/.test(await p.textContent('[data-aktion="filter"]')));
  await p.ctx.close();
}

// ------------------------------------------------------------------ Equipment „was ich habe“
async function equipmentTests() {
  const p = await seite({ hoehe: 1200 });
  await liste(p);
  const n0 = await zaehl(p);
  await p.click('[data-aktion="filter"]'); await p.waitForSelector("dialog.sheet[open]");
  await p.click('[data-aktion="equipment"]'); await p.waitForSelector('dialog.sheet[open] [data-gruppe="haushalt"]');
  const z = async () => +(await p.textContent("dialog.sheet[open] .filter-zaehler")).match(/^(\d+)/)[1];
  ok("Geräte-Sheet: Live-Zähler = Liste", (await z()) === n0, `${await z()}`);
  await p.click('[data-gruppe="haushalt"] .chip:has-text("Körpergewicht")'); await p.waitForTimeout(100);
  const ohneKg = await z();
  ok("Haushaltsgerät „Körpergewicht“ einzeln abwählbar → weniger Übungen", ohneKg < n0, `${n0} → ${ohneKg}`);
  const ab = await p.evaluate(() => window.__fit.store.alle("orte")[0]?.standard_abgewaehlt);
  ok("Abwahl im Store (orte.standard_abgewaehlt)", Array.isArray(ab) && ab.includes("koerpergewicht"), JSON.stringify(ab));
  await p.click('dialog.sheet[open] [data-gruppe="freihantel"] .chip:has-text("Kurzhanteln")'); await p.waitForTimeout(100);
  ok("Gerät dazuwählen (Kurzhanteln) → mehr Übungen", (await z()) > ohneKg, `${await z()}`);
  await p.click('[data-gruppe="haushalt"] .chip:has-text("Körpergewicht")'); await p.waitForTimeout(100);
  await p.screenshot({ path: join(shots, "_tmp.png") });
  await p.ctx.close();
}

// ------------------------------------------------------------------ Detail + Ersatz
async function detailTests() {
  const p = await seite({ hoehe: 1400 });
  await liste(p);
  await p.fill("#uebungen-suche", "liegestütz"); await p.waitForTimeout(300);
  await p.click(".liste-zeile:first-child a"); await p.waitForSelector(".seite-detail[data-bereit]"); await p.waitForTimeout(400);
  const id = await p.evaluate(() => location.hash.split("/").pop());
  ok("Detail öffnet aus der Liste (Hash /uebungen/<id>)", /^[a-z0-9-]+$/.test(id), id);
  await p.goto(`${BASE}#/uebungen/liegestuetz`); await p.waitForSelector(".seite-detail[data-bereit]"); await p.waitForTimeout(400);
  const d = await p.evaluate(() => ({
    h2: document.querySelector(".detail-name")?.textContent, clip: !!document.querySelector(".clip-detail .clip-feld"), karte: !!document.querySelector(".clip-muskeln .muskelkarte"),
    legende: !!document.querySelector(".clip-muskeln .muskel-legende, .clip-muskeln [class*=legende]"), beschr: !!document.querySelector('[data-abschnitt="beschreibung"] .schritte li'), eq: document.querySelectorAll('[data-abschnitt="equipment"] li').length,
    ersatz: document.querySelectorAll(".ersatz-eintrag").length, verlaufLeer: document.querySelector('[data-abschnitt="verlauf"]')?.getAttribute("data-leer"), banner: !!document.querySelector(".hinweise .banner"),
    mehrZu: document.querySelector('[data-aktion="beschreibung-mehr"]')?.open === false,
  }));
  ok("Detail: Name, Clip-Bühne (WP9), Muskelkarte mit Legende, Beschreibung, Equipment", d.h2 === "Liegestütz" && d.clip && d.karte && d.legende && d.beschr && d.eq >= 1, JSON.stringify(d));
  ok("Detail: Beschreibung Rest aufklappbar (standardmäßig zu)", d.mehrZu);
  ok("Detail: Ersatzübungen (5) mit Begründung", d.ersatz === 5 && (await p.locator(".ersatz-warum").first().textContent()).length > 20);
  ok("Detail: Verlauf leer = sauberer Leerzustand", d.verlaufLeer === "1" && /Noch kein Training/.test(await p.textContent('[data-abschnitt="verlauf"]')));
  ok("Detail ohne Beschwerden: ‚Passt‘-Banner (sofern Beschwerden geprüft) nicht vorhanden", !d.banner);
  await p.click('[data-aktion="beschreibung-mehr"] summary'); await p.waitForTimeout(100);
  ok("Beschreibung aufklappen zeigt Fehler und Tipps", /Häufige Fehler/.test(await p.textContent('[data-abschnitt="beschreibung"]')));
  // Ersatz wählen
  const ersatzId = await p.getAttribute(".ersatz-eintrag:first-child", "data-uebung");
  await p.click('.ersatz-eintrag:nth-child(3) [data-aktion="ersatz-waehlen"]'); await p.waitForTimeout(250);
  const dritter = await p.evaluate(() => window.__fit.store.hole("uebung_einstellungen", "liegestuetz")?.ersatz_bevorzugt);
  ok("Ersatz wählen: gemerkt in uebung_einstellungen.ersatz_bevorzugt", !!dritter && dritter !== ersatzId, dritter);
  const erst = await p.evaluate(() => { const e = document.querySelector(".ersatz-eintrag:first-child"); return { id: e.dataset.uebung, bev: e.classList.contains("ersatz-bevorzugt"), text: e.querySelector(".ersatz-warum").textContent }; });
  ok("A5.1: bevorzugter Ersatz steht auf Platz 1 mit eigenem Begründungscode", erst.id === dritter && erst.bev && /von dir bevorzugt/.test(erst.text), erst.text);
  await p.screenshot({ path: join(shots, "_tmp.png") });
  // nicht verfügbare bevorzugte Übung → erklärt
  await p.evaluate(() => window.__fit.store.setze("uebung_einstellungen", "liegestuetz", { ersatz_bevorzugt: "lh-bankdruecken" })); await p.waitForTimeout(250);
  const note = await p.evaluate(() => document.querySelector(".ersatz-grund")?.textContent ?? "");
  ok("A5.1: nicht verfügbare bevorzugte Übung erscheint nicht, UI erklärt warum", /Equipment/.test(note) && (await p.locator('.ersatz-eintrag[data-uebung="lh-bankdruecken"]').count()) === 0, note);
  await p.click(".ersatz-grund .text-knopf"); await p.waitForTimeout(250);
  ok("Auswahl aufheben (ersatz_bevorzugt = null)", (await p.evaluate(() => window.__fit.store.hole("uebung_einstellungen", "liegestuetz")?.ersatz_bevorzugt)) === null);
  // Ersatz ansehen → Detail der Ersatzübung
  const ziel = await p.getAttribute(".ersatz-eintrag:first-child .ersatz-name", "href");
  await p.click(".ersatz-eintrag:first-child .ersatz-name"); await p.waitForTimeout(500);
  ok("Ersatz öffnet dessen Detail", (await p.evaluate(() => location.hash)) === ziel);
  // ohne Animation
  await detail(p, "klimmzug");
  ok("Detail ohne Animation: Muskelkarte + „Animation folgt“, kein Fehler", (await p.locator(".clip-ohne").count()) === 1 && /Animation folgt/.test(await p.textContent(".clip-ohne")) && p.fehler.length === 0, p.fehler.join("|"));
  await detail(p, "gibt-es-nicht");
  ok("Unbekannte Übung: Leerzustand mit Rückweg", (await p.locator(".leer").count()) === 1);
  await detail(p, "dips-stuhl");
  ok("Alte Übungs-ID wird umgeleitet (id_umleitungen)", /Bankdips|Dips/i.test(await p.textContent(".detail-name")), await p.textContent(".detail-name"));
  ok("Keine Konsolenfehler (Detail)", p.fehler.length === 0, p.fehler.slice(0, 2).join(" | "));
  await p.ctx.close();
}

// ------------------------------------------------------------------ Beschwerden
async function beschwerdenTests() {
  const p = await seite({ hoehe: 1400 });
  await liste(p);
  const vorher = await zaehl(p);
  await seed(p, BEISPIEL); await p.waitForTimeout(500);
  const nachher = await zaehl(p);
  const sum = await p.textContent(".liste-zusammenfassung");
  ok("Liste mit Beispielprofil: Einschränkung sichtbar („N wegen Beschwerden ausgeblendet“)", /wegen Beschwerden ausgeblendet/.test(sum) && nachher < vorher, sum);
  const badges = await p.evaluate(() => [...new Set([...document.querySelectorAll(".liste-zeile .badge")].map((b) => b.dataset.status))]);
  ok("Liste: Status-Badges mit Wort (Passt/Vorsicht)", badges.includes("ok") && badges.includes("vorsicht"), badges.join(","));
  ok("Liste: ausgeblendete Übungen (nicht empfohlen) standardmäßig nicht dabei", (await p.locator(".liste-zeile .badge[data-status=ausblenden]").count()) === 0);
  await p.click('[data-aktion="ausgeblendet-zeigen"]'); await p.waitForTimeout(300);
  await p.click('.schnellfilter .chip:has-text("Was ich habe")'); await p.waitForTimeout(200); // Beinpresse ist kein Haushaltsgerät
  await p.fill("#uebungen-suche", "beinpresse"); await p.waitForTimeout(400);
  const row = await p.evaluate(() => { const z = [...document.querySelectorAll(".liste-zeile")].find((r) => /Beinpresse/.test(r.textContent)); return z ? { badge: z.querySelector(".badge")?.textContent, grund: z.querySelector(".uz-grund")?.textContent ?? "" } : null; });
  ok("Ausgeblendete einblendbar, mit Badge „Nicht empfohlen“ und Grund", row && /Nicht empfohlen/.test(row.badge) && row.grund.length > 5, JSON.stringify(row));
  await p.screenshot({ path: join(shots, "_tmp.png") });
  // Detail mit Anpassung
  await detail(p, "liegestuetz");
  const b = await p.evaluate(() => { const e = document.querySelector(".hinweise .banner-caution"); return e ? { text: e.textContent, tasten: [...e.querySelectorAll(".btn")].map((x) => x.textContent) } : null; });
  ok("Detail: Vorsicht-Banner mit Grund, „So geht’s“, „Anpassung nutzen“, „Alternative“", b && /Vorsicht/.test(b.text) && /Wegen|Grund/.test(b.text) && ["So geht’s", "Anpassung nutzen", "Alternative"].every((x) => b.tasten.includes(x)), JSON.stringify(b)?.slice(0, 200));
  await p.click('[data-aktion="so-gehts"]'); await p.waitForTimeout(100);
  const so = await p.textContent(".so-gehts");
  const anp = katalog.find((x) => x.id === "liegestuetz").anpassungen.find((a) => a.id === "erhoeht").text;
  ok("„So geht’s“ zeigt den Anpassungstext aus den Daten", so === anp, so);
  await p.screenshot({ path: join(shots, "_tmp.png") });
  await p.click('[data-aktion="anpassung-nutzen"]'); await p.waitForTimeout(400);
  const nutzt = await p.evaluate(() => window.__fit.store.hole("uebung_einstellungen", "liegestuetz")?.anpassung_nutzen);
  ok("„Anpassung nutzen“ merkt sich die Anpassung", nutzt === "erhoeht", nutzt);
  ok("Bühne zeigt die gewählte Anpassung vorausgewählt", (await p.locator('.clip-detail [data-variante="anpassung:erhoeht"][aria-pressed="true"]').count()) === 1);
  ok("Banner zeigt „Anpassung aktiv“", /Anpassung aktiv/.test(await p.textContent(".hinweise .banner")));
  await p.click('.hinweise .btn:has-text("Alternative")'); await p.waitForTimeout(200);
  const pos = await p.evaluate(() => { const m = document.querySelector("main.inhalt"); return { oben: document.getElementById("ersatz").getBoundingClientRect().top - m.getBoundingClientRect().top, doc: document.scrollingElement.scrollTop }; });
  ok("„Alternative“ scrollt den Inhalt zu den Ersatzübungen (nicht das Dokument)", pos.oben >= -2 && pos.oben < 60 && pos.doc === 0, JSON.stringify(pos));
  await p.click('[data-aktion="anpassung-nutzen"]'); await p.waitForTimeout(300);
  ok("Anpassung wieder abwählbar", (await p.evaluate(() => window.__fit.store.hole("uebung_einstellungen", "liegestuetz")?.anpassung_nutzen)) === null);
  ok("Ersatz bei Beschwerden: keine schlechter bewertete Übung (kein „Nicht empfohlen“)", (await p.locator('.ersatz-eintrag .badge[data-status=ausblenden]').count()) === 0 && (await p.locator(".ersatz-eintrag").count()) > 0);
  // nicht empfohlen
  await detail(p, "beinpresse");
  const dg = await p.evaluate(() => { const e = document.querySelector(".hinweise .banner-danger"); return e ? e.textContent : null; });
  ok("Detail: „Nicht empfohlen“ mit Grund und Alternative, Übung bleibt sichtbar", dg && /Nicht empfohlen/.test(dg) && /Grund/.test(dg) && /Alternative/.test(dg) && (await p.locator(".clip-detail").count()) === 1, dg?.slice(0, 160));
  // Passt: Übung ohne Schulter-/Knie-Last. Plank taugt nicht: unbeantwortete OP-Frage gilt als „frisch operiert“ (A4.2) → Vorsicht.
  await detail(p, "clamshell");
  ok("Detail: ‚Passt‘ nur als Hinweis, kein Aktions-Banner", (await p.locator(".hinweise .banner-success, .hinweise .banner-info").count()) === 1);
  await p.ctx.close();

  // A4.3: unbekannte Beschwerde -> alles „nicht geprüft“, nie „passt“
  const q = await seite({ hoehe: 1000 });
  await liste(q);
  await q.evaluate(() => window.__fit.store.einfuegen("beschwerden", { condition_id: "gibt-es-nicht-mehr", seite: "beide", antworten: {}, aktiv: true }));
  await q.waitForTimeout(500);
  const bn = await q.textContent(".liste-hinweise");
  const st = await q.evaluate(() => [...new Set([...document.querySelectorAll(".liste-zeile .badge")].map((b) => b.dataset.status))]);
  ok("A4.3: unbekannte Beschwerde → Hinweis „neu erfassen“ in der Liste", /neu erfassen/.test(bn) && /Beschwerden prüfen/.test(bn), bn.slice(0, 120));
  ok("A4.3: bis dahin nie „Passt“, alles „Nicht geprüft“ (oder schlechter)", !st.includes("ok") && st.includes("unbewertet"), st.join(","));
  await detail(q, "liegestuetz");
  const dt = await q.textContent(".hinweise");
  ok("A4.3: Detail zeigt Hinweis und „Vorsicht, noch nicht bewertet“", /neu erfassen/.test(dt) && /noch nicht bewertet/.test(dt), dt.slice(0, 200));
  await q.screenshot({ path: join(shots, "_tmp.png") });
  await q.ctx.close();
}

// ------------------------------------------------------------------ Verlauf / PR
async function verlaufTests() {
  const p = await seite({ hoehe: 1500 });
  await liste(p);
  await p.evaluate(() => {
    const s = window.__fit.store;
    const wo = (datum, kg, wdh, zeit) => {
      const w = s.einfuegen("workouts", { gestartet_am: zeit, datum, zeitzone: "Europe/Berlin", status: "beendet", beendet_am: zeit + 3600000 });
      const wu = s.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "kh-bankdruecken", position: "a0" });
      kg.forEach((k, i) => s.einfuegen("saetze", { workout_uebung_id: wu, workout_id: w, position: "a" + i, satz_typ: i === 0 && kg.length > 2 ? "aufwaerm" : "arbeit", tracking: "gewicht_wdh", gewicht_kg: k, wdh, erledigt: true, erledigt_am: zeit + i * 120000 }));
    };
    wo("2026-11-20", [10, 20, 20], 8, Date.parse("2026-11-20T18:00:00Z"));
    wo("2026-12-02", [22, 24], 8, Date.parse("2026-12-02T18:00:00Z"));
  });
  await detail(p, "kh-bankdruecken");
  const v = await p.evaluate(() => ({ leer: document.querySelector('[data-abschnitt="verlauf"]').dataset.leer ?? null, text: document.querySelector('[data-abschnitt="verlauf"]').textContent, pr: document.querySelectorAll(".pr-chip").length, einh: document.querySelectorAll(".einheit").length }));
  ok("Verlauf aus Sätzen: Bestwerte + Einheiten (neueste zuerst)", v.leer === null && v.einh === 2 && /Höchstes Gewicht/.test(v.text) && /24/.test(v.text) && /Geschätztes 1RM/.test(v.text), v.text.slice(0, 160));
  ok("PR-Markierung bei Rekord-Satz", v.pr >= 1, `${v.pr}`);
  const nSaetze = await p.evaluate(() => [...document.querySelectorAll(".einheit")].map((e) => e.querySelectorAll(".satz-eintrag").length));
  ok("Aufwärmsätze zählen nicht (20.11.: 2 von 3 Sätzen, kein 10-kg-Aufwärmsatz)", nSaetze[1] === 2 && nSaetze[0] === 2 && !/10 kg ×/.test(v.text), JSON.stringify(nSaetze));
  ok("Pro-Hand-Übung: Bestwert mit Hinweis „beide Hanteln“", /beide Hanteln/.test(v.text));
  const erst = await p.evaluate(() => document.querySelector(".einheit strong").textContent);
  ok("Neueste Einheit oben (02.12.2026)", erst === "02.12.2026", erst);
  await p.screenshot({ path: join(shots, "_tmp.png") });
  await p.ctx.close();
}

// ------------------------------------------------------------------ A11y/Layout
async function layoutTests() {
  for (const zoom of [false, true]) {
    const p = await seite({ zoom });
    await liste(p);
    ok(`Liste${zoom ? " bei 200 % Schrift" : ""}: kein Überlauf`, !(await ueberlauf(p)));
    const clip = await p.evaluate(() => { const z = [...document.querySelectorAll(".liste-zeile")].slice(0, 6); return z.every((r) => { const c = r.querySelector(".uz-text"); return c.scrollHeight <= r.clientHeight + 1; }); });
    ok(`Liste${zoom ? " bei 200 % Schrift" : ""}: Zeileninhalt nicht abgeschnitten`, clip);
    await detail(p, "liegestuetz");
    ok(`Detail${zoom ? " bei 200 % Schrift" : ""}: kein Überlauf`, !(await ueberlauf(p)));
    if (!zoom) {
      const kl = await p.evaluate(() => [...document.querySelectorAll("main .btn, main a.zurueck, main .chip, main summary")].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.trim().slice(0, 20), r.height]; }).filter(([, h]) => h < 44));
      ok("Detail: Bedienelemente ≥ 44 px hoch", kl.length === 0, JSON.stringify(kl));
    }
    await p.ctx.close();
  }
  const r = await seite({ hoehe: 844 });
  await r.addInitScript(() => localStorage.setItem("fit.bewegung", "1"));
  await liste(r); await detail(r, "liegestuetz");
  ok("Reduzierte Bewegung: Detail ohne laufende Animation", (await r.evaluate(() => window.FitFig.Player.active.filter((x) => x.playing).length)) === 0);
  await r.ctx.close();
}

// ------------------------------------------------------------------ Screens
async function screens() {
  for (const dunkel of [false, true]) {
    const th = dunkel ? "dunkel" : "hell";
    const f = (n) => join(shots, `${n}_${th}.png`);
    let p = await seite({ dunkel });
    await liste(p); await p.screenshot({ path: f("01_liste") });
    await p.fill("#uebungen-suche", "sqaut"); await p.waitForTimeout(400); await p.screenshot({ path: f("02_suche_sqaut") });
    await p.fill("#uebungen-suche", ""); await p.waitForTimeout(300);
    await p.click('[data-aktion="filter"]'); await p.waitForSelector("dialog.sheet[open]"); await p.waitForTimeout(300); await p.screenshot({ path: f("03_filter") });
    await p.evaluate(() => document.querySelector("dialog.sheet .sheet-inhalt").scrollTo(0, 560)); await p.waitForTimeout(100); await p.screenshot({ path: f("03b_filter_muskel") });
    await p.click('[data-aktion="equipment"]'); await p.waitForSelector('dialog.sheet[open] [data-gruppe="haushalt"]'); await p.waitForTimeout(300); await p.screenshot({ path: f("04_geraete") });
    await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    await p.click('.schnellfilter .chip:has-text("Mit Clips")'); await p.waitForTimeout(900); await p.screenshot({ path: f("05_liste_mit_clips") });
    await p.click('.schnellfilter .chip:has-text("Mit Clips")');
    await detail(p, "liegestuetz"); await p.screenshot({ path: f("06_detail") });
    await p.evaluate(() => document.querySelector("main.inhalt").scrollTo(0, 900)); await p.waitForTimeout(150); await p.screenshot({ path: f("07_detail_beschreibung_equipment") });
    await p.evaluate(() => (() => { const m = document.querySelector("main.inhalt"); const z = document.getElementById("ersatz"); m.scrollTop += z.getBoundingClientRect().top - m.getBoundingClientRect().top - 8; })()); await p.waitForTimeout(150); await p.screenshot({ path: f("08_detail_ersatz") });
    await detail(p, "klimmzug"); await p.screenshot({ path: f("09_detail_ohne_animation") });
    await p.ctx.close();

    p = await seite({ dunkel });
    await liste(p); await seed(p, BEISPIEL); await p.waitForTimeout(500);
    await p.screenshot({ path: f("10_liste_beschwerden") });
    await p.click('[data-aktion="ausgeblendet-zeigen"]'); await p.click('.schnellfilter .chip:has-text("Was ich habe")'); await p.fill("#uebungen-suche", "beinpresse"); await p.waitForTimeout(400);
    await p.screenshot({ path: f("11_liste_ausgeblendet_mit_grund") });
    await detail(p, "liegestuetz"); await p.click('[data-aktion="so-gehts"]'); await p.waitForTimeout(150); await p.screenshot({ path: f("12_detail_vorsicht_sogehts") });
    await p.click('[data-aktion="anpassung-nutzen"]'); await p.waitForTimeout(500); await p.screenshot({ path: f("13_detail_anpassung_genutzt") });
    await p.evaluate(() => (() => { const m = document.querySelector("main.inhalt"); const z = document.getElementById("ersatz"); m.scrollTop += z.getBoundingClientRect().top - m.getBoundingClientRect().top - 8; })()); await p.waitForTimeout(150); await p.screenshot({ path: f("14_detail_ersatz_beschwerden") });
    await detail(p, "beinpresse"); await p.screenshot({ path: f("15_detail_nicht_empfohlen") });
    await p.evaluate(() => window.__fit.store.einfuegen("beschwerden", { condition_id: "gibt-es-nicht-mehr", seite: "beide", antworten: {}, aktiv: true })); await p.waitForTimeout(300);
    await liste(p); await p.screenshot({ path: f("16_liste_unbekannte_beschwerde") });
    await p.ctx.close();

    p = await seite({ dunkel, hoehe: 1500 });
    await liste(p);
    await p.evaluate(() => {
      const s = window.__fit.store;
      const wo = (datum, kg, zeit) => { const w = s.einfuegen("workouts", { gestartet_am: zeit, datum, zeitzone: "Europe/Berlin", status: "beendet" }); const wu = s.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "kh-bankdruecken", position: "a0" }); kg.forEach((k, i) => s.einfuegen("saetze", { workout_uebung_id: wu, workout_id: w, position: "a" + i, satz_typ: "arbeit", tracking: "gewicht_wdh", gewicht_kg: k, wdh: 8, erledigt: true, erledigt_am: zeit + i * 120000 })); };
      wo("2026-11-20", [20, 20], Date.parse("2026-11-20T18:00:00Z")); wo("2026-12-02", [22, 24], Date.parse("2026-12-02T18:00:00Z"));
    });
    await detail(p, "kh-bankdruecken"); await p.evaluate(() => (() => { const m = document.querySelector("main.inhalt"); const z = document.querySelector('[data-abschnitt="verlauf"]'); m.scrollTop += z.getBoundingClientRect().top - m.getBoundingClientRect().top - 8; })()); await p.waitForTimeout(150); await p.screenshot({ path: f("17_detail_verlauf") });
    await p.ctx.close();
  }
  ok("Screens geschrieben", true, shots);
}

const teile = (process.env.TEILE ?? "liste,filter,equipment,detail,beschwerden,verlauf,layout,screens").split(",");
const lauf = { liste: listeUndSuche, filter: filterTests, equipment: equipmentTests, detail: detailTests, beschwerden: beschwerdenTests, verlauf: verlaufTests, layout: layoutTests, screens };
for (const t of teile) { console.log(`\n== ${t}`); try { await lauf[t](); } catch (e) { ok(`${t}: Abbruch`, false, String(e).split("\n")[0]); } }
console.log(`\n${log.length - bad} OK, ${bad} FEHL`);
if (ausgabe) writeFileSync(ausgabe, log.join("\n") + `\n\n${log.length - bad} OK, ${bad} FEHL\n`);
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
