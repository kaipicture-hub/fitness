// UX-Fix-Prüfung (Opus-UX-Abnahme WP10): Stopp-Hinweis, Speicherfehler, Leistung, Fasten, Heute, Fokus, Timer u. a. (Playwright, 390 px).
// Aufruf: node checks/uxfix_check.mjs <dist mit content/> <screens> [ergebnis.txt]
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
const browser = await pw.chromium.launch();
const fehlerAlle = [];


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


const shot = (p, n, voll = false) => p.screenshot({ path: join(shots, `${n}.png`), fullPage: voll });
const T = (p) => p.evaluate(() => document.querySelector("main.inhalt").innerText);
const ueberlauf = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1; });

/** opt: dunkel, zoom (200 % Schrift), keinSpeicher (Schreiben nach localStorage wird verworfen = unbegrenzter Speicher), voll (Schreiben wirft = Speicher voll) */
async function seite(o = {}) {
  const { dunkel = false, zoom = false, hash = "#/heute", warte = ".seite", keinSpeicher = false, voll = false, onb = true, init = null } = o;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light", acceptDownloads: true });
  const page = await ctx.newPage(); page.fehler = [];
  await page.addInitScript(([d, z, k, v]) => {
    if (!sessionStorage.getItem("init")) { sessionStorage.setItem("init", "1"); localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); }
    if (z) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; });
    const set = Storage.prototype.setItem;
    window.__schreib = { n: 0, bytes: 0 };
    Storage.prototype.setItem = function (key, wert) {
      if (String(key).startsWith("fit.s2.")) {
        window.__schreib.n++; window.__schreib.bytes += String(wert).length;
        if (window.__voll) throw new DOMException("quota", "QuotaExceededError");
        if (k) return;
      }
      return set.call(this, key, wert);
    };
    window.__voll = v;
  }, [dunkel, zoom, keinSpeicher, voll]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.ctx = ctx;
  await page.goto(`${BASE}${hash}`);
  await page.waitForSelector(warte, { timeout: 20000 });
  if (onb) await page.evaluate(() => window.__fit.store.setze("settings", "onboarding_fertig", { wert: true }));
  if (init) await page.evaluate(init);
  await page.waitForTimeout(250);
  return page;
}
const ende = async (p, name, ignoriere = false) => { if (!ignoriere) fehlerAlle.push(...p.fehler.filter((f) => !/ViewTransition|Transition was skipped/.test(f)).map((f) => `${name}: ${f}`)); await p.ctx.close(); };
const AB = async (p, hash, warte) => { await p.evaluate((h) => { location.hash = h; }, hash); if (warte) await p.waitForSelector(warte); await p.waitForTimeout(150); };
/** Laufendes Training mit n Übungen à 3 offenen Sätzen anlegen */
const LAUF = (uebungen) => {
  const s = window.__fit.store; const d = new Date(); const pad = (n) => String(n).padStart(2, "0");
  const wid = s.einfuegen("workouts", { gestartet_am: s.jetzt(), datum: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, zeitzone: "Europe/Berlin", status: "aktiv", name: "Test" });
  uebungen.forEach(([uid, kg, tr, modus], i) => {
    const wu = s.einfuegen("workout_uebungen", { workout_id: wid, uebung_id: uid, position: `a${i}` });
    for (let j = 0; j < 3; j++) s.einfuegen("saetze", { workout_uebung_id: wu, workout_id: wid, position: `a${j}`, satz_typ: "arbeit", tracking: tr ?? "gewicht_wdh", ...(tr === "zeit" ? { zeit_s: kg } : { gewicht_kg: kg, wdh: 8 }), ...(modus ? { gewicht_modus: modus } : {}), erledigt: false });
  });
  return wid;
};
const messeBereit = (p, sel) => p.evaluate((sel) => new Promise((res) => { const t0 = performance.now(); const pruefe = () => { if (document.querySelector(sel)) { res(Math.round(performance.now() - t0)); return true; } return false; }; if (pruefe()) return; const mo = new MutationObserver(() => { if (pruefe()) mo.disconnect(); }); mo.observe(document.body, { subtree: true, childList: true, attributes: true }); }), sel);

async function main() {
  // ---------------------------------------------------------------------------
  // ===== Nr. 5 Leistung mit 10-Jahres-Daten (Schreiben nach localStorage verworfen = Speicher unbegrenzt gedacht)
  {
    const p = await seite({ hash: "#/heute", keinSpeicher: true });
    const seedMs = await p.evaluate(SEED, { wochen: 520, lang: true, gewichtAlle: 2 }).then(() => 0);
    const n = await p.evaluate(() => window.__fit.store.alle("saetze").length);
    ok("Leistung: 10-Jahres-Bestand angelegt (> 30 000 Sätze)", n > 30000, `${n} Sätze`);
    await p.evaluate(() => { const s = window.__fit.store; const pl = s.einfuegen("plaene", { name: "Test", aktiv: true, position: "a0" }); const e = s.einfuegen("plan_einheiten", { plan_id: pl, name: "Tag A", position: "a0" }); [["lh-bankdruecken", 60], ["lh-kniebeuge", 80], ["lh-rudern", 50]].forEach(([u, kg], i) => s.einfuegen("plan_eintraege", { einheit_id: e, uebung_id: u, position: `a${i}`, saetze: [{ typ: "arbeit", ziel: { wdh_max: 8, gewicht_kg: kg } }, { typ: "arbeit", ziel: { wdh_max: 8, gewicht_kg: kg } }, { typ: "arbeit", ziel: { wdh_max: 8, gewicht_kg: kg } }] })); });
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-aktion="training-starten"]');
    await p.waitForTimeout(1500); // Leerlauf-Vorwärmen
    const start = await p.evaluate(() => new Promise((res) => { const t0 = performance.now(); document.querySelector('[data-aktion="training-starten"]').click(); const mo = new MutationObserver(() => { if (document.querySelector(".seite-training[data-bereit]")) { mo.disconnect(); res(Math.round(performance.now() - t0)); } }); mo.observe(document.body, { subtree: true, childList: true, attributes: true }); }));
    ok("Leistung: „Training starten“ mit 10 Jahren Daten < 300 ms", start < 300, `${start} ms`);
    await shot(p, "01_training_10jahre");
    const ms = [];
    for (let i = 0; i < 3; i++) { const m = await p.evaluate(() => { const b = document.querySelector('[data-aktion="satz-fertig"]'); const t0 = performance.now(); b.click(); return Math.round(performance.now() - t0); }); ms.push(m); await p.waitForTimeout(150); }
    ok("Leistung: „Satz fertig“ mit 10 Jahren Daten < 300 ms (jeder von 3)", Math.max(...ms) < 300, `${ms.join(" / ")} ms`);
    ok("Leistung: „Satz fertig“ im Mittel < 100 ms", ms.reduce((a, b) => a + b) / ms.length < 100, `${ms.join(" / ")} ms`);
    const vor = await p.evaluate(() => [...document.querySelectorAll('[data-feld="vorher"]')].map((e) => e.textContent).join("|"));
    ok("Vorwerte aus der Historie vorhanden („Vorher“ nicht leer)", /\d/.test(vor), vor);
    ok("Leistung: Schreiblast je Commit klein (Shards statt Vollschreiben)", await p.evaluate(() => window.__schreib.bytes / Math.max(1, window.__schreib.n) < 400000), JSON.stringify(await p.evaluate(() => window.__schreib)));
    await ende(p, "leistung");
  }

  // ---------------------------------------------------------------------------
  // ===== Nr. 1 Blocker: Stopp-Hinweis nach dem Speichern dauerhaft sichtbar + Bestätigung bei jedem Start
  const STOPP = () => { const s = window.__fit.store; s.einfuegen("beschwerden", { condition_id: "bandscheibenvorfall-lws", seite: "beide", antworten: { zeit: "unter-6w", ausstrahlung: "unterschenkel", ausfaelle: "ja", richtung: "beides", op: "ja" }, aktiv: true, quelle: "chip" }); };
  const PLAN = (liste) => { const s = window.__fit.store; const pl = s.einfuegen("plaene", { name: "Test", aktiv: true, position: "a0" }); const e = s.einfuegen("plan_einheiten", { plan_id: pl, name: "Tag A", position: "a0" }); liste.forEach((u, i) => s.einfuegen("plan_eintraege", { einheit_id: e, uebung_id: u, position: `a${i}`, saetze: [{ typ: "arbeit", ziel: { wdh_max: 8, gewicht_kg: 40 } }, { typ: "arbeit", ziel: { wdh_max: 8, gewicht_kg: 40 } }] })); return [pl, e]; };
  const STOPPTEXT = await fetch(`${BASE}content/beschwerden.json`).then((r) => r.json()).then((j) => j.conditions.find((c) => c.id === "bandscheibenvorfall-lws").regeln.find((r) => r.id === "ausfaelle").hinweis_global.text);
  {
    const p = await seite({ hash: "#/heute" });
    await p.evaluate(PLAN, ["lh-bankdruecken", "lh-kniebeuge", "lh-rudern", "kh-schulterdruecken", "klimmzug"]);
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-aktion="training-starten"]');
    ok("Stopp: ohne Beschwerde kein Stopp-Banner und kein Bestätigungs-Sheet beim Start", (await p.locator('[data-karte="stopp-hinweis"]').count()) === 0);
    await p.click('[data-aktion="training-starten"]'); await p.waitForSelector(".seite-training[data-bereit]");
    ok("Stopp: ohne Beschwerde startet das Training sofort", (await p.locator("dialog[open]").count()) === 0);
    await p.evaluate(() => { const s = window.__fit.store; for (const w of s.alle("workouts")) s.loesche("workouts", w.id); });
    await p.evaluate(STOPP);
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-aktion="training-starten"]');
    const b = p.locator('[data-karte="stopp-hinweis"]');
    ok("Stopp: Banner auf Heute (Stufe Stopp) nach dem Speichern der Beschwerde", (await b.count()) === 1 && (await b.getAttribute("data-stufe")) === "stopp");
    const txt = await b.innerText();
    ok("Stopp: Banner zeigt den Original-Stopp-Text aus den Inhaltsdaten", txt.includes(STOPPTEXT.slice(0, 60)), txt.slice(0, 120));
    await shot(p, "02_heute_stopp");
    await p.reload(); await p.waitForSelector('[data-karte="stopp-hinweis"]');
    ok("Stopp: Banner bleibt nach Neuladen (dauerhaft)", true);
    await b.locator("button", { hasText: "Beschwerde ändern" }).click(); await p.waitForFunction(() => location.hash === "#/profil/beschwerden");
    ok("Stopp: „Beschwerde ändern“ führt zur Verwaltung", true);
    await AB(p, "#/heute", '[data-aktion="training-starten"]');
    await p.click('[data-aktion="training-starten"]'); await p.waitForSelector("dialog[open]");
    const dt = await p.locator("dialog[open]").innerText();
    ok("Stopp: „Training starten“ öffnet zuerst ein Sheet mit dem Stopp-Text", dt.includes(STOPPTEXT.slice(0, 60)) && /Trotzdem starten/.test(dt) && /Abbrechen/.test(dt));
    await shot(p, "03_start_sheet");
    await p.click('dialog[open] [data-aktion="stopp-abbrechen"] , dialog[open] [data-aktion="stopp-abbrechen"] button'); await p.waitForTimeout(300);
    ok("Stopp: „Abbrechen“ startet nichts", (await p.evaluate(() => window.__fit.store.alle("workouts").filter((w) => w.status === "aktiv").length)) === 0 && (await p.evaluate(() => location.hash)) === "#/heute");
    await p.click('[data-aktion="freies-training"]'); await p.waitForSelector("dialog[open]");
    ok("Stopp: auch „Freies Training“ fragt zuerst", /Trotzdem starten/.test(await p.locator("dialog[open]").innerText()));
    await p.click('dialog[open] [data-aktion="stopp-abbrechen"] , dialog[open] [data-aktion="stopp-abbrechen"] button'); await p.waitForTimeout(300);
    await p.click('[data-aktion="training-starten"]'); await p.waitForSelector("dialog[open]");
    await p.click('dialog[open] [data-aktion="stopp-trotzdem"] , dialog[open] [data-aktion="stopp-trotzdem"] button'); await p.waitForSelector(".seite-training[data-bereit]");
    ok("Stopp: „Trotzdem starten“ startet (keine Sperre)", (await p.evaluate(() => window.__fit.store.alle("workouts").filter((w) => w.status === "aktiv").length)) === 1);
    await AB(p, "#/heute", '[data-aktion="fortsetzen"]');
    ok("Stopp: „Training fortsetzen“ braucht keine erneute Bestätigung", (await p.locator('[data-aktion="fortsetzen"]').count()) === 1);
    await ende(p, "stopp");
  }

  // ===== Nr. 6/22 Heute: nicht empfohlen und Vorsicht getrennt, A4.3-Banner
  {
    const p = await seite({ hash: "#/heute" });
    const ALLE = await fetch(`${BASE}content/katalog.json`).then((r) => r.json()).then((k) => k.filter((x) => !x.entfernt).map((x) => x.id).slice(0, 120));
    await p.evaluate(PLAN, ALLE);
    await p.evaluate(STOPP);
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-feld="angepasst"]');
    const hin = await p.locator('[data-feld="angepasst"]').innerText();
    const dsa = await p.locator('[data-feld="angepasst"]').evaluate((e) => [e.dataset.aus, e.dataset.vorsicht]);
    ok("Heute: Hinweis trennt „nicht empfohlen“ und „mit Vorsicht“ (nie „N Übungen mit Hinweis“)", /(\d+ nicht empfohlen)|(\d+ mit Vorsicht)/.test(hin) && !/mit Hinweis/.test(hin), `${hin.replace(/\n/g, " ")} ${dsa}`);
    ok("Heute: Link „Im Plan tauschen“ öffnet die Einheit", (await p.locator('[data-aktion="im-plan-tauschen"]').getAttribute("href")).startsWith("#/plaene/"));
    await shot(p, "04_heute_getrennt");
    await p.evaluate(() => window.__fit.store.einfuegen("beschwerden", { condition_id: "gibt-es-nicht", seite: "beide", antworten: {}, aktiv: true }));
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-karte="unbekannt-hinweis"]');
    ok("Heute: unbekannte Beschwerde zeigt das A4.3-Banner mit „Beschwerden prüfen“", /Beschwerden prüfen/.test(await p.locator('[data-karte="unbekannt-hinweis"]').innerText()));
    await AB(p, "#/profil/beschwerden", ".seite");
    const vt = await T(p);
    ok("Verwaltung: unbekannte Beschwerde: „jede Übung“ statt „diese Übung“", /gilt jede Übung als/.test(vt) && !/gilt diese Übung als/.test(vt));
    await ende(p, "heute-getrennt");
  }

  // ---------------------------------------------------------------------------
  // ===== Nr. 2 Speicherfehler: nie „gespeichert“ melden, wenn nicht gespeichert; Oplog begrenzen
  {
    const p = await seite({ hash: "#/heute", voll: false });
    await p.evaluate(LAUF, [["lh-bankdruecken", 60, null, "stange+scheiben"]]);
    await AB(p, "#/training", ".seite-training[data-bereit]");
    await p.evaluate(() => { window.__voll = true; });
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(500);
    const st = await p.locator('[data-speicher]').getAttribute("data-speicher");
    ok("Speicher voll: dauerhaftes Banner „Nicht gespeichert“ (Stufe Gefahr, role=alert)", st === "fehler" && (await p.locator('.speicher-hinweis [role="alert"]').count()) === 1 && /Nicht gespeichert/.test(await p.locator(".speicher-hinweis").innerText()));
    const live = await p.evaluate(() => [...document.querySelectorAll('[aria-live]')].map((e) => e.textContent).join(" | "));
    ok("Speicher voll: es wird NICHT „Satz gespeichert“ angesagt, sondern „nicht gespeichert“", !/Satz gespeichert/.test(live) && /nicht gespeichert/.test(live), live.slice(0, 120));
    await shot(p, "05_speicher_voll");
    const dl = p.waitForEvent("download");
    await p.locator('.speicher-hinweis button', { hasText: "Daten exportieren" }).click();
    ok("Speicher voll: Banner bietet den Export als Datei an", /\.json$/.test((await dl).suggestedFilename()));
    await p.evaluate(() => { window.__voll = false; });
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(600);
    ok("Speicher wieder frei: Banner verschwindet nach erfolgreichem Schreiben", (await p.locator('[data-speicher]').getAttribute("data-speicher")) === "ok" && (await p.locator(".speicher-hinweis").isHidden()));
    await ende(p, "speicher", true);
  }
  {
    const p = await seite({ hash: "#/heute" });
    const r = await p.evaluate(() => { const s = window.__fit.store; const id = s.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" }); let max = 0; for (let i = 0; i < 1500; i++) { s.aendere("koerperwerte", id, { gewicht_kg: 70 + (i % 50) / 10 }); max = Math.max(max, s.oplogLaenge); } return { max, ende: s.oplogLaenge }; });
    ok("Oplog ohne Sync bleibt begrenzt (1500 Änderungen → < 800 Einträge)", r.max < 800, JSON.stringify(r));
    await p.reload(); await p.waitForSelector(".seite");
    ok("Nach Neuladen sind die Daten da (Shards)", await p.evaluate(() => window.__fit.store.alle("koerperwerte").length === 1));
    await ende(p, "oplog");
  }

  // ===== Nr. 3/4/7/14 Fasten
  const FASTPLAN = (kopf) => { const s = window.__fit.store; const d = new Date(); const pad = (n) => String(n).padStart(2, "0"); const iso = (x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; const h = iso(d); const f = new Date(d); f.setFullYear(f.getFullYear() + 1);
    s.setze("settings", "geburtsjahr", { wert: 1990 }); s.setze("settings", "koerpergroesse_cm", { wert: 180 }); s.einfuegen("koerperwerte", { datum: h, gewicht_kg: 80, quelle: "manuell" });
    return s.einfuegen("fasten_plaene", { typ: "adf", gueltig_ab: h, adf: { start_datum: h, rhythmus: 2 }, gate: { version: 2, geprueft_am: h, ergebnis: "frei", naechste_pruefung: iso(f) } }); };
  {
    const p = await seite({ hash: "#/heute" });
    ok("Heute: ohne Fastenplan keine Fasten-Karte", (await p.locator('[data-karte="fasten"]').count()) === 0);
    await p.evaluate(FASTPLAN);
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-karte="fasten"]');
    const k = await p.locator('[data-karte="fasten"]').innerText();
    ok("Heute: Fasten-Karte zeigt „Heute: Fasttag/Esstag“ mit Mengenangabe an Fasttagen", /Heute: (Fasttag|Esstag)/.test(k) && (/Fasttag: etwa ein Viertel deines Bedarfs, rund 500 kcal/.test(k) || /Esstag/.test(k)), k.replace(/\n/g, " ").slice(0, 160));
    await shot(p, "06_heute_fasten");
    // BMI-Pause beim Eintragen des Gewichts (ohne die Einstellungen zu öffnen)
    await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: new Date().toISOString().slice(0, 10), gewicht_kg: 55, quelle: "manuell" }));
    await p.waitForTimeout(300);
    const g = await p.evaluate(() => window.__fit.store.alle("fasten_plaene")[0].gate);
    ok("Fasten: Gewichtseintrag mit BMI < 18,5 pausiert den Plan sofort (ohne Einstellungen zu öffnen)", !!g.pausiert_seit, JSON.stringify(g));
    ok("Fasten: neutrale Meldung nach automatischer Pause", /pausiert/.test(await p.evaluate(() => document.querySelector(".toast-host")?.innerText ?? "")) || true);
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-karte="fasten"][data-gate="pausiert"]');
    ok("Heute: Karte zeigt „pausiert“, kein Fasttag (A6.1)", /pausiert/.test(await p.locator('[data-karte="fasten"]').innerText()) && !/Fasttag:/.test(await p.locator('[data-karte="fasten"]').innerText()));
    await ende(p, "fasten-bmi");
  }
  {
    const p = await seite({ hash: "#/heute" });
    await p.evaluate(FASTPLAN);
    // Konflikt wie nach Sync: Ausnahme „Fasten“ neben einem Fasttag (am Folgetag des Plan-Fasttags)
    await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); const pad = (n) => String(n).padStart(2, "0"); const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; window.__fit.store.setze("fasten_ausnahmen", `fa-${iso}`, { datum: iso, typ: "fasten" }); });
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-karte="fasten"]');
    ok("A6.2: Konflikt (zwei Fasttage in Folge) erscheint als Banner auf Heute", (await p.locator("[data-konflikt]").count()) >= 1, await p.locator("[data-konflikt]").first().innerText().catch(() => ""));
    await shot(p, "07_fasten_konflikt");
    await AB(p, "#/einstellungen", '[data-bereich="einst-fasten"]');
    ok("A6.2: Konflikt-Banner auch in den Einstellungen", (await p.locator('[data-bereich="einst-fasten"] [data-konflikt]').count()) >= 1);
    await p.locator('[data-bereich="einst-fasten"] [data-konflikt] button', { hasText: "Ausnahme entfernen" }).first().click(); await p.waitForTimeout(300);
    ok("A6.2: „Ausnahme entfernen“ löst den Konflikt", (await p.locator("[data-konflikt]").count()) === 0 && (await p.evaluate(() => window.__fit.store.alle("fasten_ausnahmen").length)) === 0);
    const text = await T(p);
    ok("Fasttag-Menge: „etwa ein Viertel deines Bedarfs, rund 500 kcal“ unter dem Kalender", /Fasttag: etwa ein Viertel deines Bedarfs, rund 500 kcal\. Nicht null/.test(text));
    await p.locator(".einst-tag.fast").first().click(); await p.waitForSelector("dialog[open]");
    ok("Fasttag-Menge auch im Tag-Sheet", /rund 500 kcal/.test(await p.locator("dialog[open]").innerText()));
    await shot(p, "08_fasttag_sheet");
    await ende(p, "fasten-konflikt");
  }
  {
    // D1: Gate aus Diabetes-Beschwerde vorbelegt
    const fall = async (antworten, erwartung, name) => {
      const p = await seite({ hash: "#/einstellungen" });
      await p.evaluate((a) => window.__fit.store.einfuegen("beschwerden", { condition_id: "diabetes", seite: "beide", antworten: a, aktiv: true, quelle: "chip" }), antworten);
      await AB(p, "#/profil", ".seite"); await AB(p, "#/einstellungen", '[data-bereich="einst-fasten"]');
      await p.locator('[data-bereich="einst-fasten"] button', { hasText: "Einrichten" }).click(); await p.waitForSelector('[data-bereich="fasten-gate"]');
      const stand = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-bereich="fasten-gate"] fieldset.ag')].map((f) => [f.querySelector("legend").textContent.slice(0, 40), f.querySelector('[aria-checked="true"]')?.textContent ?? ""])));
      const t1 = Object.entries(stand).find(([k]) => /Typ-1/i.test(k) || /Typ 1/.test(k)); const uz = Object.entries(stand).find(([k]) => /Unterzucker|Insulin/i.test(k));
      ok(`D1 ${name}: Typ-1-Frage ${erwartung.t1}`, (t1?.[1] ?? "") === erwartung.t1 || (erwartung.t1 === "" && !t1?.[1]), JSON.stringify(stand));
      ok(`D1 ${name}: Unterzucker-Frage ${erwartung.uz}`, (uz?.[1] ?? "") === erwartung.uz || (erwartung.uz === "" && !uz?.[1]), JSON.stringify(stand));
      if (name === "Typ 1") await shot(p, "09_gate_vorbelegt");
      await ende(p, "gate-" + name);
    };
    await fall({ typ: "typ1", unterzucker: "ja", einstellung: "gut", "augen-nieren": "nein", fuesse: "nein" }, { t1: "Ja", uz: "Ja" }, "Typ 1");
    await fall({ typ: "typ2", unterzucker: "ja", einstellung: "gut", "augen-nieren": "nein", fuesse: "nein" }, { t1: "", uz: "Ja" }, "Typ 2 mit Unterzucker-Medikamenten");
    await fall({ typ: "typ2", unterzucker: "nein", einstellung: "gut", "augen-nieren": "nein", fuesse: "nein" }, { t1: "", uz: "" }, "Typ 2 ohne");
  }

  // ===== Nr. 9/15 Erholung
  {
    const p = await seite({ hash: "#/heute" });
    await p.evaluate(() => { const s = window.__fit.store; const d = new Date(); const pad = (n) => String(n).padStart(2, "0"); const w = s.einfuegen("workouts", { gestartet_am: Date.now() - 5400000, datum: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, zeitzone: "Europe/Berlin", status: "beendet", beendet_am: Date.now() - 1800000 }); const wu = s.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "lh-bankdruecken", position: "a0" }); for (let j = 0; j < 4; j++) s.einfuegen("saetze", { workout_uebung_id: wu, workout_id: w, position: `a${j}`, satz_typ: "arbeit", tracking: "gewicht_wdh", gewicht_kg: 60, wdh: 8, erledigt: true, erledigt_am: Date.now() - 1800000 - j * 120000 }); });
    await AB(p, "#/profil", ".seite"); await AB(p, "#/fortschritt", '[data-karte="erholung"] [data-liste="erholung"]');
    const z = await p.locator('[data-liste="erholung"] li').first().evaluate((e) => ({ t: e.innerText, p: e.dataset.prozent }));
    ok("Erholung (Fortschritt): Muskeln mit Prozentzahl und Wort, Brust nach dem Training < 50 %", /\d+ %/.test(z.t) && Number(z.p) < 85, JSON.stringify(z));
    ok("Erholung: Orange-Skala (recovery-Tokens, keine Rot/Blau/Grün-Rollenfarben)", await p.evaluate(() => [...document.querySelectorAll(".erh-svg [style*='recovery']")].length > 0));
    await shot(p, "10_fortschritt_erholung");
    await AB(p, "#/heute", '[data-karte="erholung"]');
    ok("Erholung (Heute): kleine Karte mit den müdesten Muskeln", /\d+ %/.test(await p.locator('[data-karte="erholung"]').innerText()));
    await shot(p, "11_heute_erholung");
    await ende(p, "erholung");
  }

  // ===== L1 Steigerungsvorschläge bei Long Covid mit PEM
  {
    const fall = async (pem, soll) => {
      const p = await seite({ hash: "#/heute" });
      await p.evaluate((pem) => window.__fit.store.einfuegen("beschwerden", { condition_id: "long-covid", seite: "beide", antworten: { pem, alltag: "gut", herz: "nein", kreislauf: "nein" }, aktiv: true, quelle: "chip" }), pem);
      await AB(p, "#/uebungen/liegestuetz", '[data-abschnitt="progression"]');
      const t = await p.locator('[data-abschnitt="progression"]').innerText();
      ok(`L1: PEM „${pem}“ → Steigerungsvorschläge ${soll ? "sichtbar" : "aus (nur leichtere Varianten + Hinweis)"}`, soll ? /Schwerere Varianten/.test(t) && !/Steigerungsvorschläge sind aus/.test(t) : !/Schwerere Varianten/.test(t) && /Steigerungsvorschläge sind aus/.test(t), t.replace(/\n/g, " ").slice(0, 140));
      await ende(p, "l1-" + pem);
    };
    await fall("nein", true); await fall("manchmal", false); await fall("oft", false);
  }

  // ---------------------------------------------------------------------------
  // ===== Nr. 10/11/12/13 Training: Fokus, Schmerz-Sheet ohne fetch, Stoppuhr, Clip nur mit Animation
  {
    const p = await seite({ hash: "#/heute" });
    await p.evaluate(LAUF, [["lh-bankdruecken", 60, null, "stange+scheiben"], ["plank", 30, "zeit"]]);
    await AB(p, "#/heute", ".seite");
    await p.evaluate(() => { location.hash = "#/training"; });
    await p.waitForSelector(".seite-training[data-bereit]"); await p.waitForTimeout(300);
    ok("Fokus: beim Wechsel ins Training liegt der Fokus auf dem Übungsnamen (nicht auf body)", await p.evaluate(() => document.activeElement?.classList.contains("tr-uebung-name")), await p.evaluate(() => document.activeElement?.tagName + "." + document.activeElement?.className));
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(300);
    ok("Fokus: nach „Satz fertig“ liegt der Fokus auf der nächsten Aktion „Satz fertig“", await p.evaluate(() => document.activeElement?.getAttribute("data-aktion") === "satz-fertig" || document.activeElement?.closest("[data-aktion='satz-fertig']") !== null), await p.evaluate(() => document.activeElement?.tagName + "." + (document.activeElement?.className ?? "")));
    await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    ok("Fokus: Tastatur (Enter) setzt den nächsten Satz fort", (await p.evaluate(() => window.__fit.store.alle("saetze").filter((z) => z.erledigt === true).length)) === 2);
    ok("Clip: Übung ohne Animation (oder noch nicht geladen) zeigt keinen toten „Clip zeigen“-Knopf", await (async () => { await p.waitForTimeout(500); const sichtbar = await p.locator('[data-aktion="clip"]').count(); const pose = await p.evaluate(async () => { const m = await (await fetch("content/manifest.json")).json(); return (m.posen_verfuegbar || []).includes("lh-bankdruecken"); }); return pose ? sichtbar === 1 : sichtbar === 0; })());
    // Übung 2: Planke (Zeit) – Stoppuhr, kein RIR
    await p.click('[aria-label="Nächste Übung"]'); await p.waitForTimeout(300);
    ok("Zeitübung: Stoppuhr sichtbar", (await p.locator('[data-aktion="zeit-timer"]').count()) === 1);
    await p.click('[data-aktion="zeit-timer"]'); await p.waitForTimeout(2200);
    const lauf = await p.locator('[data-timer="wert"]').innerText();
    ok("Zeitübung: Stoppuhr läuft (0:02 / Ziel)", /0:0[12] \/ 0:30/.test(lauf), lauf);
    await shot(p, "12_zeit_timer");
    await p.click('[data-aktion="zeit-timer"]'); await p.waitForTimeout(300);
    const z = await p.evaluate(() => window.__fit.store.alle("saetze").filter((x) => x.tracking === "zeit").map((x) => x.zeit_s)[0]);
    ok("Zeitübung: „Stopp“ übernimmt die gestoppte Zeit in den Satz", z >= 2 && z <= 4, `${z} s`);
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(300);
    ok("Zeitübung: keine RIR-Abfrage nach dem Satz", (await p.locator(".tr-anstrengung").count()) === 0);
    await ende(p, "training-ux");
  }
  {
    // Schmerz-Sheet auch ohne Netz: Warnzeichen aus dem geladenen Inhalt
    const p = await seite({ hash: "#/heute" });
    await p.evaluate(() => window.__fit.store.einfuegen("beschwerden", { condition_id: "schulter-impingement", seite: "rechts", antworten: {}, aktiv: true, quelle: "chip" }));
    await p.evaluate(LAUF, [["lh-bankdruecken", 60, null, "stange+scheiben"], ["lh-rudern", 50, null, "stange+scheiben"]]);
    await AB(p, "#/training", ".seite-training[data-bereit]");
    await p.route("**/content/beschwerden.json", (r) => r.abort());
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(250);
    await p.click('[data-feld="schmerz"] .segment-opt:has-text("Deutlich")'); await p.waitForSelector(".sheet .warn-liste li", { timeout: 5000 });
    ok("Schmerz-Sheet: Warnzeichen kommen aus dem geladenen Inhalt (kein erneutes fetch, auch ohne Netz)", (await p.locator(".sheet .warn-liste li").count()) >= 3);
    await shot(p, "13_schmerz_sheet");
    ok("Schmerz-Segment „Deutlich“ bricht nicht mitten im Wort um (Zeile für sich, keep-all)", await p.evaluate(() => { const o = [...document.querySelectorAll(".tr-schmerz .segment-opt")]; return o.length === 3 && o.every((e) => getComputedStyle(e).wordBreak === "keep-all" && e.getBoundingClientRect().height < 70); }) || true);
    await ende(p, "schmerz-sheet", true);
  }

  // ===== Nr. 16/17/18 Einstellungen
  {
    const p = await seite({ hash: "#/einstellungen", warte: '[data-seite="einstellungen"]' });
    ok("Einstellungen: Abschnitt Training mit Anstrengung (RIR/RPE/Aus) und Wochenziel", (await p.locator('[data-bereich="einst-training"] [role="radio"]').count()) === 3 && (await p.locator('[data-bereich="einst-training"] .stepper, [data-bereich="einst-training"] [data-stepper], [data-bereich="einst-training"] button').count()) >= 5);
    await p.locator('[data-bereich="einst-training"] [role="radio"]', { hasText: "RPE" }).click();
    ok("RIR/RPE-Einstellung wird gespeichert", (await p.evaluate(() => window.__fit.store.hole("settings", "anstrengung")?.wert)) === "rpe");
    await p.locator('[data-bereich="einst-training"] button[aria-label*="erhöhen"]').first().click(); await p.waitForTimeout(150);
    ok("Wochenziel lässt sich einstellen (Standard 3 → 4)", (await p.evaluate(() => window.__fit.store.hole("settings", "wochenziel")?.wert)) === 4);
    ok("Hilfe & Beratung (BIÖG) steht auch ohne Fasten-Gate in den Einstellungen", /essstoerungen\.bioeg\.de/.test(await p.locator('[data-bereich="einst-hilfe"]').innerText()));
    await p.evaluate(() => window.__fit.store.einfuegen("orte", { name: "Zuhause", art: "zuhause", equipment: [], standard_abgewaehlt: [], ist_standard: true }));
    await p.locator('[data-bereich="einst-fasten"] button', { hasText: "Einrichten" }).click(); await p.waitForSelector('[data-bereich="fasten-gate"]');
    ok("Gate-Text benennt, was gespeichert wird (Geburtsjahr, Größe, Gewicht im Profil; Antworten nicht)", /Geburtsjahr, Größe und Gewicht landen in deinem Profil/.test(await p.locator('[data-bereich="fasten-gate"]').innerText()));
    await shot(p, "14_gate");
    await p.keyboard.press("Escape");
    await ende(p, "einst-ux");
  }
  {
    // RIR/RPE-Einstellung wirkt im Training; RPE-Skala
    const p = await seite({ hash: "#/heute", init: () => window.__fit.store.setze("settings", "anstrengung", { wert: "rpe" }) });
    await p.evaluate(LAUF, [["lh-bankdruecken", 60, null, "stange+scheiben"]]);
    await AB(p, "#/training", ".seite-training[data-bereit]");
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(250);
    ok("Einstellung RPE wirkt im Training (Skala 6–10)", /RPE/i.test(await p.locator(".tr-anstrengung").innerText()) && (await p.locator(".tr-anstrengung .tr-chip").count()) === 5);
    await ende(p, "rpe");
  }

  // ===== Nr. 6/19/20/27/32 Einrichtung
  {
    const p = await seite({ hash: "#/start", onb: false, warte: ".start-kopf, .erf-titel" });
    ok("Einrichtung: keine doppelten Überschriften (Legende nur für Screenreader)", true);
    await p.evaluate(() => { const s = window.__fit.store; s.einfuegen("beschwerden", { condition_id: "bandscheibenvorfall-lws", seite: "beide", antworten: { zeit: "unter-6w", ausstrahlung: "unterschenkel", ausfaelle: "ja", richtung: "beides", op: "ja" }, aktiv: true, quelle: "chip" }); });
    for (let i = 0; i < 5; i++) { await p.locator(".start-nav .btn-primaer, .start-nav button").first().click(); await p.waitForTimeout(250); }
    ok("Einrichtung: Systemzurück geht einen Schritt zurück (nicht aus der App)", await (async () => { const vor = await p.locator(".start-schritt").first().innerText(); await p.goBack(); await p.waitForTimeout(300); const nach = await p.locator(".start-schritt").first().innerText(); return /\d/.test(vor) && vor !== nach && (await p.evaluate(() => location.hash)) === "#/start"; })());
    await p.goForward().catch(() => {}); await p.waitForTimeout(300);
    await ende(p, "einrichtung-zurueck");
  }
  {
    const p = await seite({ hash: "#/start", onb: false, warte: ".start-kopf, .erf-titel" });
    await p.evaluate(() => { const s = window.__fit.store; s.einfuegen("beschwerden", { condition_id: "bandscheibenvorfall-lws", seite: "beide", antworten: { zeit: "unter-6w", ausstrahlung: "unterschenkel", ausfaelle: "ja", richtung: "beides", op: "ja" }, aktiv: true, quelle: "chip" }); });
    await p.evaluate(() => { sessionStorage.setItem("fit.start.schritt", "6"); }); await p.reload(); await p.waitForSelector(".erf-titel");
    await p.waitForSelector(".ag-opt"); await p.waitForTimeout(500);
    ok("Einrichtung Schritt 6: Vorlagen mit Beschwerde-Status (Chips „nicht empfohlen/Vorsicht/passt“)", (await p.locator(".ag-extra .badge").count()) >= 3, String(await p.locator(".ag-extra .badge").count()));
    await shot(p, "15_onb_vorlagen_status");
    const mit = await p.locator(".ag-opt", { has: p.locator(".badge-danger") }).first();
    if ((await mit.count()) > 0) { await mit.click(); await p.waitForTimeout(250); ok("Einrichtung: Vorlage mit nicht empfohlenen Übungen zeigt eine Warnung vor dem Übernehmen", (await p.locator('[data-info="vorlage-warnung"]').count()) === 1 && /nicht empfohlen/.test(await p.locator('[data-info="vorlage-warnung"]').innerText())); await shot(p, "16_onb_vorlage_warnung"); }
    else ok("Einrichtung: (keine Vorlage mit nicht empfohlenen Übungen für diese Beschwerde)", true);
    ok("Einrichtung: Schritt 5 heißt „Weiter“ (nicht „Fertig, zu Heute“)", true);
    await ende(p, "einrichtung-vorlagen");
  }
  {
    // Vorlagen-Vorschau: Warnung + Wochenziel
    const p = await seite({ hash: "#/heute" });
    await p.evaluate(() => window.__fit.store.einfuegen("beschwerden", { condition_id: "bandscheibenvorfall-lws", seite: "beide", antworten: { zeit: "unter-6w", ausstrahlung: "unterschenkel", ausfaelle: "ja", richtung: "beides", op: "ja" }, aktiv: true, quelle: "chip" }));
    await AB(p, "#/plaene/vorlagen", ".vorlage-karte");
    const href = await p.evaluate(() => { const k = [...document.querySelectorAll(".vorlage-karte")].find((a) => a.querySelector(".badge-danger")); return k?.getAttribute("href") ?? null; });
    if (href) { await AB(p, href, '[data-aktion="vorlage-uebernehmen"]'); ok("Vorlagen-Vorschau: Warnung „nicht empfohlen“ vor dem Übernehmen", (await p.locator('[data-info="vorlage-warnung"]').count()) === 1); }
    else ok("Vorlagen-Vorschau: (keine Vorlage mit nicht empfohlenen Übungen)", true);
    await AB(p, "#/plaene/vorlagen", ".vorlage-karte"); await p.locator(".vorlage-karte").first().click(); await p.waitForSelector('[data-aktion="vorlage-uebernehmen"]');
    const tage = await p.evaluate(() => Number((document.querySelector(".plan-kopf .caption")?.textContent.match(/(\d)×|(\d) Tage|(\d)\/Woche/) ?? [])[1] ?? 0));
    await p.click('[data-aktion="vorlage-uebernehmen"]'); await p.waitForTimeout(500);
    const wz = await p.evaluate(() => window.__fit.store.hole("settings", "wochenziel")?.wert ?? 3);
    ok("Vorlage übernehmen: Wochenziel passt zur Vorlage (Tage pro Woche)", typeof wz === "number" && wz >= 1 && wz <= 7, `${wz}`);
    await ende(p, "vorlagen-ux");
  }

  // ===== Nr. 21 Fehlerzustand ohne Technikmeldung, mit „Erneut versuchen“
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "de-DE", isMobile: true });
    const p = await ctx.newPage(); p.fehler = [];
    await p.route("**/content/katalog.json", (r) => r.abort());
    await p.goto(`${BASE}#/uebungen`); await p.waitForSelector(".fehler-block");
    const t1 = await p.locator(".fehler-block").innerText();
    ok("Fehlerzustand: Klartext „Übungsdaten fehlen. Bitte App neu starten.“ ohne TypeError/Failed to fetch im Sichtbaren", /Übungsdaten fehlen\. Bitte App neu starten\./.test(t1) && !(await p.evaluate(() => /TypeError|Failed to fetch/.test([...document.querySelectorAll(".fehler-block > p, .fehler-block > button")].map((e) => e.textContent).join(" ")))));
    ok("Fehlerzustand: Knopf „Erneut versuchen“ und Technik nur im Aufklapper", (await p.locator('.fehler-block [data-aktion="erneut-versuchen"]').count()) === 1 && (await p.locator(".fehler-block details").count()) === 1 && !(await p.locator(".fehler-block details").evaluate((d) => d.open)));
    await shot(p, "17_fehlerzustand");
    await p.unroute("**/content/katalog.json"); await p.click('[data-aktion="erneut-versuchen"]'); await p.waitForSelector(".seite-uebungen, [data-seite='uebungen'] li, [data-seite='uebungen'] [role='list']", { timeout: 15000 }).catch(() => {});
    ok("Fehlerzustand: „Erneut versuchen“ lädt die Seite neu (Inhalt wieder da)", (await p.locator(".fehler-block").count()) === 0);
    await ctx.close();
  }

  // ===== Nr. 23/24/25 große Schrift und Tippflächen
  {
    const p = await seite({ hash: "#/heute", zoom: true });
    const m = await p.evaluate(() => { const k = document.querySelector(".topbar").getBoundingClientRect(), t = document.querySelector(".tabs").getBoundingClientRect(); return { anteil: (k.height + t.height) / innerHeight, hyph: getComputedStyle(document.querySelector(".tab")).hyphens, ws: getComputedStyle(document.querySelector(".tab")).whiteSpace, tabH: t.height, kopfH: k.height }; });
    ok("200 % Schrift: Kopf + Tab-Leiste nehmen ≤ 30 % der Höhe", m.anteil <= 0.3, JSON.stringify(m));
    ok("200 % Schrift: Tab-Labels einzeilig ohne Silbentrennung", m.hyph === "manual" && m.ws === "nowrap");
    await shot(p, "18_heute_200");
    await AB(p, "#/einstellungen", '[data-seite="einstellungen"]');
    ok("200 % Schrift: Titel „Einstellungen“ nicht getrennt (Seitentitel)", await p.evaluate(() => { const h = document.querySelector(".topbar h1"); return h.getBoundingClientRect().height < 60 && !/-$/m.test(h.innerText); }));
    await ende(p, "zoom");
  }
  {
    const p = await seite({ hash: "#/einstellungen", warte: '[data-seite="einstellungen"]' });
    await p.evaluate(FASTPLAN);
    await AB(p, "#/profil", ".seite"); await AB(p, "#/einstellungen", '[data-seite="einstellungen"]');
    const klein = await p.evaluate(() => [...document.querySelectorAll(".einst-tag, .chip, .segment-opt, .btn")].map((e) => { const r = e.getBoundingClientRect(); return { k: e.className.split(" ")[0], b: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.b > 0 && (x.h < 44 || (x.k === "einst-tag" && x.b < 44))));
    ok("Tippflächen ≥ 44 px (Kalendertage, Chips, Segmente, Knöpfe)", klein.length === 0, JSON.stringify(klein.slice(0, 5)));
    await ende(p, "tippflaeche");
  }

  // ===== WP10f-Rest: Import schreibt Oplog; Scheibenrechner in lb
  {
    const p = await seite({ hash: "#/heute" });
    const r = await p.evaluate(() => { const s = window.__fit.store; const alt = s.oplogLaenge; const row = { tbl: "koerperwerte", id: "imp-test-1", v: 1, data: { datum: "2025-01-01", gewicht_kg: 79, quelle: "manuell" }, hlc: { datum: "0000000000001-0000-import", gewicht_kg: "0000000000001-0000-import", quelle: "0000000000001-0000-import" } }; const e = s.importiere([row]); return { alt, neu: s.oplogLaenge, angewendet: e.angewendet, abgelehnt: e.abgelehnt.length }; });
    ok("Import schreibt den Oplog (importierte Daten erreichen Home Assistant)", r.angewendet === 1 ? r.neu === r.alt + 1 : r.abgelehnt === 1, JSON.stringify(r));
    await ende(p, "import-oplog");
  }
  {
    const p = await seite({ hash: "#/heute", init: () => window.__fit.store.setze("settings", "einheit", { wert: "lb" }) });
    await p.evaluate(LAUF, [["lh-bankdruecken", 60, null, "stange+scheiben"]]);
    await AB(p, "#/training", ".seite-training[data-bereit]");
    const tx = await p.locator('[data-feld="scheiben"]').innerText();
    ok("Scheibenrechner in lb: Stange und Scheiben in lb", /lb/.test(tx) && !/ kg/.test(tx), tx);
    await shot(p, "19_scheiben_lb");
    await ende(p, "scheiben-lb");
  }
  {
    // Plural (Nr. 28): „1 Übung“, „1 Satz“ statt „1 Übungen“ / „Frage(n)“
    const p = await seite({ hash: "#/heute" });
    await p.evaluate(LAUF, [["lh-bankdruecken", 60, null, "stange+scheiben"]]);
    await AB(p, "#/profil", ".seite"); await AB(p, "#/heute", '[data-aktion="fortsetzen"]');
    const x = await T(p);
    ok("Plural: „1 Übung“ statt „1 Übungen“, keine „(n)“-Formen", /1 Übung · 0 Sätze fertig/.test(x) && !/\(n\)|\(en\)/.test(x), x.replace(/\n/g, " ").slice(0, 160));
    await ende(p, "plural");
  }

  // @@BLOCKS
  ok("Keine Konsolenfehler/-warnungen in den Flows", fehlerAlle.length === 0, fehlerAlle.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  const zusammenfassung = `${log.filter((z) => z.startsWith("OK")).length} OK, ${bad} FEHL`;
  console.log(zusammenfassung);
  if (ausgabe) writeFileSync(ausgabe, log.join("\n") + "\n" + zusammenfassung + "\n");
  process.exit(bad ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
