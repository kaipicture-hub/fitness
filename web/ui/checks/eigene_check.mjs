// Eigene Übungen: Anlegen/Bearbeiten/Löschen, Liste (Filter „Eigene“), Suche, Detail, Beschwerden („Nicht geprüft“, nie „Passt“),
// Plan-Picker, Training, Verlauf/Rekorde. Screens 390 px hell/dunkel.
// Aufruf: node checks/eigene_check.mjs <dist-ordner mit content/> <screens-ordner>
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
const req = createRequire(import.meta.url);
let pw; try { pw = req("playwright"); } catch { pw = createRequire("/opt/npm-tools/")("playwright"); }
const [dist, shots] = process.argv.slice(2);
mkdirSync(shots, { recursive: true });
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const server = createServer((rq, rs) => { let p = normalize(decodeURIComponent((rq.url ?? "/").split("?")[0])); if (p.endsWith("/")) p += "index.html"; const f = join(dist, p); if (!existsSync(f) || !statSync(f).isFile()) { rs.writeHead(404).end(); return; } rs.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f)); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
let bad = 0, zahl = 0;
const ok = (name, c, d = "") => { zahl++; if (!c) bad++; console.log(`${c ? "OK  " : "FEHL"} ${name}${d ? " – " + d : ""}`); };
const browser = await pw.chromium.launch();
const NAME = "Sandsack-Schleppen Keller";

async function seite(dunkel = false) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage(); page.fehler = [];
  page.setDefaultTimeout(15000);
  await page.addInitScript((d) => localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"), dunkel);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  return page;
}
const gehe = async (p, route, seitenName) => { await p.evaluate((r) => { location.hash = r; }, route); await p.locator(`[data-seite="${seitenName}"][data-bereit]`).waitFor().catch((e) => { console.log("Seitenfehler:", p.fehler.join(" | ")); throw e; }); await p.waitForTimeout(250); };
const bild = (p, n, dunkel) => p.screenshot({ path: join(shots, `${n}_${dunkel ? "dunkel" : "hell"}.png`) });
const ueberlauf = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); const s = document.querySelector("dialog.sheet .sheet-inhalt"); return m.scrollWidth > m.clientWidth + 1 || (!!s && s.scrollWidth > s.clientWidth + 1); });

for (const dunkel of [false, true]) {
  console.log(dunkel ? "--- dunkel" : "--- hell");
  const p = await seite(dunkel);
  await p.goto(`${BASE}#/uebungen`);
  await p.locator('[data-seite="uebungen"][data-bereit]').waitFor();
  await p.click('[data-aktion="nur-eigene"]');
  ok("Filter „Eigene“ ohne Übungen: Leerzustand mit Anlegen", (await p.locator(".leer").count()) === 1 && /noch keine eigene/.test(await p.textContent(".leer")));
  await p.click('.leer button');
  await p.click('[data-aktion="eigene-speichern"]');
  ok("Ohne Name: Fehlermeldung, nichts angelegt", await p.locator(".sheet .feld-fehler").isVisible() && (await p.evaluate(() => window.__fit.store.alle("eigene_uebungen").length)) === 0);
  await p.fill('[data-feld="eigen-name"]', NAME);
  await p.selectOption('[data-feld="eigen-kategorie"]', "ganzkoerper");
  await p.selectOption('[data-feld="eigen-tracking"]', "gewicht_wdh");
  await p.click('[data-feld="eigen-haupt"] [data-wert="gesaess"]');
  await p.click('[data-feld="eigen-neben"] [data-wert="quadrizeps"]');
  await p.click('[data-feld="eigen-neben"] [data-wert="trizeps"]');
  await p.click('[data-feld="eigen-haupt"] [data-wert="trizeps"]');
  ok("Muskel ist nie zugleich Haupt- und Nebenmuskel", (await p.getAttribute('[data-feld="eigen-neben"] [data-wert="trizeps"]', "aria-pressed")) === "false");
  await p.click('[data-feld="eigen-equipment"] [data-wert="stuhl"]'); // Standardgerät: bleibt unter „Was ich habe“ sichtbar
  await p.fill('[data-feld="eigen-notiz"]', "Sack aus dem Keller.\nZwei Bahnen.");
  ok("Formular ohne horizontalen Überlauf", !(await ueberlauf(p)));
  await bild(p, "1_formular", dunkel);
  const ortChips = p.locator('[data-feld="eigen-ort"] button');
  ok("Ort: Zuhause, Gym, Unterwegs/Hotel – neu alle gewählt", (await ortChips.allTextContents()).map((x) => x.trim()).join() === "Zuhause,Gym,Unterwegs/Hotel" && (await p.locator('[data-feld="eigen-ort"] button[aria-pressed="true"]').count()) === 3);
  await p.click('[data-aktion="eigene-speichern"]');
  await p.locator('[data-seite="uebung-detail"][data-bereit]').waitFor();
  const zeile = await p.evaluate(() => window.__fit.store.alle("eigene_uebungen")[0]);
  ok("Gespeichert: ID own-, Muskeln, Kategorie, Orte, Equipment", /^own-[0-9a-f-]{36}$/.test(zeile.id) && zeile.muscles.primary.join() === "gesaess,trizeps" && zeile.muscles.secondary.join() === "quadrizeps" && zeile.kategorie === "ganzkoerper" && zeile.orte.includes("gym") && zeile.equipment.length === 1, JSON.stringify(zeile));
  const id = zeile.id;
  const det = await p.textContent('[data-seite="uebung-detail"]');
  ok("Detail: Name, „Keine Animation“, Notiz, Muskelkarte", det.includes(NAME) && det.includes("Keine Animation") && !det.includes("Animation folgt") && det.includes("Zwei Bahnen") && (await p.locator(".clip-muskeln svg").count()) === 1);
  ok("Detail: ohne Beschwerden Hinweis „Nicht geprüft“, kein „Passt“, keine Ersatzliste", det.includes("Nicht geprüft") && !/Passt/.test(det) && !(await p.locator('[data-abschnitt="ersatz"]').isVisible()));
  await bild(p, "2_detail", dunkel);

  // Beschwerden aktiv: Liste, Suche, Badge
  await p.evaluate(() => window.__fit.store.einfuegen("beschwerden", { condition_id: "knie-arthrose", seite: "links", antworten: {}, aktiv: true }));
  await gehe(p, "/uebungen", "uebungen");
  const zeileUI = p.locator(`.liste-zeile [data-uebung="${id}"]`);
  await zeileUI.waitFor();
  ok("Liste „Eigene“: Zeile wie andere (Name, Untertitel, Vorschaubild)", (await zeileUI.locator(".uz-name").textContent()) === NAME && (await zeileUI.locator(".uz-bild svg").count()) === 1 && (await p.locator(".liste-zeile").count()) === 1);
  ok("Liste: Badge „Nicht geprüft“, nie „Passt“", (await zeileUI.locator(".badge").textContent()) === "Nicht geprüft");
  await bild(p, "3_liste", dunkel);
  await p.click('[data-aktion="nur-eigene"]');
  await p.fill("#uebungen-suche", "sandsack"); await p.waitForTimeout(400);
  ok("Suche findet die eigene Übung", (await zeileUI.count()) === 1);
  await p.fill("#uebungen-suche", ""); await p.waitForTimeout(300);
  await gehe(p, `/uebungen/${id}`, "uebung-detail");
  ok("Detail mit Beschwerde: „Nicht geprüft“, nie „Passt“", /Nicht geprüft/.test(await p.textContent(".hinweise")) && !/Passt/.test(await p.textContent('[data-seite="uebung-detail"]')));

  // Plan: über den Picker hinzufügen
  const ids = await p.evaluate(() => {
    const s = window.__fit.store;
    const plan = s.einfuegen("plaene", { name: "Kellerplan" });
    const e = s.einfuegen("plan_einheiten", { plan_id: plan, name: "Tag A", position: s.positionAmEnde("plan_einheiten", () => true) });
    return { plan, e };
  });
  await gehe(p, `/plaene/${ids.plan}/${ids.e}`, "einheit");
  await p.getByRole("button", { name: /Übung hinzufügen/ }).first().click();
  await p.locator("dialog.sheet").getByRole("button", { name: "Eigene" }).click();
  ok("Picker: Chip „Eigene“ zeigt die eigene Übung", (await p.locator("dialog.sheet .picker-zeile").count()) === 1);
  await p.locator(`dialog.sheet .picker-zeile[data-uebung="${id}"]`).click();
  await p.getByText(NAME).first().waitFor();
  let text = await p.textContent("#app");
  ok("Plan zeigt den Namen, nicht own-…, nie „Passt“", text.includes(NAME) && !/own-[0-9a-f]{8}/.test(text) && !/Passt/.test(text));
  await bild(p, "4_plan", dunkel);

  // Training + Verlauf
  await gehe(p, `/uebungen/${id}`, "uebung-detail");
  await p.click('[data-aktion="zum-training"]');
  await gehe(p, "/training", "training");
  text = await p.textContent('[data-seite="training"]');
  ok("Training: Name, „Keine Animation“, „Nicht geprüft“", text.includes(NAME) && text.includes("Keine Animation") && /Nicht geprüft/.test(text));
  await bild(p, "5_training", dunkel);
  await p.evaluate(() => {
    const s = window.__fit.store;
    const w = s.alle("workouts")[0], wu = s.alle("workout_uebungen")[0];
    for (const z of s.alle("saetze")) s.loesche("saetze", z.id);
    s.einfuegen("saetze", { workout_uebung_id: wu.id, workout_id: w.id, position: "a0", satz_typ: "arbeit", tracking: "gewicht_wdh", gewicht_kg: 20, wdh: 8, erledigt: true, erledigt_am: Date.now() });
    s.aendere("workouts", w.id, { status: "beendet", beendet_am: Date.now() });
  });
  await gehe(p, `/uebungen/${id}`, "uebung-detail");
  text = await p.textContent('[data-seite="uebung-detail"]');
  ok("Detail: Verlauf/Bestwerte der eigenen Übung", /20 kg/.test(text), text.slice(text.indexOf("Verlauf"), text.indexOf("Verlauf") + 120));
  await gehe(p, "/fortschritt", "fortschritt");
  await p.getByRole("radio", { name: "Kraft" }).click();
  await p.locator(`.fp-zeile[data-uebung="${id}"]`).click();
  text = await p.textContent('[data-seite="fortschritt"]');
  ok("Fortschritt: eigene Übung mit Verlauf und Rekord", text.includes(NAME) && /20 kg/.test(text));
  await bild(p, "6_fortschritt", dunkel);

  // Bearbeiten
  await gehe(p, `/uebungen/${id}`, "uebung-detail");
  await p.click('[data-aktion="eigene-bearbeiten"]');
  ok("Bearbeiten: Werte vorbelegt", (await p.inputValue('[data-feld="eigen-name"]')) === NAME && (await p.getAttribute('[data-feld="eigen-haupt"] [data-wert="gesaess"]', "aria-pressed")) === "true");
  await p.fill('[data-feld="eigen-name"]', "Sandsack-Tragen");
  await p.click('[data-aktion="eigene-speichern"]');
  await p.locator(".detail-name", { hasText: "Sandsack-Tragen" }).waitFor();
  ok("Bearbeitet: Detail zeigt neuen Namen", true);
  await gehe(p, `/plaene/${ids.plan}/${ids.e}`, "einheit");
  ok("Plan zeigt neuen Namen", (await p.textContent("#app")).includes("Sandsack-Tragen"));

  // Neuladen (IndexedDB)
  await p.reload();
  await p.locator('[data-seite="einheit"][data-bereit]').waitFor();
  ok("Nach Neuladen: Name im Plan", (await p.textContent("#app")).includes("Sandsack-Tragen"));

  // Ort „Unterwegs/Hotel“: Auswahl wird genau so gespeichert und wieder vorbelegt
  await gehe(p, `/uebungen/${id}`, "uebung-detail");
  const orte = () => p.evaluate((i) => window.__fit.store.hole("eigene_uebungen", i).orte.join(), id);
  const ort = (w) => p.click(`[data-feld="eigen-ort"] [data-wert="${w}"]`);
  const speichere = async (...umschalten) => { await p.click('[data-aktion="eigene-bearbeiten"]'); for (const w of umschalten) await ort(w); await bild(p, "8_ort", dunkel); await p.click('[data-aktion="eigene-speichern"]'); await p.waitForTimeout(300); };
  await speichere("zuhause", "gym");
  ok("Nur Unterwegs/Hotel gespeichert", (await orte()) === "unterwegs", await orte());
  await speichere("gym");
  ok("Gym + Unterwegs gespeichert", (await orte()) === "gym,unterwegs", await orte());
  await speichere("unterwegs");
  ok("Unterwegs abgewählt: nur Gym", (await orte()) === "gym", await orte());
  await speichere("gym");
  ok("Keiner gewählt = überall", (await orte()) === "zuhause,gym,unterwegs", await orte());

  // Löschen
  await gehe(p, `/uebungen/${id}`, "uebung-detail");
  await p.click('[data-aktion="eigene-loeschen"]');
  await bild(p, "7_loeschen", dunkel);
  await p.click('[data-aktion="eigene-loeschen-ja"]');
  await p.locator('[data-seite="uebungen"][data-bereit]').waitFor();
  await p.fill("#uebungen-suche", "sandsack"); await p.waitForTimeout(400);
  ok("Gelöscht: nicht mehr in Liste/Suche", (await p.locator(`[data-uebung="${id}"]`).count()) === 0);
  await gehe(p, `/plaene/${ids.plan}/${ids.e}`, "einheit");
  text = await p.textContent("#app");
  ok("Gelöscht: Plan behält den Namen", text.includes("Sandsack-Tragen") && !/own-[0-9a-f]{8}/.test(text));
  await p.evaluate(() => { location.hash = "/einstellungen"; });
  await p.locator("[data-sync]").waitFor();
  ok("Ohne Add-on: Sync „nicht eingerichtet“", (await p.locator('[data-sync="nicht"]').count()) === 1);
  ok("Keine Konsolenfehler", p.fehler.length === 0, p.fehler.slice(0, 3).join(" | "));
  await p.context().close();
}
// Hotelmodus und „Was ich habe“: eigene Übungen nach Ort und Geräten (nur hell)
{
  console.log("--- Hotelmodus / Was ich habe");
  const p = await seite();
  await p.goto(`${BASE}#/uebungen`);
  await p.locator('[data-seite="uebungen"][data-bereit]').waitFor();
  await p.evaluate(() => {
    const neu = (name, equipment, orte) => window.__fit.store.einfuegen("eigene_uebungen", { name, typ: "kraft", tracking: "wdh", kategorie: "ganzkoerper", muscles: { primary: ["gesaess"], secondary: [] }, equipment, orte }, `own-${window.__fit.store.neueId()}`);
    const ueberall = ["zuhause", "gym", "unterwegs"];
    neu("E-frei", [], ueberall);
    neu("E-matte", [["matte"]], ueberall);
    neu("E-band", [["band-loop"]], ueberall);
    neu("E-hantel", [["kurzhanteln"]], ueberall);
    neu("E-daheim", [], ["zuhause"]);
  });
  await p.click('[data-aktion="nur-eigene"]');
  const namen = async () => { await p.waitForTimeout(300); return (await p.locator(".liste-zeile .uz-name").allTextContents()).sort().join(); };
  const ist = async (name, soll) => { const n = await namen(); ok(name, n === soll, n); };
  const equipment = JSON.parse(readFileSync(new URL("../../../data/equipment.json", import.meta.url), "utf8"));
  const geraet = (id) => { const e = (equipment.equipment ?? equipment).find((q) => q.id === id); return e.kurzname ?? e.name; };
  const chipIm = (sheet, name) => sheet.getByRole("button", { name, exact: true });
  const fertig = () => p.locator("dialog.sheet").last().getByRole("button", { name: "Fertig" }).click();
  const schalte = async (...ids) => {
    await p.click('[data-aktion="filter"]');
    await p.click('[data-aktion="equipment"]');
    for (const id of ids) await chipIm(p.locator("dialog.sheet").last(), geraet(id)).click();
    await fertig(); await fertig();
  };
  const chipImFilter = async (name) => { await p.click('[data-aktion="filter"]'); await chipIm(p.locator("dialog.sheet"), name).click(); await fertig(); };

  await ist("„Was ich habe“: fehlendes Gerät blendet aus, ohne Gerät sichtbar", "E-daheim,E-frei");
  await chipImFilter("Hotelmodus");
  await ist("Hotelmodus: nur Ort „unterwegs“ ohne fehlendes Gerät", "E-frei");
  await schalte("matte", "band-loop", "kurzhanteln");
  await ist("Hotelmodus: Matte/Band vorhanden sichtbar, Kurzhantel und „nur Zuhause“ nicht", "E-band,E-frei,E-matte");
  await chipImFilter("Hotelmodus");
  await ist("„Was ich habe“: vorhandene Geräte zeigen die Übungen", "E-band,E-daheim,E-frei,E-hantel,E-matte");
  await schalte("matte", "band-loop", "kurzhanteln");
  await ist("„Was ich habe“: Gerät abgewählt, wieder ausgeblendet", "E-daheim,E-frei");
  await chipImFilter("Was ich habe");
  await ist("Ohne „Was ich habe“: alle eigenen", "E-band,E-daheim,E-frei,E-hantel,E-matte");
  await chipImFilter("Hotelmodus");
  await ist("Hotelmodus ohne „Was ich habe“: wie Katalog ohne Gerätebestand", "E-band,E-frei,E-matte");
  ok("Keine Konsolenfehler (Hotelmodus)", p.fehler.length === 0, p.fehler.slice(0, 3).join(" | "));
  await p.context().close();
}
await browser.close();
server.close();
console.log(`${zahl - bad}/${zahl} bestanden`);
process.exit(bad ? 1 : 0);
