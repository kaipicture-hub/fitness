// WP8-Prüfung: Screens (390 px, hell/dunkel, 200 % Schrift, reduzierte Bewegung) + eigene A11y-/Funktionsprüfungen.
// Aufruf: node checks/ui_check.mjs <dist-ordner> <screens-ordner>
// (dist = Ausgabe von `scripts/esbuild-lokal.mjs` bzw. ein Vite-Build mit VITE_GALERIE=1). axe-core ist hier nicht verfügbar.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";

const req = createRequire(import.meta.url);
let pw;
try { pw = req("playwright"); } catch { pw = createRequire("/opt/npm-tools/")("playwright"); }
const { chromium } = pw;

const [dist, shots] = process.argv.slice(2);
if (!dist || !shots) { console.error("Aufruf: ui_check.mjs <dist> <screens>"); process.exit(2); }
mkdirSync(shots, { recursive: true });

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const server = createServer((rq, rs) => {
  let p = normalize(decodeURIComponent((rq.url ?? "/").split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  if (p.endsWith("/")) p += "index.html";
  const f = join(dist, p);
  if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { rs.writeHead(404).end(); return; }
  rs.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const ergebnisse = [];
const ok = (name, bedingung, detail = "") => {
  ergebnisse.push({ name, ok: !!bedingung, detail });
  console.log(`${bedingung ? "OK  " : "FEHL"} ${name}${detail ? " – " + detail : ""}`);
};

const browser = await chromium.launch();
const kontext = async (opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "de-DE", ...opts });
  const page = await ctx.newPage();
  page.fehler = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") page.fehler.push(m.text()); });
  page.on("pageerror", (e) => page.fehler.push(String(e)));
  return { ctx, page };
};
const gehe = async (page, hash) => { await page.goto(`${BASE}#${hash}`); await page.waitForSelector("main.inhalt > *"); };

// ---------- in der Seite ausgeführte Prüfer ----------
const PRUEFER = {
  zielgroessen: () => {
    const wurzel = document.querySelector("dialog[open]") ?? document; // modal: nur Dialoginhalt ist bedienbar
    const sel = 'a[href], button, input, [role="radio"], [role="switch"], [tabindex="0"]';
    const probleme = [];
    for (const el of wurzel.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("[hidden]") || el.classList.contains("skip-link")) continue;
      // Tippfläche prüfen: Treffer an den Rändern eines 44×44-Quadrats um die Mitte muss das Element (oder Kind) sein
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const punkte = [[cx - 21.5, cy], [cx + 21.5, cy], [cx, cy - 21.5], [cx, cy + 21.5]];
      let flaeche = true;
      if (r.width < 44 || r.height < 44) {
        for (const [x, y] of punkte) {
          if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; // außerhalb Sichtbereich: nicht prüfbar
          const t = document.elementFromPoint(x, y);
          if (!t || !(el === t || el.contains(t) || t.contains(el))) { flaeche = false; break; }
        }
      }
      if (!flaeche) probleme.push(`${el.tagName.toLowerCase()}.${el.className || ""} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return probleme;
  },
  namen: () => {
    const probleme = [];
    const text = (el) => {
      const lb = el.getAttribute("aria-labelledby");
      if (lb) return lb.split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? "").join(" ").trim();
      return (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("title") ?? "").trim();
    };
    for (const el of document.querySelectorAll('a[href], button, input, [role="radio"], [role="switch"], [role="radiogroup"], [role="group"], dialog, nav, [role="list"]')) {
      if (el.closest("[hidden]")) continue;
      if (!text(el)) probleme.push(`${el.tagName.toLowerCase()}.${el.className}`);
    }
    return probleme;
  },
  struktur: () => {
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    const doppelt = ids.filter((id, i) => ids.indexOf(id) !== i);
    const ariaRef = [];
    for (const el of document.querySelectorAll("[aria-labelledby],[aria-describedby]")) {
      for (const a of ["aria-labelledby", "aria-describedby"]) {
        for (const i of (el.getAttribute(a) ?? "").split(/\s+/).filter(Boolean)) if (!document.getElementById(i)) ariaRef.push(`${a}→${i}`);
      }
    }
    const hs = [...document.querySelectorAll("h1,h2,h3")].map((e) => +e.tagName[1]);
    let sprung = false;
    hs.forEach((n, i) => { if (i > 0 && n > hs[i - 1] + 1) sprung = true; });
    return {
      lang: document.documentElement.lang, h1: document.querySelectorAll("h1").length, main: document.querySelectorAll("main").length,
      navLabel: !!document.querySelector("nav[aria-label]"), doppelt, ariaRef, ueberschriftenSprung: sprung,
      ueberlauf: document.documentElement.scrollWidth > document.documentElement.clientWidth || document.body.scrollWidth > innerWidth,
      imgOhneAlt: [...document.querySelectorAll("img:not([alt])")].length,
    };
  },
  kontrast: () => {
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
    const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const misch = (v, h) => ({ r: v.r * v.a + h.r * (1 - v.a), g: v.g * v.a + h.g * (1 - v.a), b: v.b * v.a + h.b * (1 - v.a), a: 1 });
    const hintergrund = (el) => {
      const kette = [];
      for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { kette.push(c); if (c.a === 1) break; } }
      let basis = { r: 255, g: 255, b: 255, a: 1 };
      for (const c of kette.reverse()) basis = misch(c, basis);
      return basis;
    };
    const probleme = []; let geprueft = 0;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const gesehen = new Set();
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || gesehen.has(el) || el.closest('[hidden],.nur-sr,[aria-disabled="true"],:disabled')) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden") continue;
      gesehen.add(el);
      let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
      if (op < 0.99) continue;
      const bg = hintergrund(el); const fg = misch(parse(cs.color), bg);
      const l1 = lum(fg), l2 = lum(bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const gross = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
      geprueft++;
      if (ratio < (gross ? 3 : 4.5)) probleme.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 20)}" (${el.className || el.tagName})`);
    }
    return { geprueft, probleme };
  },
  fokusSichtbar: () => {
    const el = document.activeElement; if (!el || el === document.body) return null;
    const cs = getComputedStyle(el);
    return { tag: el.tagName, outline: cs.outlineStyle, breite: parseFloat(cs.outlineWidth) };
  },
};

// ---------- 1. Screens + Auswertung je Theme ----------
const ROUTEN = [["heute", "/heute"], ["plaene", "/plaene"], ["uebungen", "/uebungen"], ["fortschritt", "/fortschritt"], ["profil", "/profil"], ["galerie", "/dev/komponenten"], ["unbekannt", "/gibtsnicht"]];
for (const theme of ["light", "dark"]) {
  const t = theme === "light" ? "hell" : "dunkel";
  const { ctx, page } = await kontext({ colorScheme: theme });
  for (const [name, hash] of ROUTEN) {
    await gehe(page, hash);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shots, `${name}_${t}.png`) });
    const k = await page.evaluate(PRUEFER.kontrast);
    ok(`Kontrast ${name} ${t} (${k.geprueft} Textelemente ≥ 4,5/3)`, k.probleme.length === 0, k.probleme.slice(0, 5).join("; "));
    const z = await page.evaluate(PRUEFER.zielgroessen);
    ok(`Touch ≥ 44 px ${name} ${t}`, z.length === 0, z.slice(0, 4).join("; "));
    const n = await page.evaluate(PRUEFER.namen);
    ok(`Zugängliche Namen ${name} ${t}`, n.length === 0, n.join("; "));
    const s = await page.evaluate(PRUEFER.struktur);
    ok(`Struktur ${name} ${t}`, s.lang === "de" && s.h1 === 1 && s.main === 1 && s.navLabel && !s.doppelt.length && !s.ariaRef.length && !s.ueberlauf && !s.ueberschriftenSprung, JSON.stringify(s));
  }
  ok(`keine Konsolenfehler (${t})`, page.fehler.length === 0, page.fehler.join(" | "));
  await ctx.close();
}

// ---------- 2. Galerie: Sheet/Zahlenfeld/Toast Screens + Funktion ----------
for (const theme of ["light", "dark"]) {
  const t = theme === "light" ? "hell" : "dunkel";
  const { ctx, page } = await kontext({ colorScheme: theme });
  await gehe(page, "/dev/komponenten");
  await page.getByRole("button", { name: "Toast zeigen" }).click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(shots, `galerie_toast_${t}.png`) });
  await page.getByRole("button", { name: /Gewicht, 45 kg, ändern/ }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, `zahlenfeld_${t}.png`) });
  const k = await page.evaluate(PRUEFER.kontrast); ok(`Kontrast Zahlenfeld ${t}`, k.probleme.length === 0, k.probleme.join("; "));
  const z = await page.evaluate(PRUEFER.zielgroessen); ok(`Touch Zahlenfeld ${t}`, z.length === 0, z.join("; "));
  await ctx.close();
}

// 200 % Schrift
{
  const { ctx, page } = await kontext({ colorScheme: "light" });
  for (const [name, hash] of ROUTEN.slice(0, 6)) {
    await gehe(page, hash);
    await page.addStyleTag({ content: "html{font-size:200% !important}" });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(shots, `${name}_hell_schrift200.png`) });
    const s = await page.evaluate(PRUEFER.struktur);
    ok(`kein horizontaler Überlauf bei 200 % Schrift (${name})`, !s.ueberlauf);
  }
  await ctx.close();
}

// ---------- 3. Funktion / Tastatur ----------
{
  const { ctx, page } = await kontext({ colorScheme: "light" });
  await page.goto(BASE);
  await page.waitForSelector("main.inhalt > *");
  // WP10b: erster Start zeigt die Einrichtung; „Einrichtung später“ führt auf „Heute“
  await page.getByRole("button", { name: "Einrichtung später" }).click();
  await page.waitForSelector("[data-seite='heute']");
  ok("Start auf „Heute“", (await page.evaluate(() => location.hash)) === "#/heute" && (await page.locator("h1").textContent()) === "Heute");
  const tabs = page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link");
  ok("4 Tabs in Navigation", (await tabs.count()) === 4, (await tabs.allTextContents()).join(","));
  ok("Tab „Heute“ aktuell", (await page.locator('.tab[aria-current="page"]').textContent()) === "Heute");
  await tabs.nth(2).click();
  await page.waitForFunction(() => location.hash === "#/uebungen" && document.querySelector("h1")?.textContent === "Übungen");
  await page.waitForTimeout(300);
  ok("Tab-Wechsel → Übungen (Titel, aria-current, Fokus auf h1)", (await page.locator("h1").textContent()) === "Übungen" && (await page.locator('.tab[aria-current="page"]').textContent()) === "Übungen" && (await page.evaluate(() => document.activeElement?.tagName)) === "H1");
  ok("Dokumenttitel", (await page.title()) === "Übungen – Fitness", await page.title());
  await page.goBack();
  await page.waitForFunction(() => location.hash === "#/heute" && document.querySelector("h1")?.textContent === "Heute");
  ok("Zurück (history) → Heute", (await page.locator("h1").textContent()) === "Heute");
  await page.getByRole("link", { name: "Profil und Einstellungen" }).click();
  await page.waitForFunction(() => location.hash === "#/profil" && document.querySelector("h1")?.textContent === "Profil");
  await page.waitForTimeout(300);
  ok("Profil oben rechts erreichbar, kein Tab aktiv", (await page.locator('.tab[aria-current="page"]').count()) === 0 && (await page.locator(".profil-knopf[aria-current=page]").count()) === 1);
  // Theme umschalten
  await page.getByRole("radio", { name: "Dunkel" }).click();
  ok("Darstellung „Dunkel“ setzt data-theme", (await page.evaluate(() => document.documentElement.dataset.theme)) === "dunkel" && (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(11, 18, 32)");
  await page.keyboard.press("ArrowLeft");
  ok("Segment: Pfeiltaste wechselt Auswahl (Roving)", (await page.getByRole("radio", { name: "Hell" }).getAttribute("aria-checked")) === "true");
  await page.getByRole("radio", { name: "Hell" }).click();
  ok("Darstellung „Hell“ erzwingt hell trotz Systemwert", (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(243, 244, 246)");
  await page.getByRole("switch", { name: "Bewegung reduzieren" }).click();
  ok("Bewegung reduzieren: Attribut + Dauer 0", (await page.evaluate(() => document.documentElement.dataset.bewegung)) === "reduziert" && (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dur-base").trim())) .replace(/^0?\./, "0.") === "0.01ms");
  await page.reload();
  ok("Einstellungen bleiben nach Neuladen", (await page.evaluate(() => document.documentElement.dataset.theme)) === "hell" && (await page.evaluate(() => document.documentElement.dataset.bewegung)) === "reduziert");
  await page.evaluate(() => localStorage.clear());
  await ctx.close();
}
{
  const { ctx, page } = await kontext({ colorScheme: "light" });
  await gehe(page, "/dev/komponenten");
  // Stepper
  const gew = page.getByRole("group", { name: "Gewicht" });
  await gew.getByRole("button", { name: /erhöhen/ }).click();
  ok("Stepper + → 47,5", (await gew.locator(".stepper-wert > span").first().textContent()) === "47,5");
  await gew.getByRole("button", { name: /verringern/ }).click(); await gew.getByRole("button", { name: /verringern/ }).click();
  ok("Stepper − − → 42,5", (await gew.locator(".stepper-wert > span").first().textContent()) === "42,5");
  const wdh = page.getByRole("group", { name: "Wiederholungen" });
  await wdh.getByRole("button", { name: /erhöhen/ }).click();
  ok("Stepper ganzzahlig 10 → 11", (await wdh.locator(".stepper-wert > span").first().textContent()) === "11");
  // Halten wiederholt
  const plus = wdh.getByRole("button", { name: /erhöhen/ });
  const box = await plus.boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
  const nachHalten = +(await wdh.locator(".stepper-wert > span").first().textContent());
  ok("Stepper: Halten wiederholt", nachHalten >= 14, String(nachHalten));
  // Zahlenfeld
  await gew.getByRole("button", { name: /Gewicht, 42,5 kg, ändern/ }).click();
  const dlg = page.getByRole("dialog", { name: "Gewicht" });
  ok("Zahlenfeld öffnet als modaler Dialog", await dlg.isVisible());
  ok("Fokus im Dialog", await page.evaluate(() => !!document.activeElement?.closest("dialog")));
  await dlg.getByRole("button", { name: "6", exact: true }).click(); await dlg.getByRole("button", { name: "7", exact: true }).click();
  await dlg.getByRole("button", { name: "Komma" }).click(); await dlg.getByRole("button", { name: "5", exact: true }).click();
  ok("Zahlenfeld Ziffern ersetzen Vorwert → 67,5", (await dlg.locator(".zf-anzeige").textContent()).startsWith("67,5"));
  await dlg.getByRole("button", { name: "Letzte Ziffer löschen" }).click();
  await dlg.getByRole("button", { name: "Erhöhen" }).click();
  ok("Zahlenfeld Löschen + ± (67 → 69,5)", (await dlg.locator(".zf-anzeige").textContent()).startsWith("69,5"), await dlg.locator(".zf-anzeige").textContent());
  await dlg.getByRole("button", { name: "OK" }).click();
  await page.waitForSelector("dialog", { state: "detached" });
  ok("OK übernimmt Wert, Dialog weg", (await gew.locator(".stepper-wert > span").first().textContent()) === "69,5");
  ok("Fokus kehrt zum Wertfeld zurück", await page.evaluate(() => document.activeElement?.classList.contains("stepper-wert")));
  // Bereichsprüfung
  await gew.getByRole("button", { name: /ändern/ }).click();
  await dlg.getByRole("button", { name: "9", exact: true }).click(); await dlg.getByRole("button", { name: "9", exact: true }).click(); await dlg.getByRole("button", { name: "9", exact: true }).click(); await dlg.getByRole("button", { name: "9", exact: true }).click();
  await dlg.getByRole("button", { name: "OK" }).click();
  ok("Wert außerhalb des Bereichs: Meldung, Dialog bleibt", (await dlg.locator(".zf-fehler").textContent()).includes("Erlaubt") && (await dlg.isVisible()));
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog", { state: "detached" });
  ok("Esc schließt, Wert unverändert", (await gew.locator(".stepper-wert > span").first().textContent()) === "69,5");
  // Direkttastatur per langem Druck
  const wk = gew.locator(".stepper-wert"); const wb = await wk.boundingBox();
  await page.mouse.move(wb.x + wb.width / 2, wb.y + wb.height / 2); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  const feld = page.getByRole("dialog", { name: "Gewicht" }).getByRole("textbox");
  ok("Langes Drücken → Direkttastatur (Eingabefeld fokussiert)", (await feld.isVisible()) && (await page.evaluate(() => document.activeElement?.tagName)) === "INPUT");
  await feld.fill("52,5"); await page.keyboard.press("Enter");
  await page.waitForSelector("dialog", { state: "detached" });
  ok("Direkteingabe + Enter → 52,5", (await gew.locator(".stepper-wert > span").first().textContent()) === "52,5");
  // Sheet
  await page.getByRole("button", { name: "Sheet öffnen" }).click();
  const sh = page.getByRole("dialog", { name: "Beispiel-Sheet" });
  ok("Sheet modal", await sh.isVisible());
  for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
  ok("Fokusfalle im Sheet", await page.evaluate(() => !!document.activeElement?.closest("dialog")));
  await page.keyboard.press("Escape");
  ok("Esc schließt Sheet, Fokus zurück auf Auslöser", (await page.evaluate(() => document.activeElement?.textContent)) === "Sheet öffnen");
  // Chip
  const chipEl = page.getByRole("button", { name: "Rücken" });
  await chipEl.click();
  ok("Chip schaltet aria-pressed und zeigt Haken", (await chipEl.getAttribute("aria-pressed")) === "true" && (await chipEl.locator("svg").count()) === 1);
  // Deaktivierter Button
  const dis = page.getByRole("button", { name: "Deaktiviert" });
  ok("Deaktiviert: aria-disabled + Hinweis verknüpft", (await dis.getAttribute("aria-disabled")) === "true" && (await dis.getAttribute("aria-describedby")) !== null);
  // Toast
  await page.getByRole("button", { name: "Toast zeigen" }).click();
  ok("Toast sichtbar in Live-Region", await page.locator('[role="status"].toast-host .toast').isVisible());
  await page.waitForTimeout(4600);
  ok("Toast verschwindet nach ~4 s", (await page.locator(".toast").count()) === 0);
  // Fokus sichtbar
  await page.keyboard.press("Tab");
  const f = await page.evaluate(PRUEFER.fokusSichtbar);
  ok("Fokusrahmen sichtbar (≥ 2 px)", f && f.outline !== "none" && f.breite >= 2, JSON.stringify(f));
  // Virtualisierte Liste
  const liste = page.getByRole("list", { name: /Virtualisierte Liste/ });
  const n0 = await liste.locator("[role=listitem]").count();
  ok("Liste 702 Einträge: wenige DOM-Zeilen", n0 > 0 && n0 < 30, `${n0} Zeilen`);
  const t0 = Date.now();
  await liste.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(150);
  const letzte = await liste.locator("[role=listitem]").last().getAttribute("aria-posinset");
  ok("Liste scrollt bis Eintrag 702, weiterhin wenige Zeilen", letzte === "702" && (await liste.locator("[role=listitem]").count()) < 30, `${letzte}, ${Date.now() - t0} ms`);
  ok("Liste per Tastatur erreichbar (tabindex 0)", (await liste.getAttribute("tabindex")) === "0");
  ok("keine Konsolenfehler (Galerie-Funktion)", page.fehler.length === 0, page.fehler.join(" | "));
  await ctx.close();
}
// reduzierte Bewegung (System)
{
  const { ctx, page } = await kontext({ reducedMotion: "reduce" });
  await gehe(page, "/dev/komponenten");
  const d = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dur-base").trim());
  ok("prefers-reduced-motion: Dauern auf 0,01 ms", d.replace(/^0?\./, "0.") === "0.01ms", d);
  await page.getByRole("button", { name: "Sheet öffnen" }).click();
  await page.waitForTimeout(150);
  const an = await page.evaluate(() => getComputedStyle(document.querySelector("dialog.sheet")).animationName);
  ok("Sheet: reduzierte Bewegung → nur Einblenden (fade-ein)", an === "fade-ein", an);
  await ctx.close();
}
// Bundle
{
  const js = readFileSync(join(dist, "app.js")); const css = readFileSync(join(dist, "app.css"));
  const gz = gzipSync(js).length + gzipSync(css).length;
  ok("Bundle ≤ 300 kB gz (JS+CSS)", gz < 300 * 1024, `${(gz / 1024).toFixed(1)} kB gz`);
}

await browser.close(); server.close();
const fehl = ergebnisse.filter((e) => !e.ok);
console.log(`\n${ergebnisse.length - fehl.length}/${ergebnisse.length} Prüfungen bestanden`);
process.exit(fehl.length ? 1 : 0);
