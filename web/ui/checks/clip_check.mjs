// WP9-Prüfung: Screens (390 px hell/dunkel) + automatisierter Überlappungs-/Größentest + Verhaltenstests der Clip-Bühne.
// Aufruf: node checks/clip_check.mjs <dist-ordner mit content/> <screens-ordner> [ergebnis.txt]
// (dist: `node scripts/esbuild-lokal.mjs <ordner>` + Kopie von dist/content nach <ordner>/content)
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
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
const manifest = JSON.parse(readFileSync(join(dist, "content/manifest.json"), "utf8"));
const katalog = JSON.parse(readFileSync(join(dist, "content/katalog.json"), "utf8"));
const IDS = manifest.posen_verfuegbar;
const OHNE = "klimmzug", DEHN_OHNE = "katze-kuh";
const browser = await pw.chromium.launch();
async function seite(opts = {}) {
  const { dunkel = false, reduziert = false, breite = 390, hoehe = 1700, coaching = false } = opts;
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, deviceScaleFactor: 2, hasTouch: breite < 600, isMobile: breite < 600, locale: "de-DE", colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage(); page.fehler = [];
  await page.addInitScript(([d, r, c]) => { localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); if (r) localStorage.setItem("fit.bewegung", "1"); if (c) localStorage.setItem("fit.coaching", "1"); }, [dunkel, reduziert, coaching]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.ctx = ctx; return page;
}
const gehe = async (page, hash) => { await page.goto(`${BASE}#${hash}`); await page.waitForSelector("[data-bereit]", { timeout: 20000 }); await page.waitForTimeout(250); };
const schritte = (page, n) => page.evaluate((n) => { const b = document.querySelector('.clip-detail button[aria-label="Phase vor"]'); for (let i = 0; i < n; i++) b.click(); }, n);
const aktivePlayer = (page) => page.evaluate(() => window.FitFig.Player.active.filter((p) => p.playing).length);

// ------------------------------------------------------------------ Screens
async function screens() {
  for (const dunkel of [false, true]) {
    const th = dunkel ? "dunkel" : "hell";
    const p = await seite({ dunkel });
    const f = (n) => join(shots, `${n}_${th}.png`);
    await gehe(p, "/dev/clip/beinpresse/f:knie-innen"); await schritte(p, 1); await p.waitForTimeout(150); await p.screenshot({ path: f("01_beinpresse_fehler") });
    await gehe(p, "/dev/clip/liegestuetz/f:ellbogen-90"); await schritte(p, 1); await p.waitForTimeout(150); await p.screenshot({ path: f("02_liegestuetz_ellbogen-90") });
    await gehe(p, `/dev/clip/${OHNE}`); await p.screenshot({ path: f("03_ohne_animation_detail") });
    await gehe(p, "/dev/clip/quadrizeps-dehnung-stehend"); await p.screenshot({ path: f("04_dehnuebung_detail") });
    await gehe(p, `/dev/clipliste/beinpresse,liegestuetz,quadrizeps-dehnung-stehend,${OHNE},${DEHN_OHNE}`); await p.screenshot({ path: f("05_liste_b") });
    await gehe(p, "/dev/clipkarte/latzug-breit"); await p.screenshot({ path: f("06_karte_a"), clip: { x: 0, y: 0, width: 390, height: 900 } });
    await gehe(p, "/dev/clip/beinpresse/a:rom-90"); await schritte(p, 1); await p.waitForTimeout(150); await p.screenshot({ path: f("07_beinpresse_anpassung") });
    await p.ctx.close();
    const r = await seite({ dunkel, reduziert: true });
    await gehe(r, "/dev/clip/beinpresse/f:knie-innen"); await r.screenshot({ path: f("08_reduziert_detail_fehler") });
    await gehe(r, "/dev/clipliste/beinpresse,liegestuetz"); await r.evaluate(() => document.querySelector(".clip-haupt").click()); await r.waitForTimeout(200); await r.screenshot({ path: f("09_reduziert_liste") });
    await r.ctx.close();
  }
  ok("Screens geschrieben", true, shots);
}

// ------------------------------------------------------------------ Überlappung / Größe
const inter = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 0.5 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 0.5;
async function messeDetail(p, id) {
  return p.evaluate((id) => {
    const felder = [...document.querySelectorAll(".clip-dbl .clip-feld")].filter((f) => !f.hidden && f.getBoundingClientRect().width > 0);
    const dbl = document.querySelector(".clip-dbl").getBoundingClientRect();
    const rects = felder.map((f) => { const r = f.getBoundingClientRect(); return { vi: +f.dataset.vi, ansicht: f.dataset.ansicht, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width }; });
    const innen = felder.map((f) => { const s = f.querySelector("svg").getBoundingClientRect(), a = f.getBoundingClientRect(); return s.left >= a.left - 1 && s.top >= a.top - 1 && s.right <= a.right + 1 && s.bottom <= a.bottom + 1; });
    const figs = felder.map((f, i) => { const s = f.querySelector("svg"), bb = s.getBoundingClientRect(), vb = s.viewBox.baseVal; const sc = Math.min(bb.width / vb.width, bb.height / vb.height); const marker = [...s.querySelectorAll("circle[stroke-dasharray]")].map((c) => 2 * +c.getAttribute("r") * sc); return { ansicht: f.dataset.ansicht, figW: vb.width * sc / dbl.width, marker }; });
    return { modus: document.querySelector(".clip-dbl").dataset.modus, rects, innen, figs, ueberlauf: document.querySelector("main.inhalt").scrollWidth > document.querySelector("main.inhalt").clientWidth + 1 };
  }, id);
}
async function ueberlappung() {
  for (const breite of [390, 1080]) {
    const p = await seite({ breite, hoehe: 1500 });
    let n = 0;
    for (const id of IDS) {
      await gehe(p, `/dev/clip/${id}`);
      const pose = JSON.parse(readFileSync(join(dist, `content/posen/${id}.json`), "utf8"));
      const varianten = [["Basis", null], ...pose.fehler.map((f) => ["Fehler " + f.id, f]), ...pose.anpassungen.map((a) => ["Anpassung " + a.id, null])];
      for (const [name, f] of varianten) {
        const sel = name.startsWith("Fehler") ? `[data-variante="fehler:${f.id}"]` : name.startsWith("Anp") ? `[data-variante="anpassung:${name.slice(10)}"]` : null;
        if (sel) await p.click(sel); await p.waitForTimeout(40);
        // alle Phasen durchgehen (Marker erscheint nur in seinen Keyframes)
        const nk = await p.evaluate(() => document.querySelectorAll(".clip-marke").length);
        let dMin = Infinity, markerGesehen = false, anteilMin = 1;
        for (let k = 0; k < Math.max(nk, 1); k++) {
          const m = await messeDetail(p, id); n++;
          for (let i = 0; i < m.rects.length; i++) for (let j = i + 1; j < m.rects.length; j++) if (inter(m.rects[i], m.rects[j])) ok(`${breite}px ${id} ${name}: Bühnenfelder ${i}/${j} überlappen nicht`, false);
          m.innen.forEach((x, i) => { if (!x) ok(`${breite}px ${id} ${name}: Zeichnung ${i} liegt in der Bühne`, false); });
          if (m.ueberlauf) ok(`${breite}px ${id} ${name}: kein Seitenüberlauf`, false);
          if (f) { const mv = f.marker.views ?? pose.views.map((v) => v.id); m.figs.filter((x) => mv.includes(x.ansicht)).forEach((x) => { anteilMin = Math.min(anteilMin, x.figW); x.marker.forEach((d) => { markerGesehen = true; dMin = Math.min(dMin, d); }); }); }
          await p.evaluate(() => document.querySelector('.clip-detail button[aria-label="Phase vor"]').click()); await p.waitForTimeout(30);
        }
        if (f) {
          const marker = breite === 390;
          ok(`${breite}px ${id} ${name}: Marker-Ansicht ≥ 45 % Bühnenbreite`, anteilMin >= 0.45 - 0.005, `${(anteilMin * 100).toFixed(0)} %`);
          ok(`${breite}px ${id} ${name}: Marker sichtbar und ≥ 24 px`, markerGesehen && dMin >= 24 - 0.3, markerGesehen ? `${dMin.toFixed(1)} px` : "nie sichtbar");
        }
        if (sel) await p.click(sel);
      }
    }
    // Einzelansichten
    await gehe(p, "/dev/clip/beinpresse/f:knie-innen");
    for (const nr of ["1", "2"]) { await p.click(`.segment-opt:nth-child(${+nr + 1})`); const m = await messeDetail(p); ok(`${breite}px Umschalter Ansicht ${nr}: genau ein Feld, im Rahmen`, m.rects.length === 1 && m.innen.every(Boolean) && !m.ueberlauf, m.modus); }
    await p.click(".segment-opt:nth-child(1)");
    // Liste B
    await gehe(p, `/dev/clipliste/${IDS.join(",")},${OHNE},${DEHN_OHNE}`);
    const l = await p.evaluate(() => [...document.querySelectorAll(".clip-b")].map((k) => { const q = (s) => k.querySelector(s)?.getBoundingClientRect(); const h = q(".clip-haupt"), z = q(".clip-zweit"), i = q(".clip-b-info"), sp = q(".clip-b-spalte"); const kr = k.getBoundingClientRect(); return { id: k.dataset.uebung, h, z, i, sp, kr: { left: kr.left, right: kr.right }, ohne: !h, folgt: !!k.querySelector(".clip-folgt") }; }));
    const ol = (a, c) => a && c && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 0.5 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 0.5;
    let lOk = true, ratioMax = 0;
    for (const k of l) { if (k.ohne) { if (!k.folgt) { lOk = false; log.push(`FEHL Liste ${k.id}: kein Platzhalter`); } continue; } if (ol(k.h, k.z) || ol(k.h, k.i) || ol(k.z, k.i)) { lOk = false; log.push(`FEHL ${breite}px Liste ${k.id}: Überlappung`); } const r = k.z.width / k.sp.width; ratioMax = Math.max(ratioMax, Math.abs(r - 0.68)); if (k.h.right > k.kr.right + 1) lOk = false; }
    ok(`${breite}px Liste B: ${l.length} Karten, Haupt/Zweit/Info überlappen nicht, zweites Feld 68 % der Spalte (Abw. ${ratioMax.toFixed(3)})`, lOk && ratioMax < 0.01, `Haupt ${l[0].h.width.toFixed(0)}x${l[0].h.height.toFixed(0)} px, zweites ${l[0].z.width.toFixed(0)}x${l[0].z.height.toFixed(0)} px`);
    // Tausch
    await p.evaluate(() => document.querySelectorAll(".clip-zweit").forEach((s) => s.click()));
    const l2 = await p.evaluate(() => [...document.querySelectorAll(".clip-b")].filter((k) => k.querySelector(".clip-haupt")).every((k) => { const a = k.querySelector(".clip-haupt").getBoundingClientRect(), b = k.querySelector(".clip-zweit").getBoundingClientRect(); return !(Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) && k.querySelector(".clip-haupt svg") && k.querySelector(".clip-zweit svg"); }));
    ok(`${breite}px Liste B nach Tausch: keine Überlappung`, l2);
    // Karte A
    await gehe(p, "/dev/clipkarte/latzug-breit"); const m = await messeDetail(p); ok(`${breite}px Karte A: Felder überlappen nicht (${m.modus})`, m.rects.length === 2 && !inter(m.rects[0], m.rects[1]) && m.innen.every(Boolean));
    ok(`${breite}px keine Konsolenfehler`, p.fehler.length === 0, p.fehler.slice(0, 2).join(" | "));
    log.push(`(${n} Detail-Messungen bei ${breite} px)`);
    await p.ctx.close();
  }
}

// ------------------------------------------------------------------ Verhalten
async function verhalten() {
  const p = await seite({ hoehe: 700 });
  await gehe(p, `/dev/clipliste/beinpresse,liegestuetz,latzug-breit,${OHNE}`);
  await p.waitForTimeout(800);
  ok("Liste: nichts läuft von selbst", (await aktivePlayer(p)) === 0);
  await p.click(".clip-b:nth-child(1) .clip-haupt"); await p.waitForTimeout(300);
  ok("Liste: Antippen startet die Animation", (await aktivePlayer(p)) === 1);
  await p.click(".clip-b:nth-child(2) .clip-haupt"); await p.waitForTimeout(300);
  ok("nur eine Animation gleichzeitig", (await aktivePlayer(p)) === 1);
  const wdh = await p.evaluate(() => document.querySelector(".clip-b:nth-child(2) .clip-wdh").textContent);
  ok("Wiederholungszähler sichtbar (x/3)", /^\d\/3$/.test(wdh), wdh);
  // Stopp nach 3 Wdh (reale Zeit)
  const dauer = await p.evaluate(() => { const pl = window.FitFig.Player.active.find((x) => x.playing); return pl.tl.total; });
  await p.waitForFunction(() => !window.FitFig.Player.active.some((x) => x.playing), null, { timeout: (dauer * 3 + 6) * 1000 });
  ok("Liste: Stopp nach 3 Wdh.", true, `Loop ${dauer.toFixed(1)} s`);
  // Herausscrollen
  await p.click(".clip-b:nth-child(1) .clip-haupt"); await p.waitForTimeout(300);
  await p.evaluate(() => { document.querySelector("main.inhalt").scrollTop = 99999; }); await p.waitForTimeout(500);
  ok("Stopp beim Herausscrollen", (await aktivePlayer(p)) === 0);
  // Tausch per Antippen des zweiten Felds
  await p.evaluate(() => (document.querySelector("main.inhalt").scrollTop = 0));
  const vor = await p.evaluate(() => document.querySelector(".clip-b .clip-haupt .clip-vtag").textContent);
  await p.click(".clip-b:nth-child(1) .clip-zweit"); const nach = await p.evaluate(() => document.querySelector(".clip-b .clip-haupt .clip-vtag").textContent);
  ok("Zweites Feld antippen tauscht die Ansichten", vor !== nach, `${vor} → ${nach}`);
  // Platzhalter
  const ohne = await p.evaluate(() => { const k = [...document.querySelectorAll(".clip-b")].find((x) => x.dataset.uebung === "klimmzug"); return { folgt: k.querySelector(".clip-folgt")?.textContent, leereBox: !!k.querySelector(".clip-haupt, .clip-zweit"), karte: !!k.querySelector(".muskelkarte svg") }; });
  ok("Ohne Animation: Muskelkarte + „Animation folgt“, kein leerer Kasten", ohne.folgt === "Animation folgt" && !ohne.leereBox && ohne.karte);
  ok("Liste: keine Konsolenfehler", p.fehler.length === 0, p.fehler.join(" | "));
  await p.ctx.close();

  // Detail
  const d = await seite({ hoehe: 1700, coaching: false });
  await gehe(d, "/dev/clip/beinpresse");
  ok("Detail: nichts läuft von selbst", (await aktivePlayer(d)) === 0);
  await d.click(".clip-play-knopf"); await d.waitForTimeout(300);
  ok("Detail: Play-Knopf startet, Beschriftung wechselt", (await aktivePlayer(d)) === 1 && (await d.textContent(".clip-play-knopf")).includes("Anhalten"));
  await d.click(".clip-play-knopf");
  // Phasen-Schritte
  const ph0 = await d.textContent(".clip-phase"); await schritte(d, 1); const ph1 = await d.textContent(".clip-phase");
  ok("Phasen-Schritt wechselt die Phase und pausiert", ph0 !== ph1 && (await aktivePlayer(d)) === 0, `${ph0.split(" ")[0]} → ${ph1.split(" ")[0]}`);
  // Regler
  await d.evaluate(() => { const r = document.querySelector(".clip-regler"); r.value = "0.2"; r.dispatchEvent(new Event("input", { bubbles: true })); });
  ok("Regler spult (Phasentext aktualisiert)", (await d.textContent(".clip-phase")).includes("0,2"), await d.textContent(".clip-phase"));
  // Wischen
  const box = await (await d.$(".clip-dbl")).boundingBox();
  const vorW = await d.textContent(".clip-phase");
  await d.mouse.move(box.x + 60, box.y + 40); await d.mouse.down(); await d.mouse.move(box.x + 200, box.y + 44, { steps: 6 }); await d.mouse.up();
  ok("Wischen über die Bühne spult", vorW !== (await d.textContent(".clip-phase")) && (await aktivePlayer(d)) === 0, `${vorW} → ${await d.textContent(".clip-phase")}`);
  // Zeitlupe
  async function tempo(wert) { await d.click(`.clip-tempo .segment-opt:nth-child(${wert})`); await d.evaluate(() => { const r = document.querySelector(".clip-regler"); r.value = "0"; r.dispatchEvent(new Event("input", { bubbles: true })); }); await d.click(".clip-play-knopf"); await d.waitForTimeout(1500); const v = +(await d.evaluate(() => document.querySelector(".clip-regler").value)); await d.click(".clip-play-knopf"); return v; }
  const v1 = await tempo(1), v4 = await tempo(3);
  ok("Zeitlupe ¼× läuft ~4× langsamer als 1×", v4 > 0.1 && v1 / v4 > 2.5 && v1 / v4 < 6, `1×: ${v1.toFixed(2)} s, ¼×: ${v4.toFixed(2)} s in 1,5 s`);
  await d.click(".clip-tempo .segment-opt:nth-child(1)");
  // Ansicht-Umschalter
  await d.click(".clip-kopf .segment-opt:nth-child(2)");
  ok("Umschalter: Ansicht 1 zeigt nur ein Feld", (await d.evaluate(() => [...document.querySelectorAll(".clip-feld")].filter((f) => !f.hidden).length)) === 1);
  await d.click(".clip-kopf .segment-opt:nth-child(1)");
  ok("Umschalter: Beide zeigt zwei Felder", (await d.evaluate(() => [...document.querySelectorAll(".clip-feld")].filter((f) => !f.hidden).length)) === 2);
  // Fehler / Anpassung
  await d.click(".clip-chip-fehler");
  ok("Fehler-Schalter: aktiv, Hinweis mit Titel, Rahmen", (await d.getAttribute(".clip-chip-fehler", "aria-pressed")) === "true" && !!(await d.$(".clip-box-fehler")) && (await d.evaluate(() => document.querySelector(".clip-dbl").classList.contains("clip-rahmen-fehler"))));
  await d.click(".clip-chip-anpassung");
  ok("Anpassung ersetzt Fehler (exklusiv)", !(await d.$(".clip-box-fehler")) && !!(await d.$(".clip-box-anpassung")) && (await d.getAttribute(".clip-chip-fehler", "aria-pressed")) === "false");
  await d.click(".clip-chip-anpassung");
  ok("Schalter aus → Basisspur", !(await d.$(".clip-box-anpassung")));
  // 60 s Stopp (Uhr vorspulen)
  await d.ctx.close();
  const c = await browser.newContext({ viewport: { width: 390, height: 1700 }, locale: "de-DE", hasTouch: true });
  const cp = await c.newPage(); await cp.clock.install(); await cp.goto(`${BASE}#/dev/clip/beinpresse`); await cp.waitForSelector("[data-bereit]");
  await cp.click(".clip-play-knopf"); await cp.clock.runFor(2000);
  const l1 = await aktivePlayer(cp); await cp.clock.runFor(57000); const l2 = await aktivePlayer(cp); await cp.clock.runFor(2500); const l3 = await aktivePlayer(cp);
  ok("Detail: Stopp nach 60 s", l1 === 1 && l2 === 1 && l3 === 0, `nach 2 s ${l1}, 59 s ${l2}, 61,5 s ${l3}`);
  await c.close();
  // Coaching
  const k = await seite({ hoehe: 1700 });
  await gehe(k, "/dev/clip/beinpresse"); await k.click(".clip-coaching");
  ok("Coaching-Schalter speichert Einstellung", (await k.evaluate(() => localStorage.getItem("fit.coaching"))) === "1");
  await k.click(".clip-play-knopf"); await k.waitForTimeout(600);
  const cue = await k.textContent(".clip-caption"); ok("Coaching: Cue-Text erscheint beim Abspielen", cue.trim().length > 3, cue.trim());
  await k.click(".clip-play-knopf"); await k.ctx.close();

  // Reduziert
  const r = await seite({ reduziert: true, hoehe: 1700 });
  await gehe(r, "/dev/clip/beinpresse/f:knie-innen");
  const red = await r.evaluate(() => ({ buehne: document.querySelector(".clip-dbl").hidden, figuren: document.querySelectorAll(".clip-streifen-feld").length, spiel: document.querySelector(".clip-spielbereich").hidden, fehlerMarker: [...document.querySelectorAll(".clip-streifen-feld svg circle[stroke-dasharray]")].length }));
  ok("Bewegung reduziert: Phasenstreifen statt Bühne, keine Wiedergabe-Steuerung", red.buehne && red.spiel && red.figuren === 4, JSON.stringify(red));
  ok("Bewegung reduziert: Fehlermarker im Streifen", red.fehlerMarker >= 1);
  await r.click(".clip-chip-anpassung"); ok("Reduziert: Anpassung schaltet den Streifen um (keine Fehlerbox)", !(await r.$(".clip-box-fehler")));
  const mm = await r.evaluate(() => [...document.querySelectorAll(".clip-streifen-feld svg circle[stroke-dasharray]")].length); log.push(`(Anpassungsspur: ${mm} Fehlerkreise)`);
  ok("Reduziert: nichts läuft", (await aktivePlayer(r)) === 0);
  // Liste reduziert: Tippen zeigt Streifen, startet nichts
  await gehe(r, "/dev/clipliste/beinpresse"); await r.click(".clip-haupt");
  ok("Reduziert/Liste: Antippen zeigt Phasenstreifen, startet nichts", (await r.evaluate(() => document.querySelectorAll(".clip-streifen-feld").length)) >= 4 && (await aktivePlayer(r)) === 0);
  // Live-Umschalten
  await r.evaluate(() => { delete document.documentElement.dataset.bewegung; }); await r.waitForTimeout(200);
  ok("Live-Umschalten auf Animation: Streifen weg, Bühne da", (await r.evaluate(() => !document.querySelector(".clip-streifen-feld") && !document.querySelector(".clip-haupt").hidden)));
  ok("Reduziert: keine Konsolenfehler", r.fehler.length === 0, r.fehler.join(" | "));
  await r.ctx.close();
}

// ------------------------------------------------------------------ Muskelkarte
async function muskelkarte() {
  const p = await seite({ hoehe: 1700 });
  // Dehnung
  await gehe(p, "/dev/clip/quadrizeps-dehnung-stehend");
  const dz = await p.evaluate(() => { const k = document.querySelector(".muskelkarte"); const svg = k.querySelector("svg"); const pat = svg.querySelector("pattern"); const fills = [...svg.querySelectorAll("[data-m]")].map((e) => e.getAttribute("fill")); const doc = [...document.querySelectorAll("pattern")].map((x) => x.id); return { patId: pat?.id, fillsMuster: fills.filter((f) => f && f.startsWith("url(#ffDehnung")).length, fillsVoll43: fills.filter((f) => f === "#43A047").length, rot: fills.filter((f) => f === "#E53935").length, blau: fills.filter((f) => f === "#1E88E5").length, idsUnique: new Set(doc).size === doc.length, gruppen: [...k.querySelectorAll(".muskel-gruppe")].map((x) => x.textContent), punkt: [...k.querySelectorAll('[data-rolle="gedehnt"] .muskel-punkt')].map((x) => getComputedStyle(x).backgroundImage.includes("repeating-linear-gradient")), blauPunkt: [...k.querySelectorAll('[data-rolle="beteiligt"] .muskel-punkt')].map((x) => getComputedStyle(x).backgroundColor) }; });
  ok("Dehnung: Karte füllt gedehnte Muskeln nur mit Schraffur-Muster (nie Volltonfarbe #43A047)", dz.fillsMuster >= 1 && dz.fillsVoll43 === 0 && dz.rot === 0 && dz.blau === 0, JSON.stringify({ muster: dz.fillsMuster, blau: dz.blau }));
  ok("Dehnung: Legende (Gruppe Gedehnt, auch mitgedehnte Nebenmuskeln) mit schraffiertem Farbpunkt", dz.gruppen.join() === "Gedehnt" && dz.punkt.length >= 2 && dz.punkt.length >= 1 && dz.punkt.every(Boolean), dz.gruppen.join());
  const aufl = async () => p.evaluate(() => { const refs = new Set([...document.querySelectorAll("[fill^='url(#']")].map((e) => /url\(#([^)]+)\)/.exec(e.getAttribute("fill"))[1])); const bad = []; refs.forEach((id) => { let el = document.getElementById(id); for (let n = el; n; n = n.parentElement) if (getComputedStyle(n).display === "none") { bad.push(id); break; } if (!el) bad.push(id + "?"); }); return { n: refs.size, bad }; });
  const a1 = await aufl(); ok("Schraffur-Muster werden aufgelöst (erstes Element je ID nicht in display:none)", a1.n >= 1 && a1.bad.length === 0, `${a1.n} Muster, ${a1.bad.join()}`);
  await p.click(".clip-kopf .segment-opt:nth-child(3)"); await p.waitForTimeout(150);
  const a2 = await aufl(); ok("… auch bei ausgeblendeter Ansicht 1 (Umschalter Ansicht 2)", a2.n >= 1 && a2.bad.length === 0, `${a2.n} Muster, ${a2.bad.join()}`);
  const sicht = await p.evaluate(() => { const f = [...document.querySelectorAll(".clip-feld")].find((x) => !x.hidden); return f.querySelectorAll(".ff-mp").length; });
  ok("… Schraffur der sichtbaren Ansicht ist gezeichnet", sicht >= 1, `${sicht} Muskelflächen`);
  await p.screenshot({ path: join(shots, "10_dehnung_ansicht2.png") });
  // Dehnung mit arbeitendem Nebenmuskel: der bleibt blau unter „Beteiligt“
  await gehe(p, "/dev/clip/herabschauender-hund");
  const mix = await p.evaluate(() => { const k = document.querySelector(".muskelkarte"); return { blau: [...k.querySelectorAll("svg [data-m]")].filter((e) => e.getAttribute("fill") === "#1E88E5").length, gruppen: [...k.querySelectorAll(".muskel-gruppe")].map((x) => x.textContent) }; });
  ok("Dehnung: arbeitende Nebenmuskeln bleiben blau unter „Beteiligt“", mix.blau >= 1 && mix.gruppen.join() === "Gedehnt,Beteiligt", JSON.stringify(mix));
  // Kraft + tiefe Flächen
  await gehe(p, "/dev/clip/liegestuetz");
  const kz = await p.evaluate(() => { const svg = document.querySelector(".muskelkarte svg"); const tief = [...svg.querySelectorAll("[data-tief]")]; return { tiefSichtbar: tief.filter((e) => e.getAttribute("visibility") === "visible").length, tiefGesamt: tief.length, rot: [...svg.querySelectorAll("[data-m]")].filter((e) => e.getAttribute("fill") === "#E53935").length, blau: [...svg.querySelectorAll("[data-m]")].filter((e) => e.getAttribute("fill") === "#1E88E5").length, seiten: [...document.querySelectorAll(".muskel-seiten span")].map((x) => x.textContent), alt: svg.getAttribute("aria-label") }; });
  ok("Kraft: Haupt #E53935 und Neben #1E88E5 gesetzt, tiefe Flächen unsichtbar, beide Seiten beschriftet", kz.rot >= 1 && kz.blau >= 1 && kz.tiefSichtbar === 0 && kz.tiefGesamt > 0 && kz.seiten.join() === "Vorne,Hinten", `rot ${kz.rot}, blau ${kz.blau}, tief ${kz.tiefSichtbar}/${kz.tiefGesamt}`);
  // Übung mit tiefem Muskel: gestrichelt, sichtbar, "(tief)" in Legende
  const muskeln = JSON.parse(readFileSync(join(dist, "content/muskeln.json"), "utf8"));
  const svgText = readFileSync(join(dist, "content/muskelkarte.svg"), "utf8");
  const tiefIds = new Set([...svgText.matchAll(/<[a-z]+\s[^>]*data-tief="1"[^>]*>/g)].map((m) => /data-m="([^"]+)"/.exec(m[0])?.[1]));
  const mitTief = Object.keys(muskeln).find((id) => [...muskeln[id].primary, ...muskeln[id].secondary].some((x) => tiefIds.has(x)));
  await gehe(p, `/dev/clipliste/${mitTief}`);
  const tz = await p.evaluate(() => { const svg = document.querySelector(".muskelkarte svg"); const v = [...svg.querySelectorAll('[data-tief][visibility="visible"]')]; return { n: v.length, gestrichelt: v.every((e) => e.getAttribute("stroke-dasharray")), legende: [...document.querySelectorAll(".muskel-eintrag")].map((e) => e.textContent) }; });
  ok(`Tiefer Muskel aktiv (${mitTief}): Fläche sichtbar + gestrichelt, Legende „(tief)“`, tz.n >= 1 && tz.gestrichelt && tz.legende.some((x) => x.includes("(tief)")), tz.legende.join("; "));
  // tiefe Dehnung (falls vorhanden)
  const dehnTief = Object.keys(muskeln).find((id) => muskeln[id].art === "dehnung" && muskeln[id].primary.some((x) => tiefIds.has(x)));
  if (dehnTief) { await gehe(p, `/dev/clipliste/${dehnTief}`); const dt = await p.evaluate(() => [...document.querySelectorAll('.muskelkarte [data-tief][visibility="visible"]')].map((e) => e.getAttribute("fill"))); ok(`Tiefe Dehnung (${dehnTief}): Schraffur-Muster`, dt.length && dt.every((f) => f.startsWith("url(#ffDehnung")), dt.join()); }
  ok("Muskelkarte: keine Konsolenfehler", p.fehler.length === 0, p.fehler.join(" | "));
  await p.ctx.close();
}

const teile = (process.env.TEILE ?? "screens,ueberlappung,verhalten,muskelkarte").split(",");
if (teile.includes("screens")) await screens();
if (teile.includes("ueberlappung")) await ueberlappung();
if (teile.includes("verhalten")) await verhalten();
if (teile.includes("muskelkarte")) await muskelkarte();
await browser.close(); server.close();
const fazit = bad ? `ERGEBNIS: ${bad} Fehler` : "ERGEBNIS: alles ok";
console.log(fazit); log.push(fazit);
if (ausgabe) writeFileSync(ausgabe, log.join("\n") + "\n");
process.exit(bad ? 1 : 0);
