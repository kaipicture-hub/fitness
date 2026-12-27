// HA-Panel: Sicherungen, Geräteliste, „Daten in diesem Browser löschen“ – gegen den echten Add-on-Server (Ingress-Simulation).
// Aufruf: node checks/panel_check.mjs <dist mit content/> <screens>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { ADMIN, addonServer, weg } from "../../tests/e2e/sync/umgebung.mjs";
const req = createRequire(import.meta.url);
let pw; try { pw = req("playwright"); } catch { pw = createRequire("/opt/npm-tools/")("playwright"); }
const [dist, shots] = process.argv.slice(2);
mkdirSync(shots, { recursive: true });
let bad = 0, zahl = 0;
const ok = (name, c, d = "") => { zahl++; if (!c) bad++; console.log(`${c ? "OK  " : "FEHL"} ${name}${d ? " – " + d : ""}`); };
const server = await addonServer({ static: resolve(dist) });
const api = async (methode, pfad, body) => (await fetch(server.basis + pfad, { method: methode, headers: { ...ADMIN, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
const browser = await pw.chromium.launch();

async function seite({ dunkel = false, kopf = ADMIN } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light", extraHTTPHeaders: kopf });
  const page = await ctx.newPage(); page.fehler = [];
  page.setDefaultTimeout(20000);
  await page.addInitScript((d) => localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"), dunkel);
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  await page.goto(`${server.basis}/#/einstellungen`);
  await page.locator('[data-bereich="einst-geraet"]').waitFor();
  return page;
}
const karte = '[data-bereich="einst-geraet"]';
const ausstehend = (p, n = 0) => p.waitForFunction((n) => (n === 0 ? window.__fit.sync().getStatus().ausstehend === 0 : window.__fit.sync().getStatus().ausstehend > 0), n);
const synce = async (p) => { await p.evaluate(() => window.__fit.sync().sync()); await ausstehend(p); };
const gewichte = (p) => p.evaluate(() => window.__fit.store.alle("koerperwerte", { sichtbar: true }).map((z) => z.gewicht_kg).sort().join());
const eigeneId = (p) => p.evaluate(() => new Promise((res) => { const o = indexedDB.open("fitness"); o.onsuccess = () => { const r = o.result.transaction("kv").objectStore("kv").get("device_id"); r.onsuccess = () => { o.result.close(); res(r.result); }; }; }));
const bild = async (p, n) => { await p.screenshot({ path: join(shots, `${n}.png`) }); };
const bildKarte = async (p, n) => { await p.locator(karte).screenshot({ path: join(shots, `${n}.png`) }); };
const sheetZu = (p) => p.waitForFunction(() => !document.querySelector("dialog[open]"));
const oeffne = async (p, id) => { const d = p.locator(`${karte} [data-liste="${id}"]`); if (!(await d.evaluate((e) => e.open))) await d.locator("summary").click(); };
const ueberlauf = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); const s = document.querySelector("dialog[open] .sheet-inhalt"); return m.scrollWidth > m.clientWidth + 1 || (!!s && s.scrollWidth > s.clientWidth + 1); });

try {
  const p = await seite();
  await p.evaluate(() => { const s = window.__fit.store; s.setze("settings", "onboarding_fertig", { wert: true }); s.einfuegen("koerperwerte", { datum: "2026-12-01", gewicht_kg: 80 }); localStorage.setItem("hassTokens", "bleibt"); });
  await synce(p);
  const ich = await eigeneId(p);
  const ALT = "0193a1b2-c3d4-7000-8000-00000000beef";
  await api("POST", "/api/v1/devices", { device_id: ALT, name: "Altes Handy", plattform: "android", app_version: "0.9.0", user_schema: 1 });

  // ---------- Geräte
  await oeffne(p, "geraete");
  await p.locator(`${karte} [data-geraet="${ALT}"]`).waitFor();
  const eigen = p.locator(`${karte} [data-geraet="${ich}"]`);
  ok("Geräteliste: eigenes Gerät markiert und ohne „Entfernen“", /dieses Gerät/.test(await eigen.textContent()) && (await eigen.locator("button").count()) === 0);
  ok("Geräteliste: altes Handy mit Art, Zeit, Kennung", /Android-App · zuletzt aktiv .* Kennung beef/.test(await p.textContent(`${karte} [data-geraet="${ALT}"]`)));
  await bildKarte(p, "01_geraete_hell");
  await p.click(`${karte} [data-geraet="${ALT}"] [data-aktion="entfernen"]`);
  await bild(p, "02_entfernen_dialog");
  await p.click('dialog[open] [data-aktion="entfernen-ja"]');
  await p.locator(`${karte} [data-geraet="${ALT}"]`).waitFor({ state: "detached" });
  ok("Entfernen: Gerät weg (auch auf dem Server)", !(await api("GET", "/api/v1/devices")).geraete.some((g) => g.id === ALT));

  // ---------- Sicherungen
  await oeffne(p, "sicherungen");
  await p.locator(`${karte} [data-sicherung]`).first().waitFor();
  const vorher = await p.locator(`${karte} [data-sicherung]`).count();
  await p.click(`${karte} [data-aktion="sichern"]`);
  await p.waitForFunction((n) => document.querySelectorAll("[data-sicherung]").length === n + 1, vorher);
  ok("„Jetzt sichern“: neue Sicherung in der Liste", /von dir angelegt/.test(await p.textContent(`${karte} [data-liste="sicherungen"]`)));
  await bildKarte(p, "03_sicherungen_hell");
  ok("390 px ohne Überlauf", !(await ueberlauf(p)));
  // nach der Sicherung: ein neuer Wert, dann wiederherstellen → echter Rücksprung, der Wert ist danach auf allen Geräten weg
  await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-12-08", gewicht_kg: 79 }));
  await synce(p);
  const epoche = (await api("GET", "/api/v1/info")).epoch;
  const manuell = p.locator(`${karte} [data-sicherung$="_manuell.db"]`);
  await manuell.locator('[data-aktion="wiederherstellen"]').click();
  const ja = p.locator('dialog[open] [data-aktion="restore-ja"]');
  ok("Wiederherstellen: erklärt Rücksprung aller Geräte, Knopf erst nach Häkchen", /verwerfen alle Geräte ihren Stand/.test(await p.textContent("dialog[open]")) && (await ja.getAttribute("aria-disabled")) === "true");
  await ja.dispatchEvent("click");
  ok("Ohne Häkchen passiert nichts", (await api("GET", "/api/v1/info")).epoch === epoche);
  await bild(p, "04_restore_dialog");
  await p.check("dialog[open] .einst-haken");
  await ja.click();
  await p.waitForFunction(() => /wiederhergestellt/i.test(document.body.textContent));
  ok("Wiederhergestellt: neue Epoche, Sicherheitskopie angelegt", (await api("GET", "/api/v1/info")).epoch !== epoche && (await api("GET", "/api/v1/backups")).sicherungen.some((s) => s.grund === "vor_restore"));
  const hinweis = p.locator('.rueckspruch-hinweis[data-rueckspruch="ja"]');
  await hinweis.waitFor();
  await synce(p);
  const serverZeilen = (await api("GET", "/api/v1/export")).rows.filter((r) => r.tbl === "koerperwerte").length;
  ok("Nach Rücksprung: Server und Gerät = Sicherung (neuer Wert kam nicht zurück)", serverZeilen === 1 && (await gewichte(p)) === "80", `${serverZeilen} / ${await gewichte(p)}`);
  ok("Hinweis „Auf Sicherung zurückgesetzt“ mit „Vorherigen Stand speichern“", /Auf Sicherung zurückgesetzt/.test(await hinweis.textContent()) && (await hinweis.locator("button").count()) === 2);
  await bild(p, "04b_rueckspruch_hinweis");
  const [datei] = await Promise.all([p.waitForEvent("download"), hinweis.locator("button", { hasText: "Vorherigen Stand speichern" }).click()]);
  const gesichert = JSON.parse(await (await import("node:fs/promises")).readFile(await datei.path(), "utf8"));
  ok("Lokale Sicherung als Datei: Exportformat mit dem verworfenen Wert", gesichert.format === "fitness-export" && gesichert.zeilen.some((z) => z.data.gewicht_kg === 79) && /^fitness-vor-ruecksprung-/.test(datei.suggestedFilename()), datei.suggestedFilename());
  await hinweis.locator("button", { hasText: "Verstanden" }).click();
  await p.locator('.rueckspruch-hinweis[data-rueckspruch="nein"]').waitFor({ state: "attached" });
  ok("„Verstanden“ blendet den Hinweis aus", await p.locator(".rueckspruch-hinweis").evaluate((e) => e.hidden));

  // ---------- Löschen: ungesendete Änderungen
  await p.route("**/api/v1/**", (r) => r.abort());
  await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-12-15", gewicht_kg: 78 }));
  await ausstehend(p, 1);
  await p.click('[data-aktion="daten-loeschen"]');
  ok("Ungesendet: Warnung, „Erst synchronisieren“, Löschen erst nach Häkchen", /noch nicht gesendet/.test(await p.textContent("dialog[open]")) && (await p.locator('dialog[open] [data-aktion="erst-sync"]').count()) === 1 && (await p.getAttribute('dialog[open] [data-aktion="loeschen-ja"]', "aria-disabled")) === "true");
  ok("Dialog ohne Überlauf", !(await ueberlauf(p)));
  await bild(p, "05_loeschen_ungesendet");
  await p.unroute("**/api/v1/**");
  await p.click('dialog[open] [data-aktion="erst-sync"]');
  await p.waitForFunction(() => document.querySelector('dialog[open] [data-aktion="loeschen-ja"]') && !document.querySelector('dialog[open] [data-aktion="erst-sync"]'));
  ok("Nach „Erst synchronisieren“: keine Warnung, kein Häkchen nötig", (await p.locator("dialog[open] .einst-haken").count()) === 0);
  await bild(p, "06_loeschen_gesendet");
  await p.click('dialog[open] [data-aktion="loeschen-ja"]');
  await p.waitForFunction(() => document.querySelector('[data-seite]')?.getAttribute("data-seite") !== "einstellungen" && window.__fit);
  await sheetZu(p);
  await synce(p);
  const neu = await eigeneId(p);
  ok("Nach Löschen: neue Geräte-ID, Daten kommen aus Home Assistant zurück", neu !== ich && (await gewichte(p)) === "78,80", `${await gewichte(p)}`);
  ok("Fremde Browser-Einträge (Home Assistant) bleiben, Merker weg", await p.evaluate(() => localStorage.getItem("hassTokens") === "bleibt" && localStorage.getItem("fit.loeschen") === null));

  // ---------- Löschen ohne Synchronisieren: Ungesendetes ist weg
  await p.evaluate(() => { location.hash = "#/einstellungen"; });
  await p.locator(karte).waitFor();
  await p.route("**/api/v1/**", (r) => r.abort());
  await p.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-12-20", gewicht_kg: 77 }));
  await ausstehend(p, 1);
  await p.click('[data-aktion="daten-loeschen"]');
  await p.check("dialog[open] .einst-haken");
  await p.click('dialog[open] [data-aktion="loeschen-ja"]');
  await p.waitForFunction(() => window.__fit && document.querySelector('[data-seite="start"]'));
  ok("Offline gelöscht: App startet leer (Einrichtung)", (await gewichte(p)) === "");
  await p.unroute("**/api/v1/**");
  await synce(p);
  ok("Beim nächsten Sync kommt der Serverstand, das Ungesendete nicht", (await gewichte(p)) === "78,80", await gewichte(p));
  ok("Keine Seitenfehler", p.fehler.length === 0, p.fehler.join(" | "));
  await p.context().close();

  // ---------- dunkel + nicht Besitzer (403)
  const d = await seite({ dunkel: true });
  await oeffne(d, "geraete"); await oeffne(d, "sicherungen");
  await d.locator(`${karte} [data-sicherung]`).first().waitFor();
  await d.locator(`${karte} [data-geraet]`).first().waitFor();
  await bildKarte(d, "07_panel_dunkel");
  await d.context().close();
  const f = await seite({ kopf: { "x-remote-user-id": "u-gast", "x-remote-user-name": "gast", "x-remote-user-groups": "system-users" } });
  await oeffne(f, "geraete"); await oeffne(f, "sicherungen");
  await f.waitForFunction(() => document.querySelectorAll('[data-bereich="einst-geraet"] [data-liste] .banner').length === 2);
  ok("Nicht Besitzer: verständlicher Hinweis statt Listen", (await f.textContent(karte)).split("nur der Besitzer").length === 3);
  await bildKarte(f, "08_nicht_besitzer");
  await f.context().close();
} finally {
  await browser.close();
  await server.stoppe?.();
  weg(server.daten);
}
console.log(`${zahl - bad}/${zahl} bestanden`);
process.exit(bad ? 1 : 0);
