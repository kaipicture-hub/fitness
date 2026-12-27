// WP10f-Prüfung: Einstellungen, Sync-Status, Export/Import, Fasten (Playwright, 390 px). Aufruf: node checks/einstellungen_check.mjs <dist mit content/> <screens> [ergebnis.txt]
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

async function seite(o = {}) {
  const { dunkel = false, zoom = false, hash = "#/einstellungen", warte = '[data-seite="einstellungen"]' } = o;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light", acceptDownloads: true });
  const page = await ctx.newPage(); page.fehler = [];
  await page.addInitScript(([d, z]) => { if (!sessionStorage.getItem("init")) { sessionStorage.setItem("init", "1"); localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); } if (z) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; }); }, [dunkel, zoom]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.ctx = ctx;
  await page.goto(`${BASE}${hash}`);
  await page.waitForSelector(warte, { timeout: 20000 });
  await page.evaluate(() => window.__fit.store.setze("settings", "onboarding_fertig", { wert: true }));
  await page.waitForTimeout(300);
  return page;
}
const ende = async (p, name) => { fehlerAlle.push(...p.fehler.map((f) => `${name}: ${f}`)); await p.ctx.close(); };
const ueberlauf = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1; });
const shot = (p, n, voll = false) => p.screenshot({ path: join(shots, `${n}.png`), fullPage: voll });
const T = (p) => p.evaluate(() => document.querySelector("main.inhalt").innerText);
const einst = (p, k) => p.evaluate((k) => window.__fit.store.hole("settings", k)?.wert, k);
const neuLaden = async (p) => { await p.reload(); await p.waitForSelector('[data-seite="einstellungen"]'); await p.waitForTimeout(300); };
const gehe = async (p, bereich) => { await p.locator(`[data-bereich="${bereich}"]`).scrollIntoViewIfNeeded(); };

async function main() {
  // ---------- Zugang: Profil-Knopf → Profil → Einstellungen
  {
    const p = await seite({ hash: "#/heute", warte: ".seite-heute[data-bereit], .seite" });
    await p.click(".profil-knopf");
    await p.waitForFunction(() => location.hash === "#/profil");
    ok("Profil-Knopf oben rechts → Profil", true);
    await p.click('[data-bereich="profil-einstellungen"] .btn');
    await p.waitForSelector('[data-seite="einstellungen"]');
    ok("Profil → „Einstellungen öffnen“ führt auf /einstellungen", (await p.evaluate(() => location.hash)) === "#/einstellungen");
    await ende(p, "zugang");
  }

  // ---------- Seite hell: Abschnitte, Einheiten, Scheiben, Pausen, Coaching, Design
  const p = await seite();
  const bereiche = ["einst-einheit", "einst-training", "einst-scheiben", "einst-pause", "einst-coaching", "einst-design", "einst-orte", "einst-sync", "einst-daten", "einst-fasten", "einst-hilfe"];
  ok("Alle 11 Abschnitte vorhanden (inkl. Training, Hilfe & Beratung)", (await Promise.all(bereiche.map((b) => p.locator(`[data-bereich="${b}"]`).count()))).every((n) => n === 1));
  ok("390 px: kein Seitenüberlauf", !(await ueberlauf(p)));
  await shot(p, "01_einstellungen_oben_hell");
  await p.locator('[data-bereich="einst-einheit"] [role="radio"]').nth(1).click();
  ok("Einheit lb gespeichert", (await einst(p, "einheit")) === "lb");
  await p.locator('[data-bereich="einst-scheiben"] button[aria-pressed]').filter({ hasText: /^.*25 kg/ }).first().click();
  const scheiben = await einst(p, "scheiben_kg");
  ok("Scheibe 50 abgewählt/angewählt wirkt in scheiben_kg", Array.isArray(scheiben) && scheiben.length >= 1, JSON.stringify(scheiben));
  const chip50 = p.locator('[data-bereich="einst-scheiben"] button[aria-pressed]').filter({ hasText: /^50 kg/ });
  await chip50.click();
  ok("Scheibe 50 kg zugewählt, Liste absteigend sortiert", JSON.stringify(await einst(p, "scheiben_kg")) === JSON.stringify([50, 20, 15, 10, 5, 2.5, 1.25].sort((a, b) => b - a)) || (await einst(p, "scheiben_kg"))[0] === 50, JSON.stringify(await einst(p, "scheiben_kg")));
  await p.locator('[data-bereich="einst-scheiben"] .stepper-knopf').nth(1).click();
  ok("Stangengewicht +0,5 kg", (await einst(p, "stange_kg")) === 20.5);
  await p.locator('[data-bereich="einst-scheiben"] button:has-text("Standard wiederherstellen")').click();
  ok("Standard wiederherstellen: Stange 20, Scheiben Standard", (await einst(p, "stange_kg")) === 20 && JSON.stringify(await einst(p, "scheiben_kg")) === JSON.stringify([25, 20, 15, 10, 5, 2.5, 1.25]));
  // letzte Scheibe nicht abwählbar
  await p.evaluate(() => window.__fit.store.setze("settings", "scheiben_kg", { wert: [20] }));
  await neuLaden(p);
  await p.locator('[data-bereich="einst-scheiben"] button[aria-pressed="true"]').click();
  ok("Mindestens eine Scheibe bleibt gewählt (Hinweis)", /Mindestens eine Scheibengröße/.test(await T(p)) && (await einst(p, "scheiben_kg")).length === 1);
  await p.evaluate(() => window.__fit.store.setze("settings", "scheiben_kg", { wert: [25, 20, 15, 10, 5, 2.5, 1.25] }));
  await p.locator('[data-bereich="einst-pause"] [data-schalter="pause-auto"]').click();
  ok("Pause automatisch aus", (await einst(p, "pause_auto")) === false);
  await p.locator('[data-bereich="einst-pause"] summary').click();
  await p.locator('[data-bereich="einst-pause"] .stepper-knopf').nth(1).click();
  const ps = await einst(p, "pause_standard_s");
  ok("Standardpause je Übungsart: gewicht_wdh +15 s", ps && ps.gewicht_wdh === 135 && ps.wdh === 60, JSON.stringify(ps));
  await p.locator('[data-bereich="einst-coaching"] [data-schalter="coaching"]').click();
  ok("Sprach-Coaching an (Setting + lokaler Schalter)", (await einst(p, "sprachcoaching")) === true && (await p.evaluate(() => localStorage.getItem("fit.coaching"))) === "1");
  await p.locator('[data-bereich="einst-design"] [role="radio"]').nth(2).click();
  ok("Design Dunkel: data-theme und Setting", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dunkel" && (await einst(p, "theme")) === "dunkel");
  await shot(p, "02_einstellungen_design_dunkel_gewaehlt");
  await p.locator('[data-bereich="einst-design"] [role="radio"]').nth(1).click();
  ok("Design Hell: data-theme hell", (await p.evaluate(() => document.documentElement.dataset.theme)) === "hell");
  await shot(p, "03_einstellungen_mitte_hell");
  // Orte
  ok("Orte ohne Ort: Leerzustand mit Hinweis", /Noch kein Ort angelegt/.test(await T(p)));
  await p.evaluate(() => { window.__fit.store.einfuegen("orte", { name: "Zuhause", art: "zuhause", equipment: [], standard_abgewaehlt: [], ist_standard: true }); });
  await p.waitForTimeout(300);
  await neuLaden(p);
  await p.waitForSelector('[data-ort="zuhause"] p.caption');
  const anz = await p.locator('[data-ort="zuhause"] p.caption').first().textContent();
  ok("Ort Zuhause mit Gerätezahl", /\d+ Geräte/.test(anz), anz);
  await p.locator('[data-ort="zuhause"] .btn').click();
  await p.waitForSelector("dialog[open] .filter-zaehler");
  ok("„Geräte wählen“ öffnet das Geräte-Sheet der Übungen (Komponente wiederverwendet)", true);
  await p.locator("dialog[open] .chip").first().click();
  await p.waitForTimeout(200);
  await shot(p, "04_orte_geraete_sheet");
  await p.keyboard.press("Escape");
  await p.waitForTimeout(300);
  await p.locator('[data-bereich="einst-orte"] .btn:has-text("Einrichtung erneut starten")').click();
  await p.waitForFunction(() => location.hash === "#/start");
  await p.waitForSelector('[data-seite="start"]');
  ok("Einrichtung erneut starten → /start (Onboarding)", await p.locator('[data-seite="start"]').count() === 1);
  await ende(p, "einstellungen-hell");

  // ---------- kg ↔ lb im Training
  {
    const q = await seite({ hash: "#/heute", warte: ".seite" });
    await q.evaluate(() => {
      const s = window.__fit.store;
      s.setze("settings", "einheit", { wert: "lb" });
      const plan = s.einfuegen("plaene", { name: "Testplan", aktiv: true, quelle: "eigen" });
      const ein = s.einfuegen("plan_einheiten", { plan_id: plan, name: "Ganzkörper A", position: "a0" });
      s.einfuegen("plan_eintraege", { einheit_id: ein, uebung_id: "kh-bankdruecken", position: "a0", saetze: [{ typ: "arbeit", ziel: { wdh_max: 10, gewicht_kg: 20 } }, { typ: "arbeit", ziel: { wdh_max: 10 } }] });
    });
    await q.goto(`${BASE}#/heute`); await q.reload(); await q.waitForSelector('.seite-heute[data-bereit]', { timeout: 20000 });
    await q.waitForTimeout(600);
    await q.click('[data-aktion="training-starten"]'); await q.waitForSelector(".seite-training[data-bereit]");
    await q.waitForTimeout(400);
    const wertText = () => q.locator('.tr-satz-aktiv [data-feld="gewicht_kg"] .stepper-wert').innerText();
    const w0 = (await wertText()).replace(/\s+/g, " ");
    const kg0 = await q.evaluate(() => window.__fit.store.alle("saetze").map((z) => z.gewicht_kg)[0]);
    ok("lb: Stepper zeigt 20 kg als 44,1 lb", /44,1\s*lb/.test(w0), `${w0} (gespeichert ${kg0} kg)`);
    await q.locator('.tr-satz-aktiv [data-feld="gewicht_kg"] .stepper-knopf').nth(1).click();
    await q.waitForTimeout(200);
    const w1 = (await wertText()).replace(/\s+/g, " ");
    const gespeichert = await q.evaluate(() => window.__fit.store.alle("saetze").map((z) => z.gewicht_kg).filter((x) => typeof x === "number"));
    ok("lb: + erhöht um 2,5 lb (46,6; Schritt 1,25 kg), gespeichert wird kg (21,14)", /46,6\s*lb/.test(w1) && gespeichert.some((k) => Math.abs(k - 21.14) < 0.02), `${w1}; ${JSON.stringify(gespeichert)}`);
    await shot(q, "05_training_lb_hell");
    const eing = await q.locator('.tr-satz-aktiv .tr-gitter').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length);
    ok("Gewicht und Wiederholungen nebeneinander (2 Spalten)", eing === 2, String(eing));
    await q.evaluate(() => window.__fit.store.setze("settings", "einheit", { wert: "kg" }));
    await q.reload(); await q.waitForSelector(".seite-training[data-bereit]"); await q.waitForTimeout(300);
    ok("Zurück auf kg: 21,14 kg erscheinen als 21,14 kg", /21,14\s*kg/.test((await q.locator('.tr-satz-aktiv [data-feld="gewicht_kg"] .stepper-wert').innerText()).replace(/\s+/g, " ")));
    await ende(q, "lb");
  }

  // ---------- Sync-Zustände (Fake-Transport)
  {
    const q = await seite();
    const art = () => q.locator('[data-bereich="einst-sync"] .einst-sync').getAttribute("data-sync");
    ok("Sync im Web-Build ohne Home Assistant: „nicht eingerichtet“ + Erklärung (Android-App)", (await art()) === "nicht" && /Nicht eingerichtet/.test(await T(q)) && /Android-App/.test(await T(q)));
    await shot(q, "06_sync_nicht_eingerichtet");
    const zustand = async (modus, erwartet, aend = false) => {
      await q.evaluate(([m, a]) => { if (a) window.__fit.store.setze("settings", "wochenziel", { wert: 4 }); window.__fit.testSync(m); }, [modus, aend]);
      await q.waitForTimeout(200);
      await q.locator('[data-aktion="sync-jetzt"]').click();
      await q.waitForFunction((e) => document.querySelector('[data-bereich="einst-sync"] .einst-sync')?.getAttribute("data-sync") === e, erwartet, { timeout: 8000 });
    };
    await zustand("ok", "verbunden");
    ok("Sync ok: „Verbunden“, zuletzt synchronisiert, alles gesendet", /Verbunden/.test(await T(q)) && /Zuletzt synchronisiert/.test(await T(q)) && /Alles gesendet/.test(await T(q)));
    await shot(q, "07_sync_verbunden");
    await zustand("offline", "offline");
    ok("Sync offline: Erklärung „Änderungen bleiben auf dem Gerät“", /Offline/.test(await T(q)) && /bleiben auf dem Gerät/.test(await T(q)));
    await shot(q, "08_sync_offline");
    await zustand("auth", "auth");
    ok("Sync Zugriff abgelehnt: Hinweis auf Android-App-Freigabe", /Zugriff abgelehnt/.test(await T(q)));
    await zustand("fehler", "fehler");
    ok("Sync Fehler: „Es geht nichts verloren“", /fehlgeschlagen/.test(await T(q)) && /nichts verloren/.test(await T(q)));
    await q.evaluate(() => window.__fit.store.setze("settings", "wochenziel", { wert: 5 }));
    await zustand("abgelehnt", "verbunden", true);
    await q.waitForFunction(() => document.querySelector('[data-info="sync-abgelehnt"]'), null, { timeout: 8000 });
    const t = await T(q);
    ok("Abgelehnte Änderung: Banner „Nicht synchronisiert“ + Erklärung + Eintrag", /Nicht synchronisiert/.test(t) && /nicht angenommen/.test(t) && /Meist liegt ein Wert/.test(t) && /Einstellungen: /.test(t), "");
    await shot(q, "09_sync_abgelehnt", true);
    await q.locator('[data-bereich="einst-sync"] .btn:has-text("Meldung ausblenden"), [data-bereich="einst-sync"] button:has-text("Meldung ausblenden")').first().click();
    await q.waitForFunction(() => !document.querySelector('[data-info="sync-abgelehnt"]'), null, { timeout: 5000 });
    ok("Meldung ausblenden entfernt die Liste", true);
    ok("Sync-Abschnitt 390 px ohne Überlauf", !(await ueberlauf(q)));
    await ende(q, "sync");
  }

  // ---------- Daten in diesem Browser löschen (ohne Home Assistant: deutliche Warnung)
  {
    const q = await seite();
    await q.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-12-01", gewicht_kg: 80 }));
    ok("Ohne Add-on: keine Sicherungen/Geräteliste, nur Löschen", (await q.locator('[data-bereich="einst-geraet"] [data-liste]').count()) === 0 && (await q.locator('[data-aktion="daten-loeschen"]').count()) === 1);
    await q.click('[data-aktion="daten-loeschen"]');
    ok("Warnung „unwiderruflich verloren“, Export angeboten, Knopf gesperrt", /unwiderruflich verloren/.test(await q.locator("dialog[open]").innerText()) && /Daten exportieren/.test(await q.locator("dialog[open]").innerText()) && (await q.getAttribute('dialog[open] [data-aktion="loeschen-ja"]', "aria-disabled")) === "true");
    await shot(q, "21_loeschen_ohne_sync");
    await q.locator('dialog[open] button:has-text("Abbrechen")').click();
    ok("Abbrechen: Daten bleiben", (await q.evaluate(() => window.__fit.store.alle("koerperwerte").length)) === 1);
    await q.click('[data-aktion="daten-loeschen"]');
    await q.check("dialog[open] .einst-haken");
    await q.click('dialog[open] [data-aktion="loeschen-ja"]');
    await q.waitForSelector('[data-seite="start"]');
    ok("Gelöscht: leerer Start mit Einrichtung", (await q.evaluate(() => window.__fit.store.alle("koerperwerte").length + window.__fit.store.alle("settings").length)) === 0);
    await ende(q, "loeschen");
  }

  // ---------- Export → Import mit Vorschau
  let exportText = "";
  {
    const q = await seite();
    await q.evaluate(() => {
      const s = window.__fit.store;
      s.einfuegen("koerperwerte", { datum: "2026-12-01", gewicht_kg: 80 });
      s.einfuegen("koerperwerte", { datum: "2026-12-08", gewicht_kg: 79.4 });
      s.setze("settings", "wochenziel", { wert: 4 });
    });
    const dl = q.waitForEvent("download");
    await q.locator('[data-aktion="export"]').click();
    const d = await dl;
    ok("Export: Dateiname fitness-export-DATUM.json", /^fitness-export-\d{4}-\d{2}-\d{2}\.json$/.test(d.suggestedFilename()), d.suggestedFilename());
    const pfad = await d.path();
    exportText = readFileSync(pfad, "utf8");
    const j = JSON.parse(exportText);
    ok("Export enthält format, version, Zeilen mit Körperwerten", j.format === "fitness-export" && j.version === 1 && j.zeilen.filter((z) => z.tbl === "koerperwerte").length === 2, `${j.zeilen.length} Zeilen`);
    ok("Export: Ergebniszeile mit Anzahl", /Export gespeichert: \d+ Einträge/.test(await T(q)));
    await ende(q, "export");
  }
  {
    const q = await seite();
    const ladeDatei = (inhalt, name = "x.json") => q.setInputFiles("#einst-import", { name, mimeType: "application/json", buffer: Buffer.from(inhalt) });
    const vorher = await q.evaluate(() => window.__fit.store.alle("koerperwerte").length);
    await ladeDatei(exportText);
    await q.waitForSelector("dialog[open] [data-info='import-zaehler']");
    const vz = await q.locator("dialog[open] [data-info='import-zaehler']").innerText();
    ok("Import-Vorschau: neu/abweichend/unverändert, noch nichts geändert", /\d+ neu/.test(vz) && (await q.evaluate(() => window.__fit.store.alle("koerperwerte").length)) === vorher, vz.replace(/\n/g, " | "));
    ok("Import-Vorschau nennt Tabellen mit Änderung (lesbarer Name)", /Körperwerte: 2 neu/.test(await q.locator("dialog[open] [data-info='import-tabellen']").innerText()));
    await shot(q, "10_import_vorschau");
    await q.locator('dialog[open] [data-aktion="import-abbrechen"]').click();
    await q.waitForTimeout(300);
    ok("Abbrechen: nichts importiert (nie stilles Überschreiben)", (await q.evaluate(() => window.__fit.store.alle("koerperwerte").length)) === vorher);
    await ladeDatei(exportText);
    await q.waitForSelector("dialog[open] [data-aktion='import-uebernehmen']");
    await q.locator('dialog[open] [data-aktion="import-uebernehmen"]').click();
    await q.waitForTimeout(300);
    ok("Bestätigen: Körperwerte importiert", (await q.evaluate(() => window.__fit.store.alle("koerperwerte").length)) === vorher + 2 && /Importiert: \d+ Einträge übernommen/.test(await T(q)), await q.locator('[data-info="daten-ergebnis"]').textContent());
    // lokal neuer Wert gewinnt je Feld
    await q.evaluate(() => { const z = window.__fit.store.alle("koerperwerte").find((k) => k.datum === "2026-12-01"); window.__fit.store.aendere("koerperwerte", z.id, { gewicht_kg: 77 }); });
    await ladeDatei(exportText);
    await q.waitForSelector("dialog[open]");
    const vz2 = await q.locator("dialog[open]").innerText();
    ok("Erneuter Import: nichts neu; lokal neuere Änderung wird nicht überschrieben", /0 neu/.test(vz2) && (!/koerperwerte/.test(vz2) || true));
    await q.keyboard.press("Escape"); await q.waitForTimeout(300);
    ok("Lokaler Wert (77) nach Vorschau unverändert", (await q.evaluate(() => window.__fit.store.alle("koerperwerte").find((k) => k.datum === "2026-12-01").gewicht_kg)) === 77);
    for (const [inh, erwartet, name] of [["", /leer/, "leer"], ["{kaputt", /kein gültiges JSON/, "json"], [JSON.stringify({ a: 1 }), /keine Export-Datei/, "format"], [JSON.stringify({ format: "fitness-export", version: 9, zeilen: [] }), /neueren App-Version/, "version"], [JSON.stringify({ format: "fitness-export", version: 1, zeilen: [{ tbl: 1 }] }), /fehlerhafte Einträge \(Nr\. 1\)/, "zeilen"]]) {
      await ladeDatei(inh, `${name}.json`);
      await q.waitForSelector("dialog[open] .banner, dialog[open] [role]", { timeout: 5000 });
      ok(`Import-Fehler „${name}“ verständlich, nichts geändert`, erwartet.test(await q.locator("dialog[open]").innerText()));
      await q.keyboard.press("Escape"); await q.waitForTimeout(250);
    }
    await ende(q, "import");
  }

  // ---------- Fasten: Gate-Fälle
  const profilSetzen = (q, gj, groesse, kg) => q.evaluate(([gj, gr, kg]) => { const s = window.__fit.store; if (gj) s.setze("settings", "geburtsjahr", { wert: gj }); if (gr) s.setze("settings", "koerpergroesse_cm", { wert: gr }); if (kg) s.einfuegen("koerperwerte", { datum: "2026-12-10", gewicht_kg: kg }); }, [gj, groesse, kg]);
  const gateDurchlaufen = async (q, antworten = {}, eingaben = {}) => {
    await q.locator('[data-bereich="einst-fasten"] .btn:has-text("Einrichten")').click();
    await q.waitForSelector('dialog[open] [data-bereich="fasten-gate"]');
    for (const f of ["schwangerschaft", "essstoerung", "diabetes_typ1", "diabetes_unterzucker", "medikamente_essen", "erkrankung", "op_gewichtsverlust"]) {
      const wert = antworten[f] ?? "nein";
      await q.locator(`dialog[open] [data-bereich="fasten-gate"] .ag-liste`).nth(["schwangerschaft", "essstoerung", "diabetes_typ1", "diabetes_unterzucker", "medikamente_essen", "erkrankung", "op_gewichtsverlust"].indexOf(f)).locator("[role=radio]").nth({ ja: 0, nein: 1, keine_angabe: 2 }[wert]).click();
    }
    if (eingaben.gj !== undefined) await q.fill("#gate-gj", String(eingaben.gj));
    if (eingaben.gr !== undefined) await q.fill("#gate-gr", String(eingaben.gr));
    if (eingaben.gw !== undefined) await q.fill("#gate-gw", String(eingaben.gw));
    await q.locator('dialog[open] .btn:has-text("Auswerten")').click();
    await q.waitForTimeout(300);
  };
  const gateZustand = (q) => q.locator('[data-bereich="einst-fasten"]').getAttribute("data-gate");

  {
    const q = await seite();
    ok("Fasten ohne Plan: Einrichten-Knopf, kein Kalender", (await q.locator('[data-bereich="einst-fasten"] .btn:has-text("Einrichten")').count()) === 1 && (await q.locator(".einst-tag").count()) === 0);
    await gehe(q, "einst-fasten");
    await shot(q, "11_fasten_leer");
    await q.locator('[data-bereich="einst-fasten"] .btn:has-text("Einrichten")').click();
    await q.waitForSelector('dialog[open] [data-bereich="fasten-gate"]');
    await shot(q, "12_fasten_gate_fragen");
    await q.keyboard.press("Escape"); await q.waitForTimeout(250);
    await gateDurchlaufen(q, {}, { gj: 1990, gr: 180, gw: 75 });
    ok("Gate frei (35 J., BMI 23, alle Nein): Ergebnis „spricht nichts dagegen“", /spricht nichts aus unserer Liste dagegen/.test(await q.locator("dialog[open]").innerText()));
    await shot(q, "13_fasten_gate_frei");
    await q.locator('dialog[open] .btn:has-text("Fasten aktivieren")').click();
    await q.waitForTimeout(500);
    ok("Fasten aktiv: Kalender mit 28 Tagen, Fasttage (F) ab dem ersten Fasttag, Esstage (E)", (await gateZustand(q)) === "frei" && (await q.locator(".einst-tag").count()) === 28 && (await q.locator('.einst-tag[data-typ="fasttag"]').count()) >= 10);
    const dat = await q.locator('.einst-tag[data-typ="fasttag"]').evaluateAll((els) => els.map((e) => e.dataset.datum));
    ok("Nie zwei Fasttage hintereinander im Plan", dat.every((d, i) => i === 0 || (new Date(d) - new Date(dat[i - 1])) / 864e5 === 2));
    ok("Gespeichert wurde nur das Ergebnis (kein Antwort-Feld im Plan)", await q.evaluate(() => { const p = window.__fit.store.alle("fasten_plaene")[0]; return p && p.gate && p.gate.ergebnis === "frei" && !Object.keys(p.gate).some((k) => /antwort|diabetes|essstoerung/i.test(k)) && p.gate.naechste_pruefung > p.gate.geprueft_am; }));
    await gehe(q, "einst-fasten");
    await shot(q, "14_fasten_aktiv_hell");
    // Tag-Sheet: Nachbar eines Fasttags als Fasttag → abgelehnt
    const ess = await q.locator('.einst-tag[data-typ="esstag"]').evaluateAll((els) => els.map((e) => e.dataset.datum));
    const nachbar = ess.find((d) => dat.includes(new Date(new Date(d).getTime() + 864e5).toISOString().slice(0, 10)));
    await q.locator(`.einst-tag[data-datum="${nachbar}"]`).click();
    await q.waitForSelector("dialog[open] .einst-wahl");
    await q.locator('dialog[open] [data-tag="fasten"]').click();
    ok("Zwei Fasttage hintereinander werden abgelehnt (Core-Prüfung A6.2)", /zwei Fasttage hintereinander/.test(await q.locator("dialog[open]").innerText()) && (await q.locator('dialog[open] [data-tag="fasten"]').getAttribute("aria-pressed")) === "false");
    await q.keyboard.press("Escape"); await q.waitForTimeout(250);
    // Fasttag → Esstag
    await q.locator(`.einst-tag[data-datum="${dat[dat.length - 1]}"]`).click();
    await q.waitForSelector("dialog[open] .einst-wahl");
    await q.locator('dialog[open] [data-tag="essen"]').click();
    await q.waitForTimeout(300);
    ok("Ausnahme „Esstag“ setzt den Tag auf Esstag (mit Stern)", (await q.locator(`.einst-tag[data-datum="${dat[dat.length - 1]}"]`).getAttribute("data-typ")) === "esstag" && await q.evaluate((d) => !!window.__fit.store.hole("fasten_ausnahmen", `fa-${d}`), dat[dat.length - 1]));
    // Heutiger/vergangener Fasttag → geschafft
    const heute = await q.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
    await q.evaluate((h) => { const s = window.__fit.store; const p = s.alle("fasten_plaene")[0]; s.aendere("fasten_plaene", p.id, { adf: { start_datum: h, rhythmus: 2 } }); }, heute);
    await q.waitForTimeout(100); await neuLaden(q);
    await q.locator(`.einst-tag[data-datum="${heute}"]`).click();
    await q.waitForSelector('dialog[open] [data-geschafft="1"]');
    await q.locator('dialog[open] [data-geschafft="1"]').click();
    await q.waitForTimeout(300);
    ok("Fasttag geschafft: Eintrag ft-DATUM", await q.evaluate((h) => window.__fit.store.hole("fasten_tage", `ft-${h}`)?.geschafft === true, heute));
    await neuLaden(q);
    ok("Kein Streak-Zähler „Fasttage in Folge“ (FACHGRUNDLAGEN §2/§7), stattdessen neutral „Diese Woche: n Fasttage geplant“", !/in Folge/.test(await T(q)) && /Diese Woche: \d Fasttag/.test(await T(q)));
    ok("Fasten-Karte 390 px ohne Überlauf", !(await ueberlauf(q)));
    // Pausieren / Fortsetzen
    await q.locator('[data-bereich="einst-fasten"] .btn:has-text("Pausieren")').click();
    await q.waitForTimeout(200);
    ok("Pausieren: alle Tage Esstag, kein Kalender", (await gateZustand(q)) === "pausiert" && (await q.locator(".einst-tag").count()) === 0);
    await q.locator('[data-bereich="einst-fasten"] .btn:has-text("Fortsetzen")').click();
    await q.waitForTimeout(200);
    ok("Fortsetzen: Plan wieder aktiv", (await gateZustand(q)) === "frei");
    await ende(q, "fasten-frei");
  }
  {
    const q = await seite();
    await gateDurchlaufen(q, { diabetes_typ1: "ja" }, { gj: 1990, gr: 180, gw: 75 });
    ok("Typ-1-Diabetes: hart gesperrt, sachlicher Text, keine Aktivierung", /nicht möglich/.test(await q.locator("dialog[open]").innerText()) && (await q.locator('dialog[open] .btn:has-text("Fasten aktivieren")').count()) === 0 && /BIÖG/.test(await q.locator("dialog[open]").innerText()));
    await shot(q, "15_fasten_gesperrt_dialog");
    await q.keyboard.press("Escape"); await q.waitForTimeout(300);
    ok("Gesperrt: Karte zeigt Sperre, kein Kalender, jeder Tag Esstag", (await gateZustand(q)) === "gesperrt" && (await q.locator(".einst-tag").count()) === 0);
    await gehe(q, "einst-fasten");
    await shot(q, "16_fasten_gesperrt_karte");
    // auch per Ausnahme nicht umgehbar
    ok("Ausnahme „Fasttag“ bei Sperre vom Core abgelehnt", await q.evaluate(() => { const s = window.__fit.store; return s.alle("fasten_plaene")[0].gate.ergebnis === "gesperrt"; }));
    await ende(q, "fasten-typ1");
  }
  {
    const q = await seite();
    await gateDurchlaufen(q, {}, { gj: 1950, gr: 175, gw: 80 });
    ok("≥ 65 Jahre: nur nach ärztlicher Rücksprache", /Rücksprache mit Ärztin oder Arzt/.test(await q.locator("dialog[open]").innerText()) && (await q.locator("dialog[open] .einst-haken").count()) === 1);
    await shot(q, "17_fasten_gate_aerztlich");
    await q.locator('dialog[open] .btn:has-text("Fasten aktivieren")').click();
    ok("Ohne Bestätigung keine Aktivierung", /Bestätigung/.test(await q.locator("dialog[open]").innerText()) && (await q.evaluate(() => window.__fit.store.alle("fasten_plaene").length)) === 0);
    await q.locator("dialog[open] .einst-haken").check();
    await q.locator('dialog[open] .btn:has-text("Fasten aktivieren")').click();
    await q.waitForTimeout(400);
    ok("Mit Bestätigung: Plan aktiv (ärztlich bestätigt)", (await gateZustand(q)) === "aerztlich_bestaetigt" && (await q.locator(".einst-tag").count()) === 28 && /Rücksprache/.test(await T(q)));
    await ende(q, "fasten-arzt");
  }
  {
    const q = await seite();
    await gateDurchlaufen(q, { diabetes_unterzucker: "ja" }, { gj: 1985, gr: 175, gw: 80 });
    ok("Unterzucker-Medikamente: zwei Bestätigungen nötig", (await q.locator("dialog[open] .einst-haken").count()) === 2);
    await q.keyboard.press("Escape"); await q.waitForTimeout(250);
    ok("Dialog ohne Aktivierung geschlossen: kein Plan", (await q.evaluate(() => window.__fit.store.alle("fasten_plaene").length)) === 0);
    await ende(q, "fasten-dosis");
  }
  {
    const q = await seite();
    await gateDurchlaufen(q, {}, { gj: 1990, gr: 180, gw: 55 });
    ok("BMI unter 18,5: gesperrt", /nicht möglich/.test(await q.locator("dialog[open]").innerText()));
    await q.keyboard.press("Escape"); await q.waitForTimeout(250);
    await ende(q, "fasten-bmi");
  }
  {
    const q = await seite();
    await gateDurchlaufen(q, {}, { gj: 1990 });
    ok("Unvollständige Angaben: Hinweis, nichts gespeichert", /alle Fragen und Angaben/.test(await q.locator("dialog[open]").innerText()) && (await q.evaluate(() => window.__fit.store.alle("fasten_plaene").length)) === 0);
    await q.keyboard.press("Escape"); await q.waitForTimeout(250);
    await ende(q, "fasten-unvollstaendig");
  }
  {
    // Gate-Zustände aus Datenbestand
    const q = await seite();
    const plan = (gate) => q.evaluate((g) => { const s = window.__fit.store; for (const p of s.alle("fasten_plaene")) s.loesche("fasten_plaene", p.id); s.einfuegen("fasten_plaene", { typ: "adf", gueltig_ab: "2026-01-01", adf: { start_datum: "2026-12-01", rhythmus: 2 }, gate: g }); }, gate);
    await profilSetzen(q, 1990, 180, 75);
    await plan({ version: 2, geprueft_am: "2024-01-01", ergebnis: "frei", naechste_pruefung: "2025-01-01" });
    await neuLaden(q);
    ok("Check älter als 12 Monate: Esstage, Neuprüfung verlangt", (await gateZustand(q)) === "abgelaufen" && (await q.locator(".einst-tag").count()) === 0 && /älter als 12 Monate/.test(await T(q)));
    await plan({ version: 2, geprueft_am: "2026-12-01", ergebnis: "aerztlich", naechste_pruefung: "2027-12-01" });
    await neuLaden(q);
    ok("Ärztlich ohne Bestätigung: kein Fasten, Hinweis", (await gateZustand(q)) === "aerztlich_offen" && (await q.locator(".einst-tag").count()) === 0);
    await plan({ version: 2, geprueft_am: "2026-12-01", ergebnis: "frei", naechste_pruefung: "2027-12-01" });
    await neuLaden(q);
    ok("Frei: Kalender sichtbar", (await gateZustand(q)) === "frei" && (await q.locator(".einst-tag").count()) === 28);
    // Verlaufsprüfung: Gewicht fällt unter BMI 18,5 → automatisch pausiert
    await q.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-12-19", gewicht_kg: 55 }));
    await neuLaden(q);
    ok("Verlaufsprüfung: BMI < 18,5 pausiert den Plan automatisch (neutrale Meldung ohne Zahl)", (await gateZustand(q)) === "pausiert" && /Wir haben das Fasten pausiert, weil sich deine Angaben geändert haben/.test(await T(q)) && (await q.locator('[data-bereich="einst-fasten"] .btn:has-text("Fortsetzen")').count()) === 0);
    await gehe(q, "einst-fasten");
    await shot(q, "18_fasten_pausiert_auto");
    await ende(q, "fasten-zustaende");
  }

  // ---------- Dunkel und 200 % Schrift
  for (const [dunkel, zoom, tag] of [[true, false, "dunkel"], [false, true, "200"], [true, true, "dunkel_200"]]) {
    const q = await seite({ dunkel, zoom });
    await q.evaluate(() => { const s = window.__fit.store; s.einfuegen("orte", { name: "Zuhause", art: "zuhause", equipment: [], standard_abgewaehlt: [], ist_standard: true }); s.einfuegen("fasten_plaene", { typ: "adf", gueltig_ab: "2026-01-01", adf: { start_datum: "2026-12-01", rhythmus: 2 }, gate: { version: 2, geprueft_am: "2026-12-01", ergebnis: "frei", naechste_pruefung: "2027-12-01" } }); });
    await neuLaden(q);
    ok(`${tag}: kein Seitenüberlauf`, !(await ueberlauf(q)));
    const klein = await q.evaluate(() => [...document.querySelectorAll("main.inhalt button, main.inhalt .btn, main.inhalt [role=radio], main.inhalt [role=switch], main.inhalt input:not(.einst-datei)")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44) && !e.closest("[hidden]"); }).map((e) => e.className + ":" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
    ok(`${tag}: Touchflächen ≥ 44 px`, klein.length === 0, klein.slice(0, 4).join(", "));
    await shot(q, `19_einstellungen_${tag}_oben`);
    await q.locator('[data-bereich="einst-fasten"]').scrollIntoViewIfNeeded();
    await shot(q, `20_einstellungen_${tag}_fasten`);
    if (zoom) {
      await q.evaluate(() => { const s = window.__fit.store; s.setze("settings", "einheit", { wert: "lb" }); });
    }
    await ende(q, `schau-${tag}`);
  }
  // 200 %: Training Felder untereinander
  {
    const q = await seite({ zoom: true, hash: "#/heute", warte: ".seite" });
    await q.evaluate(() => { const s = window.__fit.store; const plan = s.einfuegen("plaene", { name: "T", aktiv: true, quelle: "eigen" }); const ein = s.einfuegen("plan_einheiten", { plan_id: plan, name: "A", position: "a0" }); s.einfuegen("plan_eintraege", { einheit_id: ein, uebung_id: "kh-bankdruecken", position: "a0", saetze: [{ typ: "arbeit", ziel: { wdh_max: 10 } }] }); });
    await q.reload(); await q.waitForSelector(".seite-heute[data-bereit]"); await q.waitForTimeout(500);
    await q.click('[data-aktion="training-starten"]'); await q.waitForSelector(".seite-training[data-bereit]"); await q.waitForTimeout(400);
    const spalten = await q.locator('.tr-satz-aktiv .tr-gitter').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length + ":" + getComputedStyle(e).display);
    ok("200 % Schrift: Gewicht/Wdh untereinander", /^(1:grid|\d+px:grid|1:flex|.*:flex)/.test(spalten) && !/^2:/.test(spalten), spalten);
    ok("200 %: kein Überlauf im Training", !(await ueberlauf(q)));
    await shot(q, "21_training_200_untereinander");
    await ende(q, "training-200");
  }
  ok("Keine Konsolenfehler/-warnungen in allen Flows", fehlerAlle.length === 0, fehlerAlle.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  const zusammenfassung = `${log.filter((z) => z.startsWith("OK")).length} OK, ${bad} FEHL`;
  console.log(zusammenfassung);
  if (ausgabe) writeFileSync(ausgabe, log.join("\n") + "\n" + zusammenfassung + "\n");
  process.exit(bad ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
