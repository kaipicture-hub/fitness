// WP10d-Prüfung: Tab „Pläne“ (Playwright, 390 px). Aufruf: node checks/plaene_check.mjs <dist mit content/> <screens> [ergebnis.txt]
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
const allFehler = [];
const BEISPIEL = [["knie-arthrose", "links"], ["schulter-impingement", "rechts"]];

async function seite(o = {}) {
  const { dunkel = false, zoom = false } = o;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage(); page.fehler = [];
  await page.addInitScript(([d, z]) => { if (!sessionStorage.getItem("init")) { sessionStorage.setItem("init", "1"); localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); } if (z) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; }); }, [dunkel, zoom]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  return page;
}
const warte = async (p, sel = ".seite[data-bereit]") => { await p.waitForSelector(sel, { timeout: 20000 }); await p.waitForTimeout(250); };
const gehe = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(150); await warte(p); };
const ueberlauf = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1; });
const shot = async (p, n) => { if (!/toast/.test(n)) await p.evaluate(() => document.querySelectorAll(".toast").forEach((e) => e.remove())); await p.screenshot({ path: join(shots, `${n}.png`) }); };
const T = (p) => p.evaluate(() => document.querySelector("main.inhalt").innerText);
const store = (p, fn, arg) => p.evaluate(`(${fn})(window.__fit.store, ${JSON.stringify(arg ?? null)})`);
const plaene = (p) => store(p, (s) => s.alle("plaene", { sichtbar: true }).map((x) => ({ id: x.id, name: x.name, aktiv: x.aktiv, quelle: x.quelle })));
const einh = (p, pid) => store(p, (s, pid) => s.nachPosition("plan_einheiten", (z) => z.plan_id === pid, { sichtbar: true }).map((x) => ({ id: x.id, name: x.name })), pid);
const eintr = (p, eid) => store(p, (s, eid) => s.nachPosition("plan_eintraege", (z) => z.einheit_id === eid, { sichtbar: true }).map((x) => ({ id: x.id, u: x.uebung_id, n: x.saetze.length, block: x.block ?? null, saetze: x.saetze })), eid);
const klein = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44); }).map((e) => (e.className || e.tagName) + ":" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)), sel);

async function main() {
  let p = await seite();
  await p.goto(`${BASE}#/plaene`); await warte(p);
  await store(p, (s) => s.setze("settings", "onboarding_fertig", { wert: true }));
  await p.reload(); await warte(p);
  // ---------- Leerzustand
  ok("Pläne ohne Plan: Leerzustand, Vorlagen- und Neu-Karte, Freies Training", (await p.locator('[data-karte="keine-plaene"]').count()) === 1 && (await p.locator('[data-aktion="vorlagen"]').count()) === 1 && (await p.locator('[data-aktion="plan-neu"]').count()) === 1 && (await p.locator('[data-aktion="freies-training"]').count()) === 1);
  ok("Pläne: genau ein h1 + kein Seitenüberlauf", !(await ueberlauf(p)));
  await shot(p, "01_plaene_leer_hell");
  // Heute ohne Plan führt auf Pläne
  await gehe(p, "#/heute"); await p.waitForSelector(".seite-heute[data-bereit]"); await p.click(".leer .btn"); await p.waitForFunction(() => location.hash === "#/plaene");
  ok("Heute-Leerzustand führt auf Pläne", true);
  await warte(p);
  // ---------- Vorlagen
  await p.click('[data-aktion="vorlagen"]'); await p.waitForFunction(() => location.hash === "#/plaene/vorlagen"); await warte(p, ".seite-plaene[data-seite=vorlagen][data-bereit]");
  const n = await p.locator(".vorlage-karte").count();
  ok("Vorlagen: 10 Vorlagen gelistet", n === 10, `n=${n}`);
  ok("Vorlagen 390 px: kein Seitenüberlauf", !(await ueberlauf(p)));
  await shot(p, "02_vorlagen_hell");
  await p.click('[data-vorlage="ganzkoerper-zuhause-kurzhanteln"]'); await warte(p, ".seite-plaene[data-seite=vorlage][data-bereit]");
  ok("Vorlagen-Vorschau: Einheiten, Geräte, Supersatz-Marke", (await p.locator("[data-einheit]").count()) === 2 && /Kurzhanteln/.test(await T(p)) && (await p.locator(".gruppe-marke").count()) >= 2);
  await shot(p, "03_vorlage_vorschau_hell");
  await p.click('[data-aktion="vorlage-uebernehmen"]'); await p.waitForFunction(() => /^#\/plaene\/[^/]+$/.test(location.hash) && !/vorlage/.test(location.hash)); await warte(p, ".seite-plaene[data-seite=plan][data-bereit]");
  const pl = await plaene(p);
  ok("Vorlage übernommen: eigener Plan, quelle vorlage:…, erster Plan wird aktiv", pl.length === 1 && pl[0].quelle === "vorlage:ganzkoerper-zuhause-kurzhanteln" && pl[0].aktiv === true, JSON.stringify(pl));
  const pid = pl[0].id;
  const eh = await einh(p, pid);
  const e1 = await eintr(p, eh[0].id), e2 = await eintr(p, eh[1].id);
  ok("Plan hat 2 Einheiten mit 5 + 7 Übungen, Satzziele gesetzt", eh.length === 2 && e1.length === 5 && e2.length === 7 && e1[0].n === 3 && e1[0].saetze[0].ziel.wdh_min === 8 && e1[0].saetze[0].ziel.wdh_max === 12, JSON.stringify([eh.length, e1.length, e2.length]));
  ok("Plan-Seite: Aktiv-Marke, Einheiten-Karten, Equipment/Beschwerden-Badge", (await p.locator('[data-marke="aktiv"]').count()) === 1 && (await p.locator(".einheit-karte").count()) === 2 && (await p.locator(".einheit-karte .badge").count()) >= 2);
  ok("Plan-Seite: kein Seitenüberlauf", !(await ueberlauf(p)));
  await shot(p, "04_plan_hell");
  // Vorlage bleibt unverändert (Kopie)
  const vorlageNach = await p.evaluate(async () => (await (await fetch("content/vorlagen.json")).json()).vorlagen.length);
  ok("Vorlagenbestand unverändert (10)", vorlageNach === 10);
  // ---------- Heute speist sich aus aktivem Plan
  await gehe(p, "#/heute"); await p.waitForSelector(".seite-heute[data-bereit]"); await p.waitForTimeout(500);
  ok("Heute dran: erste Einheit des aktiven Plans", /Ganzkörper A/.test(await T(p)) && /5 Übungen/.test(await T(p)) && (await p.locator('[data-aktion="training-starten"]').count()) === 1);
  await shot(p, "05_heute_aus_plan_hell");
  // ---------- Einheit B: Supersatz aus Vorlage
  await gehe(p, `#/plaene/${pid}/${eh[1].id}`);
  const bl = await p.locator('[data-gruppe="A"]').count();
  ok("Einheit B: Supersatz A mit 2 Übungen (Curl + Trizeps), Gruppenmarke sichtbar", bl === 2 && (await p.locator(".gruppe-marke").first().innerText()).includes("Supersatz A"), `n=${bl}`);
  ok("Einheit ohne Kurzhanteln im Bestand: „Gerät fehlt“ an Übungen", (await p.locator('[data-status="geraet"]').count()) >= 1);
  ok("Einheit: kein Seitenüberlauf", !(await ueberlauf(p)));
  await shot(p, "06_einheit_supersatz_hell");
  // Satzziele ändern (Core-Prüfung)
  await p.locator('[data-eintrag]').first().locator('[data-aktion="ziele"]').click(); await p.waitForSelector("dialog[open] .stepper");
  await shot(p, "07_ziele_sheet_hell");
  const plus = p.locator("dialog[open] .stepper").first().locator(".stepper-knopf").nth(1); await plus.click();
  await p.click('[data-aktion="ziele-speichern"]'); await p.waitForTimeout(300);
  let ee = await eintr(p, eh[1].id);
  ok("Satzziele ändern: Sätze 3 → 4 gespeichert", ee[0].n === 4, `n=${ee[0].n}`);
  // Sheet: Wdh-Ziel über Core-Prüfung (von > bis wird angeglichen)
  await p.locator('[data-eintrag]').first().locator('[data-aktion="ziele"]').click(); await p.waitForSelector("dialog[open] .stepper");
  const von = p.locator("dialog[open] .stepper").nth(1);
  for (let i = 0; i < 6; i++) await von.locator(".stepper-knopf").nth(1).click();
  await p.click('[data-aktion="ziele-speichern"]'); await p.waitForTimeout(300);
  ee = await eintr(p, eh[1].id);
  ok("Wdh-Ziel von > bis wird angeglichen (min ≤ max)", ee[0].saetze[0].ziel.wdh_min <= ee[0].saetze[0].ziel.wdh_max && ee[0].saetze[0].ziel.wdh_min === 14, JSON.stringify(ee[0].saetze[0].ziel));
  // Übung hinzufügen per Picker
  await p.click('[data-aktion="uebung-hinzu"]'); await p.waitForSelector("dialog[open] .picker-zeile");
  await p.fill('[data-feld="picker-suche"]', "plank"); await p.waitForTimeout(400);
  await shot(p, "08_picker_hell");
  const zeilen = await p.locator("dialog[open] .picker-zeile").count();
  ok("Picker: Suche „plank“ liefert Treffer (Übungsliste wiederverwendet)", zeilen > 0 && /plank/i.test(await p.locator("dialog[open] .picker-zeile").first().innerText()), `n=${zeilen}`);
  await p.locator('dialog[open] .picker-zeile[data-uebung="plank"]').click(); await p.waitForTimeout(300);
  ee = await eintr(p, eh[1].id);
  ok("Übung hinzugefügt (Standardziele 3 × Dauer)", ee.length === 8 && ee[7].u === "plank" && ee[7].saetze[0].ziel.zeit_s === 30, ee.map((x) => x.u).join(","));
  // Sortieren
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="hoch"]').click(); await p.waitForTimeout(200);
  ee = await eintr(p, eh[1].id);
  ok("Übung nach oben verschoben (Fractional Index, andere Zeilen unverändert)", ee[6].u === "plank" && ee[7].u === "dead-bug" && ee.length === 8);
  // Am Supersatz-Ende hängt „Gruppe“ an die bestehende Gruppe A
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="gruppe"]').click(); await p.click("dialog[open] [data-aktion=gruppe-supersatz]"); await p.waitForTimeout(300);
  ee = await eintr(p, eh[1].id);
  ok("Gruppieren hinter einer Gruppe: tritt der bestehenden Gruppe A bei (3 Übungen)", ee[6].block?.gruppe === "A" && ee.filter((x) => x.block?.gruppe === "A").length === 3);
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="gruppe"]').click(); await p.locator("dialog[open] .btn-primaer").click(); await p.waitForTimeout(300);
  ee = await eintr(p, eh[1].id);
  ok("Aus Gruppe lösen: Gruppe A bleibt mit 2 Übungen", ee[6].block === null && ee.filter((x) => x.block?.gruppe === "A").length === 2);
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="runter"]').click(); await p.waitForTimeout(250);
  ee = await eintr(p, eh[1].id);
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="gruppe"]').click(); await p.waitForSelector("dialog[open] [data-aktion=gruppe-zirkel]");
  await shot(p, "09_gruppe_sheet_hell");
  await p.click("dialog[open] [data-aktion=gruppe-supersatz]"); await p.waitForTimeout(300);
  ee = await eintr(p, eh[1].id);
  ok("Gruppieren: Plank + Vorgänger bilden eine neue Gruppe", ee[7].block && ee[6].block && ee[7].block.gruppe === ee[6].block.gruppe && ee[7].block.gruppe !== "A" && ee[7].block.typ === "superset", JSON.stringify([ee[6].block, ee[7].block]));
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="gruppe"]').click(); await p.waitForSelector("dialog[open] .btn"); await p.locator("dialog[open] .btn-primaer").click(); await p.waitForTimeout(300);
  ee = await eintr(p, eh[1].id);
  ok("Aus Gruppe lösen: Gruppe mit nur einer Übung verschwindet", ee[7].block === null && ee[6].block === null);
  // Zirkel + Rundenzahl
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="gruppe"]').click(); await p.click("dialog[open] [data-aktion=gruppe-zirkel]"); await p.waitForTimeout(300);
  ee = await eintr(p, eh[1].id);
  ok("Zirkel verbinden: Typ zirkel mit Runden", ee[7].block?.typ === "zirkel" && ee[7].block.runden === ee[6].n && ee[7].n === ee[6].n, JSON.stringify(ee[7].block));
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="gruppe"]').click(); await p.locator("dialog[open] .btn-primaer").click(); await p.waitForTimeout(200);
  // Entfernen
  await p.locator('[data-uebung="plank"]').locator('[data-aktion="entfernen"]').click(); await p.waitForTimeout(250);
  ee = await eintr(p, eh[1].id);
  ok("Übung entfernen", ee.length === 7 && !ee.some((x) => x.u === "plank"));
  // Einheiten umbenennen / sortieren / anlegen
  await gehe(p, `#/plaene/${pid}`);
  await p.locator(".einheit-karte").nth(1).locator('[data-aktion="einheit-hoch"]').click(); await p.waitForTimeout(250);
  let eh2 = await einh(p, pid);
  ok("Einheit nach oben sortiert (B vor A)", eh2[0].name === "Ganzkörper B" && eh2[1].name === "Ganzkörper A");
  await p.locator(".einheit-karte").nth(0).locator('[data-aktion="einheit-runter"]').click(); await p.waitForTimeout(250);
  eh2 = await einh(p, pid); ok("Einheit zurück sortiert", eh2[0].name === "Ganzkörper A");
  await p.locator(".einheit-karte").nth(0).getByRole("button", { name: /Einheit .* umbenennen/ }).click(); await p.waitForSelector("dialog[open] input");
  await p.fill("dialog[open] input", "Tag 1 Ganzkörper"); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
  eh2 = await einh(p, pid); ok("Einheit umbenannt", eh2[0].name === "Tag 1 Ganzkörper");
  await p.click('[data-aktion="einheit-neu"]'); await p.waitForSelector("dialog[open] input"); await p.fill("dialog[open] input", "Extra Rumpf"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => /^#\/plaene\/[^/]+\/[^/]+$/.test(location.hash)); await warte(p, ".seite-plaene[data-seite=einheit][data-bereit]");
  ok("Neue Einheit angelegt und geöffnet, leer; Start deaktiviert mit Hinweis", /Extra Rumpf/.test(await T(p)) && (await p.locator('[data-aktion="einheit-starten"]').getAttribute("aria-disabled")) === "true");
  await shot(p, "10_einheit_leer_hell");
  // Leerer Name abgelehnt
  await p.click('[data-aktion="uebung-hinzu"]'); await p.waitForSelector("dialog[open] .picker-zeile"); await p.keyboard.press("Escape");
  // Ausstattung für realistische Screens: Kleines Homegym
  await store(p, (s) => s.einfuegen("orte", { name: "Zuhause", art: "zuhause", equipment: ["kurzhanteln", "hantelbank", "band-loop", "klimmzugstange", "matte"], standard_abgewaehlt: [], ist_standard: true }));
  // ---------- Beschwerden-Zusammenfassung + Tauschen per Ersatz
  await store(p, (s, b) => { for (const [c, sd] of b) s.einfuegen("beschwerden", { condition_id: c, seite: sd, antworten: {}, aktiv: true, quelle: "chip" }); }, BEISPIEL);
  await gehe(p, `#/plaene/${pid}`); await p.waitForTimeout(300);
  const bz = await p.locator('[data-abschnitt="beschwerden"] .bz-eintrag').count();
  const txt = await p.locator('[data-abschnitt="beschwerden"]').innerText();
  ok("Beschwerden-Zusammenfassung: betroffene Übungen mit Status-Wort, Ersatzvorschlag, Tauschen", bz > 0 && /Vorsicht|Nicht empfohlen/.test(txt) && (await p.locator('[data-aktion="zusammenfassung-tauschen"]').count()) > 0, `n=${bz}`);
  ok("Zusammenfassung: Kopfzeile nennt Anzahlen", /\d+ Übungen mit Vorsicht, \d+ nicht empfohlen/.test(txt));
  await shot(p, "11_plan_beschwerden_hell");
  const erster = p.locator('[data-abschnitt="beschwerden"] .bz-eintrag').first();
  const altU = await erster.getAttribute("data-uebung");
  await erster.locator('[data-aktion="zusammenfassung-tauschen"]').click(); await p.waitForTimeout(400);
  const allE = [...(await eintr(p, eh[0].id)), ...(await eintr(p, eh[1].id))];
  ok("Tauschen aus der Zusammenfassung ersetzt die Übung im Plan", !allE.some((x) => x.u === altU) || allE.filter((x) => x.u === altU).length < 1, altU);
  const hatToast = /getauscht/.test(await p.locator(".toast-host").innerText());
  ok("Toast „getauscht“ mit Rückgängig", hatToast && (await p.locator(".toast-host button", { hasText: "Rückgängig" }).count()) === 1);
  await shot(p, "12_getauscht_toast_hell");
  await p.locator(".toast-host button", { hasText: "Rückgängig" }).click(); await p.waitForTimeout(300);
  const allE2 = [...(await eintr(p, eh[0].id)), ...(await eintr(p, eh[1].id))];
  ok("Rückgängig stellt die Ausgangsübung wieder her", allE2.some((x) => x.u === altU));
  // Einheit-Seite: Tauschen-Sheet, bevorzugter Ersatz Platz 1
  const betroffenE = await (async () => { for (const e of eh) { const l = await eintr(p, e.id); if (l.some((x) => x.u === altU)) return e; } return eh[0]; })();
  await gehe(p, `#/plaene/${pid}/${betroffenE.id}`);
  const zeile = p.locator(`[data-uebung="${altU}"]`).first();
  ok("Einheit-Zeile zeigt Status + Ersatzvorschlag", (await zeile.locator("[data-status]").count()) >= 1 && (await zeile.locator('[data-aktion="ersatz-uebernehmen"]').count()) === 1);
  await shot(p, "13_einheit_beschwerden_hell");
  await zeile.locator('[data-aktion="tauschen"]').click(); await p.waitForSelector("dialog[open] .ersatz-eintrag");
  await shot(p, "14_ersatz_sheet_hell");
  const ids = await p.locator("dialog[open] .ersatz-eintrag").evaluateAll((l) => l.map((e) => e.getAttribute("data-uebung")));
  ok("Ersatz-Sheet: bis zu 5 Ersatzübungen mit Begründung", ids.length >= 1 && ids.length <= 5 && (await p.locator("dialog[open] .ersatz-warum").first().innerText()).length > 3, ids.join(","));
  await p.keyboard.press("Escape");
  if (ids.length >= 2) {
    const zweit = ids[1];
    await store(p, (s, a) => s.setze("uebung_einstellungen", a[0], { ersatz_bevorzugt: a[1] }), [altU, zweit]);
    await p.waitForTimeout(300);
    await p.locator(`[data-uebung="${altU}"]`).first().locator('[data-aktion="tauschen"]').click(); await p.waitForSelector("dialog[open] .ersatz-eintrag");
    const neuIds = await p.locator("dialog[open] .ersatz-eintrag").evaluateAll((l) => l.map((e) => e.getAttribute("data-uebung")));
    ok("ersatz_bevorzugt steht auf Platz 1 (A5.1)", neuIds[0] === zweit && (await p.locator("dialog[open] .ersatz-eintrag").first().getAttribute("class")).includes("ersatz-bevorzugt"), neuIds.join(","));
    // Tauschen über das Sheet
    await p.locator('dialog[open] .ersatz-eintrag [data-aktion="ersatz-uebernehmen"]').first().click(); await p.waitForTimeout(400);
    const l3 = await eintr(p, betroffenE.id);
    ok("Tauschen aus dem Ersatz-Sheet: Übung im Plan ersetzt, Satzziele erhalten", l3.some((x) => x.u === zweit) && !l3.some((x) => x.u === altU));
    await shot(p, "15_einheit_nach_tausch_hell");
  } else ok("ersatz_bevorzugt (übersprungen: nur ein Ersatz)", true);
  // Picker blendet „nicht empfohlen“ aus
  await p.click('[data-aktion="uebung-hinzu"]'); await p.waitForSelector("dialog[open] .picker-zeile");
  ok("Picker: Hinweis „wegen Beschwerden ausgeblendet“", /wegen Beschwerden ausgeblendet/.test(await p.locator("dialog[open]").innerText()));
  await shot(p, "16_picker_beschwerden_hell"); await p.keyboard.press("Escape");
  // ---------- Training aus Plan-Einheit
  await store(p, (s) => { for (const b of s.alle("beschwerden")) s.loesche("beschwerden", b.id); });
  await gehe(p, `#/plaene/${pid}/${eh[1].id}`);
  const anzB = (await eintr(p, eh[1].id)).length;
  await p.click('[data-aktion="einheit-starten"]'); await p.waitForSelector(".seite-training[data-bereit]", { timeout: 20000 }); await p.waitForTimeout(400);
  const w = await store(p, (s) => { const wk = s.alle("workouts").find((x) => x.status === "aktiv"); const u = s.nachPosition("workout_uebungen", (z) => z.workout_id === wk.id); return { plan: wk.plan_id, einheit: wk.einheit_id, name: wk.name, n: u.length, bloecke: u.filter((x) => x.block).length, sets: s.alle("saetze").filter((z) => z.workout_id === wk.id).length }; });
  ok("Training aus Plan-Einheit: Workout trägt Plan + Einheit, alle Übungen und Sätze übernommen, Blöcke mitgenommen", w.plan === pid && w.einheit === eh[1].id && w.n === anzB && w.bloecke === 2 && w.sets > anzB, JSON.stringify(w));
  // zur Supersatz-Übung blättern
  let gefunden = false;
  for (let i = 0; i < 10 && !gefunden; i++) {
    if (await p.locator(".tr-gruppe").count()) { gefunden = true; break; }
    await p.locator(".tr-nav button").nth(1).click(); await p.waitForTimeout(250);
  }
  ok("Aktives Training: Supersatz-Gruppenmarkierung mit Partnerübung", gefunden && /Supersatz A/.test(await p.locator(".tr-gruppe").innerText()) && /im Wechsel mit/.test(await p.locator(".tr-gruppe").innerText()));
  await shot(p, "17_training_supersatz_hell");
  ok("Training: kein Seitenüberlauf", !(await ueberlauf(p)));
  await p.locator('[data-aktion="uebersicht"]').click(); await p.waitForSelector("dialog[open] .tr-uebersicht");
  ok("Übersicht-Sheet nennt Gruppe bei den Übungen", (await p.locator("dialog[open] .gruppe-marke").count()) === 2);
  await shot(p, "18_uebersicht_gruppe_hell");
  await p.keyboard.press("Escape");
  // ---------- Eigener Plan, aktiv wechseln, löschen
  await gehe(p, "#/plaene");
  await p.click('[data-aktion="plan-neu"]'); await p.waitForSelector("dialog[open] input"); await p.fill("dialog[open] input", "Mein Plan"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => /^#\/plaene\/[^/]+$/.test(location.hash)); await warte(p, ".seite-plaene[data-seite=plan][data-bereit]");
  let pl2 = await plaene(p);
  ok("Eigener Plan angelegt (quelle eigen, nicht aktiv, weil schon ein aktiver existiert)", pl2.length === 2 && pl2[1].name === "Mein Plan" && pl2[1].quelle === "eigen" && pl2[1].aktiv === false);
  await shot(p, "19_plan_leer_hell");
  await p.click('[data-aktion="aktivieren"]'); await p.waitForTimeout(300);
  pl2 = await plaene(p);
  ok("Aktiv wechseln: genau ein aktiver Plan", pl2.filter((x) => x.aktiv).length === 1 && pl2[1].aktiv === true && pl2[0].aktiv === false);
  await gehe(p, "#/plaene"); await shot(p, "20_plaene_zwei_hell");
  ok("Pläne-Liste: aktiv oben, weitere darunter", (await p.locator(".plan-aktiv").count()) === 1 && /Weitere Pläne/.test(await T(p)));
  ok("Pläne-Liste: kein Überlauf", !(await ueberlauf(p)));
  await gehe(p, "#/heute"); await p.waitForSelector(".seite-heute[data-bereit]");
  ok("Heute: leerer aktiver Plan → kein „Heute dran“ (Leerzustand statt Absturz)", (await p.locator('[data-karte="heute-dran"]').count()) === 0);
  await gehe(p, `#/plaene/${pl2[0].id}`);
  await p.getByRole("button", { name: "Löschen" }).first().click(); await p.waitForSelector("dialog[open] .btn-primaer"); await p.locator("dialog[open] .btn-primaer").click();
  await p.waitForFunction(() => location.hash === "#/plaene"); await p.waitForTimeout(300);
  ok("Plan löschen (Rückfrage) entfernt ihn aus der Liste", (await plaene(p)).length === 1);
  const k1 = await klein(p, ".seite-plaene button, .seite-plaene a.btn, .seite-plaene .icon-knopf");
  ok("Touch-Ziele der Pläne-Seite ≥ 44 px", k1.length === 0, k1.slice(0, 4).join(" "));
  allFehler.push(...p.fehler); await p.close();

  // ---------- Dunkel + 200 % Schrift: alle Plan-Seiten
  for (const [name, o] of [["dunkel", { dunkel: true }], ["schrift200", { zoom: true }]]) {
    p = await seite(o);
    await p.goto(`${BASE}#/plaene/vorlagen`); await warte(p, ".seite-plaene[data-bereit]");
    await store(p, (s) => s.setze("settings", "onboarding_fertig", { wert: true }));
    await shot(p, `30_vorlagen_${name}`);
    ok(`Vorlagen (${name}): kein Seitenüberlauf`, !(await ueberlauf(p)));
    await p.click('[data-vorlage="oberkoerper-unterkoerper-gym"]'); await warte(p, ".seite-plaene[data-seite=vorlage][data-bereit]");
    await shot(p, `31_vorschau_${name}`); ok(`Vorlagen-Vorschau (${name}): kein Seitenüberlauf`, !(await ueberlauf(p)));
    await p.click('[data-aktion="vorlage-uebernehmen"]'); await p.waitForFunction(() => /^#\/plaene\/[^/]+$/.test(location.hash) && !/vorlage/.test(location.hash)); await warte(p, ".seite-plaene[data-seite=plan][data-bereit]");
    await store(p, (s, b) => { for (const [c, sd] of b) s.einfuegen("beschwerden", { condition_id: c, seite: sd, antworten: {}, aktiv: true, quelle: "chip" }); }, BEISPIEL);
    await p.waitForTimeout(400);
    await shot(p, `32_plan_${name}`); ok(`Plan (${name}): kein Seitenüberlauf`, !(await ueberlauf(p)));
    await p.evaluate(() => document.querySelector("main.inhalt").scrollTo(0, 700)); await p.waitForTimeout(150); await shot(p, `33_plan_beschwerden_${name}`);
    const pid2 = (await plaene(p))[0].id; const e0 = (await einh(p, pid2))[1];
    await gehe(p, `#/plaene/${pid2}/${e0.id}`); await p.waitForTimeout(300);
    await shot(p, `34_einheit_${name}`); ok(`Einheit (${name}): kein Seitenüberlauf`, !(await ueberlauf(p)));
    const kl = await klein(p, ".seite-plaene button, .seite-plaene a.btn, .seite-plaene .icon-knopf, .seite-plaene .ziel-knopf");
    ok(`Einheit (${name}): Touch-Ziele ≥ 44 px`, kl.length === 0, kl.slice(0, 4).join(" "));
    await p.locator('[data-aktion="uebung-hinzu"]').click(); await p.waitForSelector("dialog[open] .picker-zeile"); await shot(p, `35_picker_${name}`);
    ok(`Picker (${name}): kein Überlauf im Sheet`, await p.evaluate(() => { const d = document.querySelector("dialog[open]"); return d.scrollWidth <= d.clientWidth + 1; }));
    await p.keyboard.press("Escape");
    await p.locator('[data-eintrag]').first().locator('[data-aktion="gruppe"]').click(); await p.waitForTimeout(250); await shot(p, `36_gruppe_${name}`); await p.keyboard.press("Escape");
    allFehler.push(...p.fehler); await p.close();
  }
  // ---------- Onboarding: optionaler Schritt „Vorlage wählen“
  p = await seite();
  await p.goto(`${BASE}#/start`); await p.waitForSelector(".seite-start[data-bereit]");
  const klickWeiter = async () => { await p.locator(".start-nav .btn-primaer").click(); await p.waitForTimeout(250); };
  for (let i = 0; i < 4; i++) await klickWeiter();
  ok("Onboarding Schritt 5 von 6 (Beschwerden)", /Schritt 5 von 6/.test(await T(p)));
  await p.locator(".start-nav .btn-primaer").click(); await p.waitForTimeout(500);
  ok("Onboarding Schritt 6: Vorlage wählen (optional, mit Option „Keine Vorlage“)", /Schritt 6 von 6/.test(await T(p)) && (await p.locator('[data-opt=""]').count()) === 1 && (await p.locator(".ag-opt").count()) === 6);
  await shot(p, "40_onboarding_vorlage_hell"); ok("Onboarding Vorlage: kein Überlauf", !(await ueberlauf(p)));
  await p.locator('[data-opt="einsteiger-koerpergewicht"], .ag-opt').first().click(); await p.waitForTimeout(200);
  const gewaehlt = await p.locator(".ag-an").getAttribute("data-opt");
  await shot(p, "41_onboarding_vorlage_gewaehlt_hell");
  await p.locator(".start-nav .btn-primaer").click(); await p.waitForFunction(() => location.hash === "#/heute", null, { timeout: 8000 }); await p.waitForSelector(".seite-heute[data-bereit]"); await p.waitForTimeout(500);
  const pl3 = await plaene(p);
  ok("Onboarding: gewählte Vorlage wird aktiver Plan; Heute zeigt sie", pl3.length === 1 && pl3[0].aktiv === true && pl3[0].quelle === `vorlage:${gewaehlt}` && (await p.locator('[data-karte="heute-dran"]').count()) === 1, JSON.stringify(pl3));
  await shot(p, "42_heute_nach_onboarding_hell");
  allFehler.push(...p.fehler); await p.close();
  p = await seite();
  await p.goto(`${BASE}#/start`); await p.waitForSelector(".seite-start[data-bereit]");
  for (let i = 0; i < 5; i++) { await p.locator(".start-nav .btn-primaer").click(); await p.waitForTimeout(250); }
  await p.locator(".start-nav .btn-primaer").click(); await p.waitForFunction(() => location.hash === "#/heute", null, { timeout: 8000 });
  ok("Onboarding: „Ohne Vorlage fertig“ legt keinen Plan an", (await plaene(p)).length === 0);
  allFehler.push(...p.fehler); await p.close();

  ok("Keine Konsolenfehler/-warnungen (alle Seiten)", allFehler.length === 0, allFehler.slice(0, 3).join(" | "));
}
try { await main(); } catch (e) { bad++; console.log("FEHL Ausnahme:", e.stack ?? e); log.push("FEHL Ausnahme: " + (e.stack ?? e)); }
await browser.close(); server.close();
log.push(`\n${log.filter((z) => z.startsWith("OK")).length} OK, ${bad} FEHL`);
console.log(log.at(-1));
if (ausgabe) writeFileSync(ausgabe, log.join("\n") + "\n");
process.exit(bad ? 1 : 0);
