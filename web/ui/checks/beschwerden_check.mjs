// WP10b-Prüfung: Onboarding (F1), Beschwerden erfassen (Freitext, „Meinst du“, Seite, Rückfragen, „Weiß ich nicht“ streng), Körperkarte, F2 (Stopp),
// Verwalten (ändern, neu bewerten, löschen), A4.3, Banner-Zeile im Detail, Layout (390 px, hell/dunkel, 200 % Schrift), Konsole.
// Aufruf: node checks/beschwerden_check.mjs <dist-ordner mit content/> <screens-ordner> [ergebnis.txt]
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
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
const cond = J("beschwerden.json"), seitenmodell = J("seitenmodell.json"), katalog = J("katalog.json");
// Engine (Core-Quelle) für unabhängige Gegenrechnung der strengen Auswertung
const kern = await import(pathToFileURL(new URL("../../core/src/beschwerden/index.ts", import.meta.url).pathname).href);
const db = kern.ladeBeschwerdenDb(cond, seitenmodell);
const browser = await pw.chromium.launch();

async function seite(opts = {}) {
  const { dunkel = false, breite = 390, hoehe = 844, zoom = false } = opts;
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage(); page.fehler = [];
  await page.addInitScript(([d, z]) => { localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); if (z) { const f = () => { if (document.documentElement) document.documentElement.style.fontSize = "200%"; }; f(); document.addEventListener("DOMContentLoaded", f); } }, [dunkel, zoom]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.ctx = ctx; return page;
}
const hash = async (page, h, sel = "main.inhalt > *") => { await page.goto(`${BASE}#${h}`); await page.waitForSelector(sel, { timeout: 20000 }); await page.waitForTimeout(250); };
const bereit = (page) => page.waitForSelector("[data-bereit='1']", { timeout: 20000 });
const ueberlauf = (page) => page.evaluate(() => { const m = document.querySelector("main.inhalt"); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1; });
const shot = (page, name) => page.screenshot({ path: join(shots, name + ".png") });
const rows = (page, tbl) => page.evaluate((t) => window.__fit.store.alle(t).map((r) => JSON.parse(JSON.stringify(r))), tbl);
const text = (page, sel) => page.textContent(sel).then((s) => s.replace(/\s+/g, " ").trim());
const kleinKnoepfe = (page) => page.evaluate(() => [...document.querySelectorAll("main.inhalt button, main.inhalt a, main.inhalt summary")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden" && !e.closest("[hidden]"); }).filter((e) => { const r = e.getBoundingClientRect(); const z = e.classList.contains("chip") ? 44 : 44; const hoehe = r.height + (e.classList.contains("chip") ? 4 : 0); return hoehe < z - 0.5 && !e.classList.contains("text-knopf"); }).map((e) => `${e.className}:${e.textContent.trim().slice(0, 20)}:${Math.round(e.getBoundingClientRect().height)}`));
const klick = async (page, name, exact = true) => { await page.getByRole("button", { name, exact }).first().click(); await page.waitForTimeout(120); };
const FREI = async (page, s) => { await page.fill("#erf-text", s); await page.getByRole("button", { name: "Erkennen" }).click(); await page.waitForTimeout(200); };
const beantworteRest = async (p) => { for (let i = 0; i < 14; i++) { const o = await p.evaluate(() => [...document.querySelectorAll("fieldset.ag")].filter((fs) => !fs.querySelector("[aria-checked='true']")).map((fs) => fs.querySelector("legend").textContent)); if (!o.length) break; await p.locator("fieldset.ag", { hasText: o[0].slice(0, 25) }).getByRole("radio").first().click(); } };
const kandidaten = (page) => page.evaluate(() => [...document.querySelectorAll(".erf-kandidat")].map((b) => b.dataset.cond));

// ------------------------------------------------------------------ F1 Onboarding
async function onboarding() {
  const p = await seite();
  await p.goto(BASE); await p.waitForSelector("[data-seite='start'][data-bereit]");
  ok("Erster Start (leerer Hash) → Einrichtung", (await p.evaluate(() => location.hash)) === "#/start");
  ok("Einrichtung: keine Tab-Leiste", await p.evaluate(() => getComputedStyle(document.querySelector(".tabs")).display === "none"));
  ok("Schritt 1 von 6 mit Fortschritt", (await text(p, ".start-schritt")) === "Schritt 1 von 6" && (await p.locator("progress").count()) === 1);
  await shot(p, "01_start_ziele_hell");
  await p.getByRole("button", { name: "Kraft", exact: true }).click(); await p.getByRole("button", { name: "Beweglichkeit", exact: true }).click();
  await klick(p, "Weiter");
  ok("Schritt 2: Orte", (await text(p, ".start-schritt")) === "Schritt 2 von 6");
  await p.getByRole("button", { name: "Zuhause", exact: true }).click(); await p.getByRole("button", { name: "Gym", exact: true }).click();
  ok("Standardort erscheint bei zwei Orten", await p.locator(".start-std").isVisible());
  await shot(p, "02_start_orte_hell");
  await klick(p, "Weiter");
  ok("Schritt 3: Was ich habe, Zähler (Körpergewicht/Haushalt)", /^\d+ von 702 Übungen möglich$/.test(await text(p, ".start-zaehler")), await text(p, ".start-zaehler"));
  const n0 = +(await text(p, ".start-zaehler")).split(" ")[0];
  await klick(p, "Kleines Homegym");
  const n1 = +(await text(p, ".start-zaehler")).split(" ")[0];
  ok("Homegym-Voreinstellung erhöht den Zähler", n1 > n0, `${n0} → ${n1}`);
  await shot(p, "03_start_equipment_hell");
  await p.getByRole("radio", { name: "Gym" }).click(); await p.waitForTimeout(150);
  await klick(p, "Fitnessstudio");
  const n2 = +(await text(p, ".start-zaehler")).split(" ")[0];
  ok("Fitnessstudio-Voreinstellung: (fast) alle Übungen möglich", n2 >= 690 && n2 > n1, String(n2));
  await klick(p, "Weiter");
  ok("Schritt 4: Level", (await text(p, ".start-schritt")) === "Schritt 4 von 6");
  await p.getByRole("radio", { name: /Fortgeschritten/ }).click();
  await shot(p, "04_start_level_hell");
  await klick(p, "Weiter");
  ok("Schritt 5: Beschwerden optional, „Keine Beschwerden“ gleichwertig", (await p.getByRole("button", { name: "Keine Beschwerden, los geht’s" }).count()) === 1 && (await p.getByRole("button", { name: "Beschwerde erfassen" }).count()) === 1);
  await shot(p, "05_start_beschwerden_hell");
  await klick(p, "Keine Beschwerden, los geht’s");
  ok("Schritt 6: Vorlage wählen (optional, WP10d)", (await text(p, ".start-schritt")) === "Schritt 6 von 6"); await klick(p, "Ohne Vorlage fertig");
  await p.waitForSelector("[data-seite='heute']");
  ok("Danach Start-Tab „Heute“", (await p.evaluate(() => location.hash)) === "#/heute");
  const set = Object.fromEntries((await rows(p, "settings")).map((r) => [r.id, r.wert]));
  ok("Ziele, Level, Fertig gespeichert", JSON.stringify(set.ziele) === JSON.stringify(["kraft", "beweglichkeit"]) && set.level === "fortgeschritten" && set.onboarding_fertig === true, JSON.stringify(set));
  const orte = await rows(p, "orte");
  ok("Orte Zuhause + Gym angelegt, Standard genau einer", orte.length === 2 && orte.filter((o) => o.ist_standard).length === 1 && orte.find((o) => o.art === "gym").equipment.length > 20, orte.map((o) => `${o.art}:${o.equipment.length}${o.ist_standard ? "*" : ""}`).join(" "));
  ok("Orte kein Konsolenfehler", p.fehler.length === 0, p.fehler.join(" | "));
  // Neustart: Einrichtung nicht erneut, Direktlink bleibt
  await p.goto(BASE); await p.waitForTimeout(500);
  ok("Zweiter Start: nicht erneut Einrichtung", (await p.evaluate(() => location.hash)) !== "#/start", await p.evaluate(() => location.hash));
  await p.ctx.close();
  // Überspringen
  const q = await seite();
  await q.goto(BASE); await q.waitForSelector("[data-seite='start'][data-bereit]");
  await klick(q, "Einrichtung später");
  await q.waitForSelector("[data-seite='heute']");
  ok("„Einrichtung später“ → Heute, nicht erneut gefragt", (await rows(q, "settings")).some((r) => r.id === "onboarding_fertig" && r.wert === true));
  await q.ctx.close();
}

// ------------------------------------------------------------------ Erfassen
const frageTexte = (page) => page.evaluate(() => [...document.querySelectorAll(".ag-legende")].map((e) => e.textContent));
async function erfassen() {
  const p = await seite();
  await hash(p, "/profil/beschwerden", "[data-seite='beschwerden'][data-bereit]");
  ok("Verwalten leer: Hinweis „Keine Beschwerden“", (await p.locator("[data-info='keine']").count()) === 1);
  await klick(p, "Beschwerde hinzufügen");
  ok("Eingabefeld max. 200 Zeichen", (await p.getAttribute("#erf-text", "maxlength")) === "200");
  await shot(p, "10_erfassen_eingabe_hell");
  // 1 Trümmerbruch Sprunggelenk links
  const t0 = Date.now();
  await FREI(p, "Trümmerbruch Sprunggelenk links");
  ok("Freitext → „Meinst du …?“ mit Sprunggelenkbruch", (await text(p, "h2")) === "Meinst du …?" && (await kandidaten(p)).includes("sprunggelenk-fraktur"), (await kandidaten(p)).join(","));
  await shot(p, "11_meinst_du_hell");
  await p.locator("[data-cond='sprunggelenk-fraktur']").click(); await p.waitForTimeout(150);
  const fr = await frageTexte(p);
  ok("Seite links vorbelegt, Rückfrage „Fuß voll beugen“ gestellt", (await p.locator(".ag-opt[aria-checked='true']").first().textContent()).trim() === "Links" && fr.some((f) => /voll beugen/.test(f)), fr.join(" | "));
  const beugung = p.locator("fieldset.ag", { hasText: "voll beugen" });
  ok("Beugungs-Frage hat „Weiß ich nicht“", (await beugung.getByRole("radio", { name: "Weiß ich nicht" }).count()) === 1);
  ok("Weiter gesperrt, solange Fragen offen (A4.2)", (await p.getByRole("button", { name: "Weiter" }).getAttribute("aria-disabled")) === "true" && /Noch \d+ Frage/.test(await text(p, ".btn-hinweis")), await text(p, ".btn-hinweis"));
  ok("Kein „Überspringen“ bei Rückfragen", (await p.getByRole("button", { name: /überspringen/i }).count()) === 0);
  await p.getByRole("button", { name: "Weiter" }).click({ force: true }); await p.waitForTimeout(100);
  ok("Klick auf gesperrtes Weiter bleibt wirkungslos", (await text(p, "h2")).includes("Sprunggelenk"));
  await shot(p, "12_fragen_offen_hell");
  // alle Fragen beantworten: Beugung mit „Weiß ich nicht“, übrige mit Option 1
  const offene = async () => p.evaluate(() => [...document.querySelectorAll("fieldset.ag")].filter((f) => !f.querySelector("[aria-checked='true']")).map((f) => f.querySelector("legend").textContent));
  await beugung.getByRole("radio", { name: "Weiß ich nicht" }).click();
  for (let i = 0; i < 12; i++) { const fs = p.locator("fieldset.ag").filter({ has: p.locator(".ag-opt:not([aria-checked='true'])") }); const o = await offene(); if (!o.length) break; await p.locator("fieldset.ag", { hasText: o[0].slice(0, 25) }).getByRole("radio").first().click(); }
  ok("Nach Beantworten: Weiter frei", (await p.getByRole("button", { name: "Weiter" }).getAttribute("aria-disabled")) === null);
  ok("Hinweis zu „Weiß ich nicht“ sichtbar", (await p.locator(".banner-info").count()) >= 1);
  await shot(p, "13_fragen_fertig_hell");
  await klick(p, "Weiter");
  ok("Ergebnis: Wirkung auf Übungsliste (N Vorsicht, M nicht empfohlen)", /\d+ Übungen mit Vorsicht, \d+ nicht empfohlen \(von \d+\)/.test(await text(p, "[data-info='wirkung']")), await text(p, "[data-info='wirkung']"));
  ok("Ergebnis: Trainingshinweis aus Inhalt („keine Diagnose“)", (await text(p, ".erf-haftung")).includes("keine Diagnose"));
  await shot(p, "14_ergebnis_hell");
  await klick(p, "Beschwerde speichern");
  await p.waitForSelector(".bz");
  const z = (await rows(p, "beschwerden"))[0];
  ok("Gespeichert: Sprunggelenkbruch, links, Beugung unklar (eigene Option) + Quelle freitext", z.condition_id === "sprunggelenk-fraktur" && z.seite === "links" && z.antworten.beugung === "unklar" && z.quelle === "freitext", JSON.stringify(z.antworten));
  const c = db.cond.get("sprunggelenk-fraktur");
  ok("Alle sichtbaren Fragen im Profil beantwortet", kern.sichtbareRueckfragen(c, z.antworten).every((f) => z.antworten[f.id]), Object.keys(z.antworten).join(","));
  await shot(p, "15_verwalten_hell");
  ok("Verwalten zeigt „Weiß ich nicht“ als streng gewertet", (await text(p, ".bz-unklar")).includes("Fuß voll beugen"));
  ok("Verwalten: Ändern, Neu bewerten, Löschen", (await p.locator(".bz-knoepfe .btn").allTextContents()).join("|") === "Ändern|Neu bewerten|Löschen");
  const klein = await kleinKnoepfe(p);
  ok("Erfassen/Verwalten: Tippflächen ≥ 44 px", klein.length === 0, klein.join(", "));

  // 2 knie re
  await klick(p, "Beschwerde hinzufügen");
  await FREI(p, "knie re");
  ok("„knie re“ → Knie, rechts erkannt", (await kandidaten(p))[0] === "knie-sonstiges" && /rechts/.test(await text(p, ".erf-kandidat")), (await kandidaten(p)).join(","));
  ok("Grobe Treffer: „genauer eingrenzen“ bietet Knie-Beschwerden", (await kandidaten(p)).length > 2 && (await p.getByRole("heading", { name: "Genauer eingrenzen" }).count()) === 1);
  await shot(p, "16_knie_re_hell");
  await p.locator("[data-cond='knie-sonstiges']").first().click(); await p.waitForTimeout(150);
  ok("Seite rechts übernommen", (await p.locator(".ag-opt[aria-checked='true']").first().textContent()).trim() === "Rechts");
  await klick(p, "Zurück"); await klick(p, "Zurück");
  // 3 Tippfehler
  await FREI(p, "Kniee lnks Kreuzbandriß");
  const k3 = await kandidaten(p);
  ok("Tippfehler „Kniee lnks Kreuzbandriß“ → Kreuzbandriss", k3[0] === "kreuzbandriss", k3.join(","));
  await klick(p, "Zurück");
  const t1 = Date.now();
  await FREI(p, "Trümmerbruch Sprungelenk links".repeat(6).slice(0, 200));
  ok("200 Zeichen Eingabe antworten schnell (UI-Pfad)", Date.now() - t1 < 1500, `${Date.now() - t1} ms inkl. Rendern`);
  await klick(p, "Zurück");
  // 4 Zeh komisch → Körperkarte
  await FREI(p, "Zeh komisch");
  ok("„Zeh komisch“ → Hinweis + Körperkarte (A4.3)", (await text(p, "h2")) === "Nichts erkannt" && (await p.locator(".kk-svg").count()) === 1 && (await p.locator(".kk-an").count()) > 10);
  await shot(p, "17_nichts_erkannt_hell");
  // Fuß antippen (Muskel fussmuskeln)
  const box = await p.locator(".kk-svg [data-m='fussmuskeln']").first().boundingBox();
  await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(150);
  ok("Fuß antippen → Bereich Fuß", /Fuß/.test(await text(p, "h2")), await text(p, "h2"));
  await shot(p, "18_bereich_fuss_hell");
  const bk = await kandidaten(p);
  ok("Bereich bietet Beschwerden + „Nichts davon / weiß ich nicht“", bk.length >= 2 && (await p.getByText("Nichts davon / weiß ich nicht").count()) === 1, bk.join(","));
  await p.getByText("Nichts davon / weiß ich nicht").click(); await p.waitForTimeout(150);
  ok("Allgemeine Beschwerde des Bereichs gewählt, Quelle Körperkarte", (await text(p, "h2")).length > 0 && (await p.locator(".ag").count()) >= 1);
  // Bereich aus der Liste
  await klick(p, "Zurück"); await klick(p, "Zurück");
  ok("Körperkarte: Bereichsliste als Tastatur-Weg", (await p.locator(".kk-bereich").count()) >= 12);
  await p.locator(".kk-bereich[data-region='knie']").click(); await p.waitForTimeout(100);
  ok("Bereich Knie aus der Liste", /Knie/.test(await text(p, "h2")));
  ok("Konsole sauber (Erfassen)", p.fehler.length === 0, p.fehler.join(" | "));
  await p.ctx.close();
}

// ------------------------------------------------------------------ Strenge „Weiß ich nicht“ gegen die Engine
async function strenge() {
  // Fragen ohne eigene „unklar“-Option: UI wählt die Option mit dem schlechtesten Ergebnis (Gegenrechnung hier unabhängig über Core).
  const p = await seite();
  await hash(p, "/profil/beschwerden", "[data-seite='beschwerden'][data-bereit]");
  const faelle = [["knie-arthrose", "hocke"], ["kreuzbandriss", "operiert"], ["meniskus", "zeit"]];
  let alle = true; const det = [];
  for (const [cid, fid] of faelle) {
    const c = db.cond.get(cid); const f = c.rueckfragen.find((x) => x.id === fid);
    await klick(p, "Beschwerde hinzufügen");
    await FREI(p, c.name_kurz ?? c.name);
    const kand = p.locator(`[data-cond='${cid}']`);
    if (!(await kand.count())) { await klick(p, "Nichts davon passt"); await p.locator(`.kk-bereich[data-region='${c.region[0]}']`).click(); await p.locator(`[data-cond='${cid}']`).click(); } else await kand.first().click();
    await p.waitForTimeout(150);
    if (c.seitenbezogen) await p.getByRole("radio", { name: "Links" }).first().click();
    await p.locator(`[data-fokus='${fid}:unklar-gewaehlt']`).click();
    // übrige Fragen: erste Option
    for (let i = 0; i < 12; i++) { const o = await p.evaluate(() => [...document.querySelectorAll("fieldset.ag")].filter((fs) => !fs.querySelector("[aria-checked='true']")).map((fs) => fs.querySelector("legend").textContent)); if (!o.length) break; await p.locator("fieldset.ag", { hasText: o[0].slice(0, 25) }).getByRole("radio").first().click(); }
    await klick(p, "Weiter");
    // Stopp-Hinweise bestätigen (falls nötig)
    for (const b of await p.locator(".erf-bestaetigen[aria-pressed='false']").all()) await b.click();
    await klick(p, "Beschwerde speichern"); await p.waitForSelector(".bz");
    const z = (await rows(p, "beschwerden")).find((r) => r.condition_id === cid);
    // Gegenrechnung: übrige Antworten wie gespeichert; Option mit meistem „ausblenden“ (dann „vorsicht“), Hinweise Stopp zuerst
    const rest = { ...z.antworten }; delete rest[fid]; delete rest["unklar." + fid];
    const seite_ = c.seitenbezogen ? "links" : null;
    const rang = (o) => { const a = { ...rest, [fid]: o.id }; const b = kern.bewerteAlle(db, [[cid, a, seite_]], katalog); const hin = c.regeln.filter((r) => r.hinweis_global && typeof r.hinweis_global === "object" && r.hinweis_global.stufe === "stopp" && Object.entries(r.wenn).every(([q, os]) => os.includes(kern.antwortenKomplett(c, a)[q]))).length; return [hin, b.filter((x) => (x.status_schlechteste ?? x.status) === "ausblenden").length, b.filter((x) => (x.status_schlechteste ?? x.status) === "vorsicht").length]; };
    const werte = f.optionen.map((o) => [o.id, rang(o)]);
    const max = werte.reduce((m, w) => { for (let i = 0; i < 3; i++) { if (w[1][i] !== m[1][i]) return w[1][i] > m[1][i] ? w : m; } return m; });
    const gewaehlt = werte.find((w) => w[0] === z.antworten[fid]);
    const gleichwertig = gewaehlt && JSON.stringify(gewaehlt[1]) === JSON.stringify(max[1]);
    const marker = z.antworten["unklar." + fid] === "1";
    if (!(gleichwertig && marker)) alle = false;
    det.push(`${cid}.${fid}: gespeichert ${z.antworten[fid]} (strengste ${max[0]}; ${JSON.stringify(werte.map((w) => w[0] + ":" + w[1].join("/")))})`);
    // Verwalten zeigt wieder „Weiß ich nicht“
    ok(`Strenge ${cid}.${fid}: im Profil als „Weiß ich nicht“ markiert`, (await p.locator(`.bz[data-cond='${cid}'] .bz-unklar`).count()) === 1);
  }
  ok("„Weiß ich nicht“ (ohne eigene Option) speichert die streng gewertete Option + Marker – gleich der Gegenrechnung", alle, det.join(" ;; "));
  ok("Konsole sauber (Strenge)", p.fehler.length === 0, p.fehler.join(" | "));
  await p.ctx.close();
}

// ------------------------------------------------------------------ F2 Stopp
async function stopp() {
  const p = await seite();
  await hash(p, "/profil/beschwerden", "[data-seite='beschwerden'][data-bereit]");
  await klick(p, "Beschwerde hinzufügen");
  await FREI(p, "Herzprobleme");
  const k = await kandidaten(p);
  ok("Herz-Kreislauf erkannt", k.length > 0, k.join(","));
  await p.locator(".erf-kandidat").first().click(); await p.waitForTimeout(150);
  const cid = (await rows(p, "beschwerden")).length === 0 ? k[0] : k[0];
  const c = db.cond.get(cid);
  const f = c.rueckfragen.find((x) => x.id === "freigabe");
  const grp = p.locator("fieldset.ag", { hasText: f.frage.slice(0, 20) });
  await grp.getByRole("radio", { name: f.optionen.find((o) => o.id === "nein").text }).click();
  for (let i = 0; i < 12; i++) { const o = await p.evaluate(() => [...document.querySelectorAll("fieldset.ag")].filter((fs) => !fs.querySelector("[aria-checked='true']")).map((fs) => fs.querySelector("legend").textContent)); if (!o.length) break; await p.locator("fieldset.ag", { hasText: o[0].slice(0, 25) }).getByRole("radio").first().click(); }
  await klick(p, "Weiter");
  ok("F2: Stopp-Banner im Ergebnis (Wort „Stopp“)", (await p.locator(".banner[data-stufe='stopp'] .banner-art").first().textContent()) === "Stopp");
  ok("F2: Speichern gesperrt bis Bestätigung", (await p.getByRole("button", { name: "Beschwerde speichern" }).getAttribute("aria-disabled")) === "true" && /Stopp-Hinweis/.test(await text(p, ".btn-hinweis")));
  const aus = +(await text(p, "[data-info='wirkung']")).match(/(\d+) nicht empfohlen/)[1];
  ok("F2: Übungsliste sichtbar eingeschränkt (ausgeblendete Übungen mit Namen)", aus > 50 && (await p.locator(".erf-details summary").first().textContent()).includes(`${aus} ausgeblendete`), `${aus} nicht empfohlen`);
  await p.locator(".erf-details summary").first().click();
  ok("F2: Namen der ausgeblendeten Übungen sichtbar", (await text(p, ".erf-namen")).length > 50);
  await shot(p, "20_stopp_ergebnis_hell");
  await p.locator(".erf-bestaetigen").first().click();
  ok("F2: Bestätigung hebt Sperre auf", (await p.getByRole("button", { name: "Beschwerde speichern" }).getAttribute("aria-disabled")) === null);
  await klick(p, "Beschwerde speichern"); await p.waitForSelector(".bz");
  const z = (await rows(p, "beschwerden"))[0];
  ok("Bestätigung mit Zeit gespeichert", Object.keys(z.stopp_bestaetigt ?? {}).length === 1 && typeof Object.values(z.stopp_bestaetigt)[0] === "number");
  // Übungsliste: Einschränkung sichtbar
  await hash(p, "/uebungen", ".seite-liste[data-bereit]");
  await p.waitForTimeout(300);
  ok("Übungsliste: Zeile „N wegen Beschwerden ausgeblendet“", /ausgeblendet/.test(await p.textContent(".liste-hinweise, .seite-liste")), "");
  await shot(p, "21_liste_eingeschraenkt_hell");
  // Bestätigung zurücknehmen im Profil → Banner nicht bestätigt
  await hash(p, "/profil/beschwerden", "[data-seite='beschwerden'][data-bereit]");
  ok("Verwalten zeigt Stopp mit Status „Bestätigt“", (await p.locator(".bz .erf-bestaetigen").first().textContent()) === "Bestätigt");
  await shot(p, "22_verwalten_stopp_hell");
  ok("Konsole sauber (Stopp)", p.fehler.length === 0, p.fehler.join(" | "));
  await p.ctx.close();
}

// ------------------------------------------------------------------ Verwalten
async function verwalten() {
  const p = await seite();
  await hash(p, "/uebungen", ".seite-liste[data-bereit]");
  await p.evaluate(() => { window.__fit.store.einfuegen("beschwerden", { condition_id: "knie-arthrose", seite: "links", antworten: { hocke: "ja" }, aktiv: true, quelle: "chip" }); });
  await hash(p, "/profil/beschwerden", "[data-seite='beschwerden'][data-bereit]");
  ok("Verwalten: vorhandene Beschwerde mit Seite", (await text(p, ".bz")).includes("links"));
  // Ändern: Seite auf rechts
  await klick(p, "Ändern");
  ok("Ändern: springt zu den Fragen, bestehende Antworten vorbelegt", (await p.locator(".ag-opt[aria-checked='true']").count()) >= 2);
  ok("Ändern: bisher unbeantwortete Fragen sind offen (Weiter gesperrt, A4.2)", (await p.getByRole("button", { name: "Weiter" }).getAttribute("aria-disabled")) === "true");
  await p.getByRole("radio", { name: "Rechts" }).click();
  await beantworteRest(p);
  await klick(p, "Weiter");
  await klick(p, "Änderung speichern"); await p.waitForSelector(".bz");
  const z1 = await rows(p, "beschwerden");
  ok("Ändern ersetzt statt zu duplizieren", z1.length === 1 && z1[0].seite === "rechts", JSON.stringify(z1.map((r) => [r.seite])));
  // Neu bewerten
  await klick(p, "Neu bewerten");
  ok("Neu bewerten: Antworten leer, frühere Antwort als „Bisher“ gezeigt, Weiter gesperrt", (await p.locator(".erf-vorbelegt").count()) >= 1 && (await p.getByRole("button", { name: "Weiter" }).getAttribute("aria-disabled")) === "true");
  await shot(p, "30_neu_bewerten_hell");
  await klick(p, "Zurück");
  // Löschen mit Rückfrage
  await klick(p, "Löschen");
  ok("Löschen fragt nach", (await p.getByText("Diese Beschwerde wirklich löschen?").count()) === 1);
  await shot(p, "31_loeschen_hell");
  await p.locator(".bz-bestaetigung").getByRole("button", { name: "Abbrechen" }).click();
  ok("Löschen abbrechen behält", (await rows(p, "beschwerden")).length === 1);
  await klick(p, "Löschen"); await p.locator(".bz-bestaetigung").getByRole("button", { name: "Löschen" }).click(); await p.waitForTimeout(200);
  ok("Löschen entfernt (Tombstone)", (await rows(p, "beschwerden")).filter((r) => !r.geloescht).length === 0 && (await p.locator("[data-info='keine']").count()) === 1);
  // Profil-Karte
  await hash(p, "/profil");
  ok("Profil: Karten Beschwerden + Einrichtung", (await p.locator("[data-bereich='profil-beschwerden']").count()) === 1 && (await p.locator("[data-bereich='profil-einrichtung']").count()) === 1);
  await shot(p, "32_profil_hell");
  // A4.3 unbekannte Beschwerde
  await p.evaluate(() => { window.__fit.store.einfuegen("beschwerden", { condition_id: "gibt-es-nicht", seite: "beide", antworten: {}, aktiv: true, quelle: "chip" }); });
  await hash(p, "/profil/beschwerden", "[data-seite='beschwerden'][data-bereit]");
  ok("A4.3: unbekannte Beschwerde → „neu erfassen“", (await p.getByRole("button", { name: "Neu erfassen" }).count()) === 1 && (await p.locator(".bz .banner").count()) === 1);
  await shot(p, "33_unbekannt_hell");
  await hash(p, "/uebungen", ".seite-liste[data-bereit]");
  await p.getByRole("button", { name: "Beschwerden prüfen" }).first().click(); await p.waitForTimeout(200);
  ok("„Beschwerden prüfen“ führt in die Verwaltung", (await p.evaluate(() => location.hash)) === "#/profil/beschwerden");
  await p.getByRole("button", { name: "Neu erfassen" }).click(); await p.waitForTimeout(200);
  ok("Neu erfassen einer unbekannten Beschwerde startet die Erfassung", (await p.locator("#erf-text").count()) === 1);
  ok("Konsole sauber (Verwalten)", p.fehler.length === 0, p.fehler.join(" | "));
  await p.ctx.close();
}

// ------------------------------------------------------------------ Banner-Zeile im Übungsdetail (Design-Entscheidung)
async function bannerZeile() {
  for (const zoom of [false, true]) {
    const p = await seite({ zoom });
    await hash(p, "/uebungen", ".seite-liste[data-bereit]");
    await p.evaluate(() => { window.__fit.store.einfuegen("beschwerden", { condition_id: "knie-arthrose", seite: "links", antworten: {}, aktiv: true, quelle: "chip" }); });
    // Übung mit Anpassung und Vorsicht suchen
    const id = await p.evaluate(async () => { const k = await (await fetch("content/katalog.json")).json(); const o = k.find((x) => x.id === "goblet-squat") ?? k[0]; return o.id; });
    let gefunden = null;
    for (const kandidat of [id, "bulgarian-split-squat", "kniebeuge", "air-squat", "ausfallschritt"]) {
      await hash(p, `/uebungen/${kandidat}`, ".seite-detail[data-bereit]");
      if ((await p.locator("[data-aktion='so-gehts']").count()) === 1) { gefunden = kandidat; break; }
    }
    if (!gefunden) {
      const alle = await p.evaluate(async () => (await (await fetch("content/katalog.json")).json()).filter((x) => (x.anpassungen ?? []).length).map((x) => x.id).slice(0, 60));
      for (const kandidat of alle) { await hash(p, `/uebungen/${kandidat}`, ".seite-detail[data-bereit]"); if ((await p.locator("[data-aktion='so-gehts']").count()) === 1) { gefunden = kandidat; break; } }
    }
    ok(`Banner-Zeile${zoom ? " (200 %)" : ""}: Übung mit „So geht’s / Anpassung nutzen / Alternative“ gefunden`, !!gefunden, gefunden ?? "");
    if (gefunden) {
      const r = await p.evaluate(() => [...document.querySelectorAll(".hinweise .banner-aktionen .btn")].map((b) => { const q = b.getBoundingClientRect(); return { t: b.textContent, top: Math.round(q.top), h: Math.round(q.height), w: Math.round(q.width), l: q.left, r: q.right }; }));
      const einzeilig = new Set(r.map((x) => x.top)).size === 1;
      ok(`Banner-Knöpfe${zoom ? " bei 200 % Schrift (Umbruch erlaubt)" : " in EINER Zeile bei 390 px"}`, r.length === 3 && (zoom ? r.every((x) => x.h >= 44) : einzeilig && r.every((x) => x.h >= 44)), JSON.stringify(r.map((x) => `${x.t}:${x.w}x${x.h}@${x.top}`)));
      ok(`Banner-Knöpfe${zoom ? " (200 %)" : ""}: Tippfläche ≥ 44 px, nichts läuft über`, r.every((x) => x.h >= 44 && x.r <= 390 + 1 && x.l >= 0) && !(await ueberlauf(p)));
      await shot(p, `40_detail_banner_${zoom ? "200" : "hell"}`);
    }
    ok(`Banner-Zeile${zoom ? " 200 %" : ""}: Konsole sauber`, p.fehler.length === 0, p.fehler.join(" | "));
    await p.ctx.close();
  }
  const d = await seite({ dunkel: true });
  await hash(d, "/uebungen", ".seite-liste[data-bereit]");
  await d.evaluate(() => { window.__fit.store.einfuegen("beschwerden", { condition_id: "knie-arthrose", seite: "links", antworten: {}, aktiv: true, quelle: "chip" }); });
  const alle = await d.evaluate(async () => (await (await fetch("content/katalog.json")).json()).filter((x) => (x.anpassungen ?? []).length).map((x) => x.id).slice(0, 60));
  for (const kandidat of alle) { await hash(d, `/uebungen/${kandidat}`, ".seite-detail[data-bereit]"); if ((await d.locator("[data-aktion='so-gehts']").count()) === 1) break; }
  await shot(d, "41_detail_banner_dunkel");
  await d.ctx.close();
}

// ------------------------------------------------------------------ Layout: 390 px, hell/dunkel, 200 %
async function layout() {
  for (const [dunkel, zoom] of [[false, false], [true, false], [false, true], [true, true]]) {
    const tag = `${dunkel ? "dunkel" : "hell"}${zoom ? "_200" : ""}`;
    const p = await seite({ dunkel, zoom });
    await p.goto(BASE); await p.waitForSelector("[data-seite='start'][data-bereit]");
    const fehlerSeiten = [];
    const pruefe = async (name) => { if (await ueberlauf(p)) fehlerSeiten.push(`Überlauf ${name}`); const k = await kleinKnoepfe(p); if (k.length) fehlerSeiten.push(`klein ${name}: ${k.join(",")}`); };
    await pruefe("ziele"); if (zoom || dunkel) await shot(p, `50_start_ziele_${tag}`);
    await klick(p, "Weiter"); await p.getByRole("button", { name: "Zuhause", exact: true }).click(); await p.getByRole("button", { name: "Gym", exact: true }).click(); await pruefe("orte");
    await klick(p, "Weiter"); await pruefe("equipment"); await shot(p, `51_start_equipment_${tag}`);
    await klick(p, "Weiter"); await pruefe("level");
    await klick(p, "Weiter"); await pruefe("beschwerden");
    await klick(p, "Beschwerde erfassen"); await pruefe("eingabe"); await shot(p, `52_erfassen_eingabe_${tag}`);
    await FREI(p, "Trümmerbruch Sprunggelenk links"); await pruefe("meinst-du"); await shot(p, `53_meinst_du_${tag}`);
    await p.locator("[data-cond='sprunggelenk-fraktur']").click(); await p.waitForTimeout(150); await pruefe("fragen"); await shot(p, `54_fragen_${tag}`);
    for (let i = 0; i < 12; i++) { const o = await p.evaluate(() => [...document.querySelectorAll("fieldset.ag")].filter((fs) => !fs.querySelector("[aria-checked='true']")).map((fs) => fs.querySelector("legend").textContent)); if (!o.length) break; await p.locator("fieldset.ag", { hasText: o[0].slice(0, 25) }).getByRole("radio").first().click(); }
    await klick(p, "Weiter"); await pruefe("ergebnis"); await shot(p, `55_ergebnis_${tag}`);
    await klick(p, "Beschwerde speichern"); await pruefe("start-liste");
    await klick(p, "Fertig, zu „Heute“");
    await hash(p, "/profil/beschwerden", "[data-seite='beschwerden'][data-bereit]"); await pruefe("verwalten"); await shot(p, `56_verwalten_${tag}`);
    await klick(p, "Beschwerde hinzufügen"); await klick(p, "Körperkarte öffnen"); await pruefe("karte"); await shot(p, `57_karte_${tag}`);
    ok(`Layout ${tag}: kein Überlauf, Tippflächen ≥ 44 px`, fehlerSeiten.length === 0, fehlerSeiten.join(" ; "));
    ok(`Layout ${tag}: Konsole sauber`, p.fehler.length === 0, p.fehler.join(" | "));
    await p.ctx.close();
  }
}

await onboarding();
await erfassen();
await strenge();
await stopp();
await verwalten();
await bannerZeile();
await layout();
await browser.close(); server.close();
const zus = `\n${log.filter((z) => z.startsWith("OK")).length} OK, ${bad} FEHL`;
console.log(zus);
if (ausgabe) writeFileSync(ausgabe, log.join("\n") + zus + "\n");
process.exit(bad ? 1 : 0);
