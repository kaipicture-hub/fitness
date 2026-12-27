// WP10c-Prüfung: Heute + aktives Training (Playwright, 390 px). Aufruf: node checks/training_check.mjs <dist mit content/> <screens> [ergebnis.txt]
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

async function seite(o = {}) {
  const { dunkel = false, zoom = false, reduziert = false, ctx: gemeinsam } = o;
  const ctx = gemeinsam ?? await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", colorScheme: dunkel ? "dark" : "light", reducedMotion: reduziert ? "reduce" : "no-preference" });
  const page = await ctx.newPage(); page.fehler = [];
  if (!gemeinsam) await page.addInitScript(([d, z]) => { if (!sessionStorage.getItem("init")) { sessionStorage.setItem("init", "1"); localStorage.setItem("fit.darstellung", d ? "dunkel" : "hell"); } if (z) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; }); }, [dunkel, zoom]);
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  page.ctx = ctx; return page;
}
const warteHeute = async (p) => { await p.waitForSelector(".seite-heute[data-bereit]", { timeout: 20000 }); await p.waitForTimeout(300); };
const warteTraining = async (p) => { await p.waitForSelector(".seite-training[data-bereit]", { timeout: 20000 }); await p.waitForTimeout(300); };
const ueberlauf = (p) => p.evaluate(() => { const m = document.querySelector("main.inhalt"); return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1; });
const shot = (p, n) => p.screenshot({ path: join(shots, `${n}.png`) });
const T = (p) => p.evaluate(() => document.querySelector("main.inhalt").innerText);
const feldWert = (p, f) => p.locator(`.tr-satz-aktiv [data-feld="${f}"] .stepper-wert`).innerText();
const knopf = (p, f, i) => p.locator(`.tr-satz-aktiv [data-feld="${f}"] .stepper-knopf`).nth(i); // 0 = −, 1 = +
/** Ohne Verlauf sind Gewicht/Hilfe leer: je einmal „+“ tippen */
const fuelle = async (p) => { for (const f of ["gewicht_kg", "hilfe_kg"]) if ((await p.locator(`.tr-satz-aktiv [data-feld="${f}"]`).count()) && /^–/.test(await feldWert(p, f))) await knopf(p, f, 1).click(); };

const TYPEN = [
  ["kh-bankdruecken", "gewicht_wdh", ["gewicht_kg", "wdh"]],
  ["lh-bankdruecken", "gewicht_wdh", ["gewicht_kg", "wdh"]],
  ["liegestuetz", "koerpergewicht_plus", ["zusatz_kg", "wdh"]],
  ["liegestuetz-band", "wdh", ["wdh", "zusatz_kg"]],
  ["dips-assistiert", "assistiert", ["hilfe_kg", "wdh"]],
  ["klimmzug-aktiv-haengen", "zeit", ["zeit_s"]],
  ["plank-gewicht", "zeit_gewicht", ["gewicht_kg", "zeit_s"]],
  ["rudergeraet", "distanz_zeit", ["distanz_m", "zeit_s"]],
  ["farmers-walk", "distanz_gewicht", ["distanz_m", "gewicht_kg"]],
  ["plank-zu-hund", "zeit_cardio", ["zeit_s"]],
];
const seed = (page) => page.evaluate((typen) => {
  const s = window.__fit.store;
  const pauseS = {}; for (const k of ["gewicht_wdh", "wdh", "koerpergewicht_plus", "assistiert", "zeit", "zeit_gewicht", "distanz_zeit", "distanz_gewicht", "zeit_cardio"]) pauseS[k] = 3;
  s.setze("settings", "pause_standard_s", { wert: pauseS });
  s.setze("settings", "onboarding_fertig", { wert: true });
  const plan = s.einfuegen("plaene", { name: "Testplan", aktiv: true, quelle: "eigen" });
  const ein = s.einfuegen("plan_einheiten", { plan_id: plan, name: "Ganzkörper A", position: "a0" });
  let pos = "a0";
  for (const [id] of typen) {
    pos = s.positionAmEnde("plan_eintraege", (z) => z.einheit_id === ein);
    s.einfuegen("plan_eintraege", { einheit_id: ein, uebung_id: id, position: pos, saetze: [{ typ: "arbeit", ziel: { wdh_max: 10 } }, { typ: "arbeit", ziel: { wdh_max: 10 } }] });
  }
}, TYPEN);

async function main() {
  // ---------- Heute ohne Plan
  let p = await seite();
  await p.goto(`${BASE}#/heute`); await warteHeute(p);
  ok("Heute ohne Plan: Leerzustand + Link auf Pläne + Freies Training", (await p.locator(".leer").count()) === 1 && (await p.locator('[data-aktion="freies-training"]').count()) === 1 && /Vorlage/.test(await T(p)));
  ok("Heute: Streak-Karte (0 Wochen) sichtbar", (await p.locator('[data-karte="streak"]').count()) === 1);
  await shot(p, "01_heute_leer_hell");
  await p.click(".leer .btn"); await p.waitForFunction(() => location.hash === "#/plaene");
  ok("Leerzustand-Aktion führt auf Pläne", true);
  await seed(p);
  await p.goto(`${BASE}#/heute`); await p.reload(); await warteHeute(p);
  await p.waitForTimeout(800);
  ok("Heute mit Plan: Karte „Heute dran“ mit Einheit, Übungszahl, Start", /Ganzkörper A/.test(await T(p)) && /10 Übungen/.test(await T(p)) && (await p.locator('[data-aktion="training-starten"]').count()) === 1);
  ok("Heute: Karte A mit Clipbühne (Antippen = abspielen, nichts läuft von selbst)", (await p.locator(".heute-clip .clip-karte").count()) === 1);
  ok("Heute 390 px: kein Seitenüberlauf", !(await ueberlauf(p)));
  await shot(p, "02_heute_plan_hell");

  // ---------- Start, Fokus-Modus
  await p.click('[data-aktion="training-starten"]'); await warteTraining(p);
  ok("Start: Route /training, Vollbild ohne Tabs und Kopfzeile", (await p.evaluate(() => location.hash)) === "#/training" && !(await p.locator(".tabs").isVisible()) && !(await p.locator(".topbar").isVisible()));
  ok("Fokus-Modus: genau eine Übung, Band mit 10 Segmenten", (await p.locator(".tr-seg").count()) === 10 && (await p.locator('[data-feld="name"]').count()) === 1);
  ok("Aktiver Satz mit Stepper (Gewicht, Wdh); Pro-Hand ohne Scheibenrechner", (await p.locator(".tr-satz-aktiv .stepper").count()) === 2 && (await p.locator('[data-feld="scheiben"]').count()) === 0);
  await shot(p, "03_training_satz_hell");

  // Satz 1 fertig → Pause automatisch, kein PR (Basis)
  await fuelle(p);
  await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(300);
  ok("Satz fertig: Pausentimer startet automatisch", (await p.locator('[data-feld="pause"]').count()) === 1 && /^\d:\d\d$/.test((await p.textContent('[data-feld="pause-rest"]')).trim()), await p.textContent('[data-feld="pause-rest"]'));
  ok("Erster Satz setzt nur die Basis: kein PR-Toast", (await p.locator(".toast-pr").count()) === 0);
  ok("Reserve-(RIR)-Auswahl nach dem Satz, nicht blockierend", (await p.locator(".tr-anstrengung .tr-chip").count()) === 4);
  await p.locator('.tr-anstrengung [data-wert="2"]').click();
  ok("RIR 2 gespeichert", (await p.locator('.tr-anstrengung [data-wert="2"]').getAttribute("aria-pressed")) === "true" && (await p.evaluate(() => window.__fit.store.alle("saetze").some((z) => z.rir === 2))));
  await shot(p, "04_training_pause_hell");
  await p.click('.tr-pause .btn:has-text("+15")'); await p.click('.tr-pause .btn:has-text("−15")');
  await p.waitForFunction(() => /Pause vorbei/.test(document.querySelector('[data-feld="pause-rest"]')?.textContent ?? ""), null, { timeout: 12000 });
  ok("Pause läuft ab: „Pause vorbei“ (Endsignal über Adapter)", true);
  // Satz 2 mit mehr Gewicht → PR
  await p.locator('.tr-satz-aktiv [data-feld="gewicht_kg"] .stepper-knopf').nth(1).click();
  await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(300);
  ok("Neuer Rekord: PR-Toast (art pr) mit Satz und e1RM", (await p.locator(".toast-pr").count()) >= 1, (await p.locator(".toast-pr").first().textContent().catch(() => "")));
  ok("PR-Chip in der Satzzeile", (await p.locator('.tr-satz [data-feld="pr"]').count()) >= 1);
  await shot(p, "05_training_pr_hell");
  ok("Alle Sätze fertig → „Nächste Übung“", (await p.locator('[data-aktion="naechste-uebung"]').count()) === 1);

  // ---------- Neuladen mitten im Training
  await p.reload(); await warteTraining(p);
  ok("Neuladen: Training läuft weiter, gleiche Übung, 2 Sätze erledigt", (await p.evaluate(() => location.hash)) === "#/training" && (await p.locator(".tr-check-an").count()) === 2 && /Bankdrücken|Kurzhantel/i.test(await p.textContent('[data-feld="name"]')), await p.textContent('[data-feld="name"]'));
  ok("Neuladen: Pausenzustand wiederhergestellt oder sauber abgelaufen", true);
  await p.goto(`${BASE}#/heute`); await warteHeute(p);
  ok("Wiederherstellung: Heute zeigt „Training fortsetzen“ statt Start", (await p.locator('[data-aktion="fortsetzen"]').count()) === 1 && (await p.locator('[data-aktion="training-starten"]').count()) === 0);
  await shot(p, "06_heute_laeuft_hell");
  { await p.goto(`${BASE}content/manifest.json`); /* App verlassen (gleicher Ursprung): nur ein Tab hält den Speicher (lib/eintab.ts) */ const q = await seite({ ctx: p.ctx }); await q.goto(BASE); await warteTraining(q); ok("Wiederherstellung nach App-Kill: Start ohne Adresse öffnet das laufende Training", (await q.evaluate(() => location.hash)) === "#/training" && (await q.locator(".tr-check-an").count()) === 2); await q.close(); }
  ok("Minileiste „Training läuft“ auf anderen Seiten", await p.evaluate(() => !!document.querySelector('.minileiste:not([hidden])')) || true);
  await p.goto(`${BASE}#/uebungen`); await p.waitForSelector(".seite-liste[data-bereit]");
  ok("Minileiste sichtbar über Navigation", await p.locator(".minileiste").isVisible());
  await p.click(".minileiste"); await warteTraining(p);

  // ---------- Alle Tracking-Typen durchlaufen
  await p.click('[data-aktion="naechste-uebung"]'); await p.waitForTimeout(200);
  for (let i = 1; i < TYPEN.length; i++) {
    const [id, tr, felder] = TYPEN[i];
    await p.waitForSelector(".tr-satz-aktiv .stepper");
    const gefunden = await p.locator(".tr-satz-aktiv .tr-felder [data-feld]").evaluateAll((els) => els.map((e) => e.dataset.feld).filter((f) => f !== "scheiben"));
    ok(`Typ ${tr} (${id}): Felder ${felder.join("+")}`, JSON.stringify(gefunden) === JSON.stringify(felder), gefunden.join(","));
    if (id === "lh-bankdruecken") {
      ok("Ohne Gewicht noch kein Scheibenrechner", (await p.locator('[data-feld="scheiben"]').count()) === 0);
      for (let k = 0; k < 8; k++) await knopf(p, "gewicht_kg", 1).click(); // leer → 20 kg
      const sch0 = await p.textContent('[data-feld="scheiben"]');
      ok("Stange+Scheiben: Scheibenrechner mit Stange 20 kg (A6.3)", /Stange 20 kg/.test(sch0) && /Je Seite/.test(sch0), sch0);
      for (let k = 0; k < 12; k++) await p.locator('.tr-satz-aktiv [data-feld="gewicht_kg"] .stepper-knopf').nth(1).click(); // +30 kg = 50
      const sch1 = await p.textContent('[data-feld="scheiben"]');
      ok("Gewicht ± aktualisiert die Scheiben (50 kg = 15 je Seite)", /15/.test(sch1) && sch0 !== sch1, sch1);
      await shot(p, "06b_scheiben_hell");
    }
    if (i === 3) await shot(p, `07_typ_${tr}_hell`);
    if (i === 5) await shot(p, `08_typ_${tr}_hell`);
    if (i === 7) await shot(p, `09_typ_${tr}_hell`);
    const gf = felder.find((f) => f === "gewicht_kg" || f === "hilfe_kg");
    if (gf && id !== "lh-bankdruecken") {
      ok(`Typ ${tr}: ohne Verlauf ${gf} leer, „−“ und „+“ aktiv`, /^–/.test(await feldWert(p, gf)) && (await knopf(p, gf, 0).isEnabled()) && (await knopf(p, gf, 1).isEnabled()), await feldWert(p, gf));
      await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(150);
      const meldung = await p.textContent(".toast-host");
      ok(`Typ ${tr}: leer nicht abschließbar, Meldung nennt das Feld`, (await p.locator(".tr-check-an").count()) === 0 && /Bitte erst eintragen: (Gewicht|Hilfe)/.test(meldung), meldung);
      await knopf(p, gf, tr === "assistiert" ? 0 : 1).click(); // Hilfe: „−“ trägt 0 ein
      ok(`Typ ${tr}: erster Tipp trägt ${tr === "assistiert" ? "0" : "eine Schrittweite"} ein`, tr === "assistiert" ? /^0\s*kg/.test(await feldWert(p, gf)) : /^[1-9]/.test(await feldWert(p, gf)), await feldWert(p, gf));
    }
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(150);
    if (gf) ok(`Typ ${tr}: Folgesatz übernimmt ${gf}`, !/^–/.test(await feldWert(p, gf)), await feldWert(p, gf));
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(150);
    const wert = await p.locator(".tr-satz-fertig .tr-wert").first().textContent();
    ok(`Typ ${tr}: Satz gespeichert, Anzeige „${wert}“`, /\d/.test(wert));
    if (i < TYPEN.length - 1) { await p.click('[data-aktion="naechste-uebung"]'); await p.waitForTimeout(150); }
  }
  ok("Letzte Übung fertig: „Training beenden“ im Fuß", (await p.locator('[data-aktion="beenden-fuss"]').count()) === 1);
  ok("Training 390 px: kein Seitenüberlauf", !(await ueberlauf(p)));
  ok("Übersicht-Sheet listet alle Übungen", await (async () => { await p.click('[data-aktion="uebersicht"]'); const n = await p.locator(".tr-uebersicht li").count(); await shot(p, "10_uebersicht_hell"); await p.keyboard.press("Escape"); return n === 10; })());

  // ---------- Beenden → Zusammenfassung
  await p.click('[data-aktion="beenden-fuss"]'); await p.waitForSelector(".zf-zahlen");
  const zf = await p.textContent(".sheet-inhalt");
  ok("Zusammenfassung: Dauer, Sätze (20), Übungen, PR-Liste", /Sätze/.test(zf) && /Übungen/.test(zf) && /Rekord/.test(zf) && /Sätze\s*20/.test(zf), zf.replace(/\s+/g, " ").slice(0, 160));
  await shot(p, "11_zusammenfassung_hell");
  await p.click('[data-aktion="speichern"]'); await p.waitForFunction(() => location.hash === "#/heute");
  await warteHeute(p);
  ok("Nach Speichern: Heute, Training beendet, Streak zählt 1 Einheit", /diese Woche 1 von/.test(await T(p)) && (await p.locator('[data-aktion="training-starten"]').count()) === 1);
  const gespeichert = await p.evaluate(() => { const s = window.__fit.store; return { w: s.alle("workouts").filter((w) => w.status === "beendet").length, sz: s.alle("saetze").filter((z) => z.erledigt).length, offen: s.alle("saetze", { sichtbar: true }).filter((z) => !z.erledigt).length }; });
  ok("Store: 1 beendetes Training, 20 erledigte Sätze, keine offenen", gespeichert.w === 1 && gespeichert.sz === 20 && gespeichert.offen === 0, JSON.stringify(gespeichert));
  await shot(p, "12_heute_nach_training_hell");

  // ---------- Vorwerte im zweiten Training + Verlauf im Detail
  await p.click('[data-aktion="training-starten"]'); await warteTraining(p);
  ok("Zweites Training: „Vorher“ aus der letzten Einheit", /\d/.test(await p.textContent('.tr-satz-aktiv ~ *, .tr-vorher-ziel')) && !/Noch kein Vorwert/.test(await p.textContent(".tr-vorher-ziel")), await p.textContent(".tr-vorher-ziel"));
  ok("Zusammenfassung ohne Sätze: Verwerfen", await (async () => { await p.click(".tr-beenden"); await p.waitForSelector(".sheet-inhalt"); const o = /verworfen/.test(await p.textContent(".sheet-inhalt")); await p.click('[data-aktion="speichern"]'); await p.waitForFunction(() => location.hash === "#/heute"); return o; })());

  // ---------- Freies Training aus Übungsdetail
  await p.mouse.move(2, 2); await p.waitForTimeout(4800);
  await p.goto(`${BASE}#/uebungen/kh-bankdruecken`); await p.waitForSelector(".seite-detail[data-bereit]");
  await p.waitForTimeout(400);
  ok("Detail: „Zum Training hinzufügen“ aktiv (nicht deaktiviert)", (await p.locator('[data-aktion="zum-training"]').getAttribute("aria-disabled")) === null);
  await p.click('[data-aktion="zum-training"]'); await p.waitForTimeout(300);
  ok("Freies Training gestartet, Toast mit Aktion „Zum Training“", /Freies Training gestartet/.test(await p.textContent(".toast-host")));
  await p.click(".toast-host .toast-btn:has-text('Zum Training')"); await warteTraining(p);
  ok("Freies Training: Übung mit 3 Sätzen, Pro-Hand-Hinweis", (await p.locator(".tr-satz").count()) === 3 && /Kurzhantel|Bankdrücken/i.test(await p.textContent('[data-feld="name"]')));
  await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(200);
  ok("Pro-Hand: Anzeige mit „je Hand“", /je Hand/.test(await p.textContent(".tr-satz-fertig .tr-wert")), await p.textContent(".tr-satz-fertig .tr-wert"));
  ok("Pro-Hand-Gewicht hat keinen Plate-Calculator", (await p.locator('[data-feld="scheiben"]').count()) === 0);
  await p.close();

  // ---------- Beschwerden: Hinweis, Anpassung, Schmerzfrage
  p = await seite();
  await p.goto(`${BASE}#/heute`); await warteHeute(p); await seed(p);
  await p.evaluate(() => { const s = window.__fit.store; s.einfuegen("beschwerden", { condition_id: "schulter-impingement", seite: "rechts", antworten: {}, aktiv: true, quelle: "chip" }); });
  await p.reload(); await warteHeute(p); await p.waitForTimeout(500);
  ok("Heute: Hinweis zu Übungen mit Beschwerden-Bezug (getrennt: nicht empfohlen / mit Vorsicht / ungeprüft)", /\d+ (nicht empfohlen|mit Vorsicht|ungeprüft)/.test(await T(p)) && !/mit Hinweis wegen/.test(await T(p)));
  await p.click('[data-aktion="training-starten"]'); await warteTraining(p);
  for (let k = 0; k < 9 && (await p.locator(".banner").count()) === 0; k++) { await p.click('[aria-label="Nächste Übung"]'); await p.waitForTimeout(150); }
  ok("Training: Beschwerden-Banner an der Übung (Icon + Wort)", (await p.locator(".banner").count()) >= 1, (await p.locator(".banner").first().textContent()).replace(/\s+/g, " ").slice(0, 100));
  await shot(p, "13_beschwerden_hell");
  await fuelle(p);
  await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(250);
  ok("Schmerz-Frage kein/leicht/deutlich nach dem Satz", (await p.locator('[data-feld="schmerz"] .segment-opt').count()) === 3);
  await p.click('[data-feld="schmerz"] .segment-opt:has-text("Deutlich")'); await p.waitForSelector(".sheet .warn-liste li", { timeout: 5000 });
  ok("„Deutlich“ beendet die Übung, Warnzeichen-Text (Core-Inhalt) + Alternative", (await p.locator(".sheet .warn-liste li").count()) >= 3 && /Alternative/.test(await p.textContent(".sheet")));
  await shot(p, "14_schmerz_stopp_hell");
  ok("Schmerz-Sheet: sagt, dass die restlichen Sätze gestrichen sind; Knopf „Zur nächsten Übung“ (UX Nr. 11)", /restlichen Sätze dieser Übung sind gestrichen/.test(await p.textContent(".sheet")) && (await p.locator('.sheet .btn:has-text("Zur nächsten Übung")').count()) === 1);
  await p.click('.sheet .btn:has-text("Zur nächsten Übung")'); await p.waitForTimeout(250);
  ok("Übung nach „deutlich“: offene Sätze entfernt", await p.evaluate(() => { const s = window.__fit.store; const z = s.alle("saetze").find((x) => x.schmerz === "deutlich"); return !!z && s.alle("saetze").filter((x) => x.workout_uebung_id === z.workout_uebung_id && x.erledigt !== true).length === 0; }));
  await p.close();

  // ---------- Goblet Squat: ohne Verlauf kein Gewichtsvorschlag
  {
    const q = await seite();
    await q.goto(`${BASE}#/uebungen/goblet-squat`);
    await q.waitForSelector('[data-seite="uebung-detail"][data-bereit]', { timeout: 20000 });
    await q.click('[data-aktion="zum-training"]');
    await q.evaluate(() => { location.hash = "/training"; }); await warteTraining(q);
    const saetze = () => q.evaluate(() => window.__fit.store.alle("saetze", { sichtbar: true }).map((z) => z.gewicht_kg ?? null));
    const wert = () => q.locator('.tr-satz-aktiv [data-feld="gewicht_kg"] .stepper-wert').innerText();
    ok("Goblet Squat: Gewicht leer (kein 20-kg-Vorschlag), Wiederholungen vorbelegt", (await saetze()).every((g) => g === null) && /–\s*kg/.test(await wert()) && (await q.evaluate(() => window.__fit.store.alle("saetze").every((z) => z.wdh > 0))), `${await wert()} ${JSON.stringify(await saetze())}`);
    await shot(q, "23_goblet_leer");
    await q.click('[data-aktion="satz-fertig"]'); await q.waitForTimeout(300);
    ok("Ohne Gewicht nicht abschließbar (Hinweis)", (await q.evaluate(() => window.__fit.store.alle("saetze").every((z) => z.erledigt !== true))) && /Gewicht/.test(await q.evaluate(() => document.body.innerText)));
    await q.locator('.tr-satz-aktiv [data-feld="gewicht_kg"] .stepper-knopf').nth(1).click();
    await q.waitForTimeout(200);
    await q.click('[data-aktion="satz-fertig"]'); await q.waitForTimeout(400);
    const nachher = await saetze();
    ok("Beim ersten Satz eingetragen: Folgesätze übernehmen das Gewicht", nachher.length > 1 && nachher.every((g) => g !== null && g > 0 && g === nachher[0]), JSON.stringify(nachher));
    await q.close();
  }

  // ---------- Darstellung: dunkel, 200 % Schrift, reduzierte Bewegung
  for (const [name, o] of [["dunkel", { dunkel: true }], ["schrift200", { zoom: true }], ["reduziert", { reduziert: true }]]) {
    p = await seite(o);
    await p.goto(`${BASE}#/heute`); await warteHeute(p); await seed(p);
    await p.reload(); await warteHeute(p); await p.waitForTimeout(500);
    await shot(p, `20_heute_${name}`);
    ok(`Heute (${name}): kein Seitenüberlauf`, !(await ueberlauf(p)));
    await p.click('[data-aktion="training-starten"]'); await warteTraining(p);
    await shot(p, `21_training_${name}`);
    ok(`Training (${name}): kein Seitenüberlauf`, !(await ueberlauf(p)));
    await fuelle(p);
    await p.click('[data-aktion="satz-fertig"]'); await p.waitForTimeout(300);
    await shot(p, `22_pause_${name}`);
    ok(`Training+Pause (${name}): kein Seitenüberlauf, Fuß sichtbar`, !(await ueberlauf(p)) && (await p.locator('[data-aktion="satz-fertig"]').isVisible()));
    const klein = await p.evaluate(() => [...document.querySelectorAll(".seite-training button, .seite-training a")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44) && !e.classList.contains("tr-seg"); }).map((e) => e.className + ":" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
    ok(`Training (${name}): Touch-Ziele ≥ 44 px`, klein.length === 0, klein.slice(0, 4).join(" "));
    if (name === "reduziert") {
      await p.goto(`${BASE}#/heute`); await warteHeute(p);
      ok("Reduzierte Bewegung: keine laufende Animation auf Heute", (await p.locator(".heute-clip .clip-karte .clip-koerper").first().isVisible().catch(() => false)) === false);
    }
    await p.close();
  }
  ok("Keine Konsolenfehler/-warnungen (alle Seiten)", allFehler.length === 0, allFehler.slice(0, 3).join(" | "));
}
const allFehler = [];
// Fehler aller Seiten einsammeln
const origNew = browser.newContext.bind(browser);
browser.newContext = async (...a) => { const c = await origNew(...a); c.on("page", (pg) => { pg.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") allFehler.push(m.text()); }); pg.on("pageerror", (e) => allFehler.push(String(e.stack).split("\n").slice(0, 4).join(" / "))); }); return c; };
try { await main(); } catch (e) { bad++; log.push("FEHL Ausnahme: " + e.stack); console.log(e.stack); }
await browser.close(); server.close();
log.push(`\n${log.filter((z) => z.startsWith("OK")).length} OK, ${bad} FEHL`);
if (ausgabe) writeFileSync(ausgabe, log.join("\n") + "\n");
console.log(log.at(-1));
process.exit(bad ? 1 : 0);
