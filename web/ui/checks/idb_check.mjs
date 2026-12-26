// Persistenz-Prüfung IndexedDB (Playwright, Chromium mit echter IndexedDB): Übernahme aus localStorage, sofortiges Neuladen,
// Schreibfehler, 10-Jahres-Datensatz mit Zeiten. Aufruf: node checks/idb_check.mjs <dist mit content/> <screens> [ergebnis.txt]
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
const browser = await pw.chromium.launch();
const fehlerAlle = [];

/** Alte Ablage wie ui/lib/speicher.ts sie schrieb: n Sätze in Shards, Oplog in Blöcken. `v1`: noch älteres Einzeldokument. */
const altId = (i) => `0190a000-0000-7000-8000-${String(i).padStart(12, "0")}`;
const altbestand = (n, v1 = false) => {
  const hlc = (i) => `${(1_700_000_000_000 + i).toString(16).padStart(12, "0")}-0000-0000abcd`;
  const rows = [], oplog = [];
  for (let i = 0; i < n; i++) {
    const data = { gewicht_kg: 40 + (i % 60), wdh: 8, erledigt: true, typ: "arbeit" };
    const h = Object.fromEntries(Object.keys(data).map((k) => [k, hlc(i)]));
    rows.push({ tbl: "saetze", id: altId(i), data, hlc: h, v: 1, seq: i + 1 });
    oplog.push({ seq: i + 1, erstellt: 1, change: { tbl: "saetze", id: rows[i].id, v: 1, f: Object.fromEntries(Object.entries(data).map(([k, w]) => [k, [w, h[k]]])) } });
  }
  const kv = { hlc: hlc(n) };
  if (v1) return { "fit.store.v1": JSON.stringify({ rows, oplog, inbox: [], kv }) };
  const aus = { "fit.s2.kv": JSON.stringify(kv), "fit.s2.inbox": "[]" };
  for (let s = 0; s < 64; s++) aus[`fit.s2.z.${s}`] = JSON.stringify(rows.filter((_, i) => i % 64 === s));
  for (let b = 0; b * 128 <= n; b++) aus[`fit.s2.o.${b}`] = JSON.stringify(oplog.filter((e) => Math.floor(e.seq / 128) === b));
  return aus;
};

async function seite({ ls = null, stoer = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "de-DE" });
  const page = await ctx.newPage(); page.fehler = []; page.ctx = ctx;
  // Störungen werden über sessionStorage geschaltet (überlebt Neuladen): "voll" wirft bei put, "abbruch" bricht die Transaktion ab, "weg" = IndexedDB fehlt
  await page.addInitScript(([ls, stoer]) => {
    if (!sessionStorage.getItem("init")) {
      sessionStorage.setItem("init", "1");
      if (stoer) sessionStorage.setItem("stoer", stoer);
      for (const [k, w] of Object.entries(ls ?? {})) localStorage.setItem(k, w);
    }
    if (sessionStorage.getItem("stoer") === "weg") Object.defineProperty(window, "indexedDB", { get: () => undefined });
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      const s = sessionStorage.getItem("stoer");
      if (s === "voll" && this.name !== "cache") throw new DOMException("quota", "QuotaExceededError");
      const r = put.apply(this, a);
      if (s === "abbruch" && this.name === "rows") this.transaction.abort();
      return r;
    };
    window.__persist = 0;
    navigator.storage.persist = async () => { window.__persist++; return true; };
  }, [ls, stoer]);
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  await page.goto(`${BASE}#/heute`);
  await page.waitForSelector(".seite", { timeout: 60000 });
  return page;
}
const neuLaden = async (p) => { const t0 = Date.now(); await p.reload(); await p.waitForSelector(".seite", { timeout: 60000 }); return Date.now() - t0; };
const ende = async (p) => { fehlerAlle.push(...p.fehler); await p.ctx.close(); };
const zahl = (p, tbl = "saetze") => p.evaluate((t) => window.__fit.store.alle(t).length, tbl);
const altSchluessel = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fit.s2.") || k === "fit.store.v1"));
const setze = (p, s) => p.evaluate((s) => (s ? sessionStorage.setItem("stoer", s) : sessionStorage.removeItem("stoer")), s);
const idbZahl = (p, store) => p.evaluate((store) => new Promise((res) => { const r = indexedDB.open("fitness"); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).count(); q.onsuccess = () => { r.result.close(); res(q.result); }; }; }), store);
const banner = (p) => p.locator("[data-speicher]").getAttribute("data-speicher");

// ===== Übernahme aus localStorage
for (const v1 of [false, true]) {
  const art = v1 ? "Einzeldokument v1" : "Shards";
  const p = await seite({ ls: altbestand(2000, v1) });
  ok(`Übernahme (${art}): alle Zeilen da`, (await zahl(p)) === 2000);
  ok(`Übernahme (${art}): Werte unverändert`, await p.evaluate(() => { const z = window.__fit.store.hole("saetze", "0190a000-0000-7000-8000-000000001999"); return z.gewicht_kg === 40 + (1999 % 60) && z.wdh === 8; }));
  ok(`Übernahme (${art}): Oplog vollständig in IndexedDB`, (await idbZahl(p, "oplog")) >= 2000);
  ok(`Übernahme (${art}): localStorage danach geleert`, (await altSchluessel(p)).length === 0);
  await neuLaden(p);
  ok(`Übernahme (${art}): Neuladen aus IndexedDB, nichts doppelt`, (await zahl(p)) === 2000 && (await idbZahl(p, "oplog")) === 2000);
  ok("navigator.storage.persist() angefragt", (await p.evaluate(() => window.__persist)) === 1);
  await ende(p);
}
{
  // Wiederholung mit veraltetem Rest (z. B. Abbruch vor dem Leeren): Neueres in IndexedDB bleibt
  const alt = altbestand(200);
  const p = await seite({ ls: alt });
  await p.evaluate(() => window.__fit.store.aendere("saetze", "0190a000-0000-7000-8000-000000000007", { wdh: 12 }));
  await p.evaluate((a) => { for (const [k, w] of Object.entries(a)) localStorage.setItem(k, w); }, alt);
  await neuLaden(p);
  ok("Übernahme wiederholt: neuere Änderung bleibt, keine Doppelten", (await zahl(p)) === 200 && (await p.evaluate(() => window.__fit.store.hole("saetze", "0190a000-0000-7000-8000-000000000007").wdh)) === 12 && (await altSchluessel(p)).length === 0);
  await ende(p);
}
{
  const alt = altbestand(200); alt["fit.s2.z.3"] = "{kaputt";
  const p = await seite({ ls: alt });
  ok("Beschädigter Schlüssel bleibt liegen, der Rest wird übernommen", (await zahl(p)) === 196 && JSON.stringify(await altSchluessel(p)) === '["fit.s2.z.3"]', `${await zahl(p)} Zeilen`);
  await ende(p);
}
for (const stoer of ["voll", "abbruch", "weg"]) {
  const p = await seite({ ls: altbestand(300), stoer });
  ok(`Übernahme scheitert (${stoer}): localStorage unangetastet, Daten sichtbar`, (await zahl(p)) === 300 && (await altSchluessel(p)).includes("fit.s2.z.0"));
  await setze(p, null);
  await neuLaden(p);
  ok(`Übernahme scheitert (${stoer}): nächster Start übernimmt`, (await zahl(p)) === 300 && (await altSchluessel(p)).length === 0);
  await ende(p);
}
{
  const p = await seite();
  await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" }));
  await setze(p, "weg");
  await neuLaden(p);
  ok("IndexedDB später nicht nutzbar: Banner „nur bis zum Schließen“, kein zweiter Bestand in localStorage", (await banner(p)) === "nurRam" && (await altSchluessel(p)).length === 0);
  await ende(p);
}

// ===== sofortiges Neuladen nach mehreren Änderungen
{
  const p = await seite();
  await p.evaluate(() => { for (let i = 0; i < 25; i++) window.__fit.store.einfuegen("koerperwerte", { datum: `2026-01-${String(i + 1).padStart(2, "0")}`, gewicht_kg: 80, quelle: "manuell" }); location.reload(); });
  await p.waitForTimeout(500); await p.waitForSelector(".seite");
  ok("25 Änderungen und sofort neu laden: nichts verloren", (await zahl(p, "koerperwerte")) === 25, `${await zahl(p, "koerperwerte")}`);
  await ende(p);
}

// ===== Schreibfehler zur Laufzeit
for (const stoer of ["voll", "abbruch"]) {
  const p = await seite();
  await setze(p, stoer);
  await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-01-01", gewicht_kg: 80, quelle: "manuell" }, undefined));
  await p.waitForTimeout(300);
  ok(`Schreibfehler (${stoer}): Banner`, (await banner(p)) === "fehler");
  await p.screenshot({ path: join(shots, `fehler_${stoer}.png`) });
  await setze(p, null);
  await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-01-02", gewicht_kg: 81, quelle: "manuell" }));
  await p.waitForTimeout(500);
  ok(`Schreibfehler (${stoer}): Banner weg nach Erholung`, (await banner(p)) === "ok");
  await neuLaden(p);
  ok(`Schreibfehler (${stoer}): auch die zuerst gescheiterte Änderung ist gespeichert`, (await zahl(p, "koerperwerte")) === 2);
  await ende(p);
}

// ===== Zwei Tabs im selben Browser: nur einer arbeitet mit dem Speicher (lib/eintab.ts), der zweite wartet und übernimmt danach
{
  const p = await seite();
  await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-01-03", gewicht_kg: 80, quelle: "manuell" }));
  await p.evaluate(() => window.__fit.store.flush());
  const q = await p.ctx.newPage(); q.fehler = []; q.ctx = p.ctx;
  q.on("pageerror", (e) => q.fehler.push(String(e)));
  await q.goto(`${BASE}#/heute`);
  await q.waitForSelector("[data-anderer-tab]", { timeout: 10000 }).catch(() => undefined);
  const wartet = (await q.locator("[data-anderer-tab]").count()) === 1 && (await q.locator(".seite").count()) === 0 && (await q.evaluate(() => window.__fit === undefined));
  ok("Zwei Tabs: zweiter Tab wartet mit Hinweis, öffnet den Speicher nicht", wartet);
  await p.screenshot({ path: join(shots, "zwei_tabs_erster.png") }); await q.screenshot({ path: join(shots, "zwei_tabs_zweiter.png") });
  fehlerAlle.push(...p.fehler); await p.close();
  await q.waitForSelector(".seite", { timeout: 20000 }).catch(() => undefined);
  ok("Zwei Tabs: nach Schließen des ersten startet der zweite von selbst mit dessen Daten", (await q.locator("[data-anderer-tab]").count()) === 0 && (await zahl(q, "koerperwerte")) === 1);
  await q.reload(); await q.waitForSelector(".seite", { timeout: 60000 });
  ok("Zwei Tabs: Neuladen im selben Tab wartet nicht", (await q.locator("[data-anderer-tab]").count()) === 0);
  await ende(q);
}

// ===== 10 Jahre: 31 200 Sätze
{
  const p = await seite();
  const schreiben = await p.evaluate(async () => {
    const s = window.__fit.store; const t0 = performance.now();
    for (let w = 0; w < 520; w++) s.transaktion((tx) => {
      for (let e = 0; e < 3; e++) {
        const wid = tx.einfuegen("workouts", { gestartet_am: 1_500_000_000_000 + w * 604_800_000 + e * 86_400_000, datum: new Date(1_500_000_000_000 + w * 604_800_000 + e * 86_400_000).toISOString().slice(0, 10), zeitzone: "Europe/Berlin", status: "beendet", name: "A" });
        const ue = tx.einfuegen("workout_uebungen", { workout_id: wid, uebung_id: "lh-kniebeuge", position: "a0" });
        for (let i = 0; i < 20; i++) tx.einfuegen("saetze", { workout_uebung_id: ue, workout_id: wid, position: `a${String(i).padStart(2, "0")}1`, satz_typ: "arbeit", tracking: "gewicht_wdh", gewicht_kg: 60, wdh: 8, erledigt: true });
      }
    });
    await s.flush();
    return Math.round(performance.now() - t0);
  });
  ok("10 Jahre: 31 200 Sätze gespeichert (520 Transaktionen)", (await idbZahl(p, "rows")) > 34000 && (await banner(p)) === "ok", `${schreiben} ms`);
  const laden = await neuLaden(p);
  ok("10 Jahre: nach Neuladen vollständig, Start < 6 s", (await zahl(p)) === 31200 && laden < grenze(6000), `Start ${laden} ms`);
  const einzeln = await p.evaluate(async () => { const s = window.__fit.store; const id = s.alle("saetze")[0].id; await s.flush(); const ms = []; for (let i = 0; i < 5; i++) { const t0 = performance.now(); s.aendere("saetze", id, { wdh: 9 + i }); const sync = performance.now() - t0; await s.flush(); ms.push([Math.round(sync), Math.round(performance.now() - t0)]); } return ms; });
  ok("10 Jahre: ein Satz ändern blockiert < 100 ms und ist < 500 ms gespeichert (ab dem ersten)", einzeln.every((m) => m[0] < grenze(100) && m[1] < grenze(500)), `[blockiert, gespeichert] ms: ${JSON.stringify(einzeln)}`);
  const est = await p.evaluate(async () => Math.round((await navigator.storage.estimate()).usage / 1048576));
  ok("10 Jahre: Belegung laut Browser", est > 0, `${est} MB`);
  await p.goto(`${BASE}#/einstellungen`); await p.waitForSelector('[data-info="speicherplatz"]:not([hidden])');
  const zeile = await p.locator('[data-info="speicherplatz"]').innerText();
  ok("Einstellungen zeigen die Speicher-Schätzung", /belegt: [\d.,]+ MB/.test(zeile), zeile);
  await p.locator('[data-info="speicherplatz"]').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(shots, "speicherplatz.png") });
  await ende(p);
}

const unerwartet = fehlerAlle.filter((f) => !/quota|Abort|IndexedDB/i.test(f));
ok("Keine unerwarteten Konsolenfehler", unerwartet.length === 0, unerwartet.slice(0, 3).join(" | "));
await browser.close(); server.close();
log.push(`${log.length - bad} OK, ${bad} FEHL`); console.log(log.at(-1));
if (ausgabe) writeFileSync(ausgabe, log.join("\n") + "\n");
process.exit(bad ? 1 : 0);
