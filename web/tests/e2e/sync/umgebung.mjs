// Testumgebung der Sync-E2E-Tests: Bundle bauen (esbuild), echten Add-on-Server (addon/server.py) starten, davor ein
// Ingress-Stellvertreter (Pfadpräfix + X-Remote-User-*) mit einschaltbaren Störungen, Chromium-„Geräte“ mit IndexedDB.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HIER = dirname(fileURLToPath(import.meta.url));
export const WEB = join(HIER, "..", "..", "..");
export const REPO = join(WEB, "..");
export const PRAEFIX = "/api/hassio_ingress/e2e-Token_1";
export const ADMIN = { "x-remote-user-id": "u-besitzer", "x-remote-user-name": "besitzer", "x-remote-user-groups": "system-admin" };
const PYTHON = process.env.FITNESS_PYTHON ?? "python3";

/** Paket aus web/node_modules, sonst aus der globalen Werkzeugablage der Entwicklungsumgebung. */
function lade(name) {
  try { return createRequire(import.meta.url)(name); } catch { return createRequire("/opt/npm-tools/")(name); }
}

export const temp = (praefix) => mkdtempSync(join(tmpdir(), `fitness-e2e-${praefix}-`));
export const weg = (pfad) => rmSync(pfad, { recursive: true, force: true });
export const schlaf = (ms) => new Promise((r) => setTimeout(r, ms));

/** Baut geraet.js (ohne UI) und app.js (echte UI) in ein Verzeichnis, das der Add-on-Server als `static` ausliefert. */
export async function baue() {
  const esbuild = lade("esbuild");
  const aus = temp("dist");
  const gemeinsam = {
    bundle: true, format: "esm", target: "es2022", minify: false, loader: { ".json": "json" }, logLevel: "warning",
    tsconfig: join(WEB, "tsconfig.json"),
    alias: {
      "@fitness/core": join(WEB, "core/src/index.ts"),
      "@fitness/platform": join(WEB, "platform/src/index.ts"),
      "@fitness/render": join(WEB, "render/src/index.ts"),
    },
    define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "true", "import.meta.env.VITE_GALERIE": '"1"' },
  };
  await esbuild.build({ ...gemeinsam, entryPoints: { geraet: join(HIER, "geraet.js"), app: join(HIER, "app.js") }, outdir: aus });
  await esbuild.build({ entryPoints: { app: join(WEB, "ui/src/styles/index.css") }, bundle: true, outdir: aus, logLevel: "warning" });
  const html = readFileSync(join(WEB, "ui/index.html"), "utf8")
    .replace('href="./src/styles/index.css"', 'href="./app.css"').replace('src="./src/main.ts"', 'src="./app.js"');
  writeFileSync(join(aus, "index.html"), html);
  writeFileSync(join(aus, "geraet.html"), '<!doctype html><meta charset="utf-8"><title>Gerät</title><script type="module" src="./geraet.js"></script>');
  const inhalt = join(REPO, "dist/content");
  if (!existsSync(join(inhalt, "manifest.json"))) throw new Error("Inhaltspaket fehlt (python3 tools/content_build.py): " + inhalt);
  cpSync(inhalt, join(aus, "content"), { recursive: true });
  return aus;
}

async function freierPort() {
  return await new Promise((ok) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); });
  });
}

/**
 * Echter Add-on-Server als Kindprozess. `ingressPflicht`: wie im Betrieb (nur 172.30.32.2 wird geglaubt), sonst
 * Entwicklungsmodus (Header von 127.0.0.1 gelten = Ingress-Simulation). `stoppe("SIGKILL")` + `starte()` = Absturz/Neustart.
 */
export async function addonServer({ daten = temp("daten"), env = {}, static: statisch } = {}) {
  const port = await freierPort();
  const s = { port, daten, db: join(daten, "fitness_v1.db"), basis: `http://127.0.0.1:${port}`, ausgabe: "", kind: null, env: { ...env } };
  s.starte = async () => {
    const e = {
      PATH: process.env.PATH, PYTHONUNBUFFERED: "1", FITNESS_PORT: String(port), FITNESS_HOST: "127.0.0.1", FITNESS_REQUIRE_INGRESS: "0",
      FITNESS_DEV: "1", FITNESS_DB: s.db, FITNESS_TABLES: join(REPO, "schema/tables.json"), FITNESS_OPTIONS: join(daten, "options.json"),
      FITNESS_RATE_PRO_MINUTE: "100000", ...(statisch ? { FITNESS_STATIC: statisch } : {}), ...s.env,
    };
    s.kind = spawn(PYTHON, ["-I", join(REPO, "addon/server.py")], { env: e, stdio: ["ignore", "pipe", "pipe"] });
    s.kind.stdout.on("data", (d) => { s.ausgabe += d; });
    s.kind.stderr.on("data", (d) => { s.ausgabe += d; });
    const bis = Date.now() + 20_000;
    for (;;) {
      if (s.kind.exitCode !== null) throw new Error("Server beendet: " + s.ausgabe);
      try { await fetch(s.basis + "/api/v1/info", { headers: ADMIN }); return s; } catch { /* noch nicht da */ }
      if (Date.now() > bis) throw new Error("Server startet nicht: " + s.ausgabe);
      await schlaf(50);
    }
  };
  s.stoppe = async (signal = "SIGTERM") => {
    const k = s.kind;
    if (!k || k.exitCode !== null || k.signalCode !== null) return;
    const ende = new Promise((r) => k.once("exit", r));
    k.kill(signal);
    await ende;
  };
  s.api = async (methode, pfad, body, header = ADMIN) => {
    const r = await fetch(s.basis + pfad, {
      method: methode, headers: { ...header, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  /** Serverbestand ohne die servergepflegte Tabelle `geraete`, vergleichbar. */
  s.stand = async () => {
    const r = await s.api("GET", "/api/v1/export");
    if (r.status !== 200) throw new Error("Export " + r.status);
    return normiere(r.json.rows);
  };
  process.once("exit", () => s.kind?.kill("SIGKILL"));
  return await s.starte();
}

const kanon = (v) => (Array.isArray(v) ? v.map(kanon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, kanon(v[k])])) : v);
export function normiere(rows) {
  return rows.filter((r) => r.tbl !== "geraete").map((r) => kanon({ tbl: r.tbl, id: r.id, data: r.data, hlc: r.hlc }))
    .sort((a, b) => (`${a.tbl}\u0000${a.id}` < `${b.tbl}\u0000${b.id}` ? -1 : 1));
}

/**
 * Ingress-Stellvertreter. `stoerung(req)` darf liefern: "vorher" (Verbindung kappen, Server sieht nichts),
 * "nachher" (Server verarbeitet, Antwort geht verloren) oder nichts.
 */
export async function ingress(server) {
  const p = { stoerung: null, anfragen: [] };
  const srv = createServer((rq, rs) => {
    if (!rq.url.startsWith(PRAEFIX + "/")) { rs.writeHead(404).end(); return; }
    const teile = [];
    rq.on("data", (d) => teile.push(d));
    rq.on("end", () => void (async () => {
      const body = Buffer.concat(teile);
      const pfad = rq.url.slice(PRAEFIX.length);
      const art = await p.stoerung?.({ methode: rq.method, pfad, body });
      if (art === "vorher") { rq.socket.destroy(); return; }
      const header = { ...rq.headers, host: `127.0.0.1:${server.port}`, connection: "close" };
      for (const k of Object.keys(header)) if (k.startsWith("x-remote-")) delete header[k]; // der Supervisor setzt sie selbst
      Object.assign(header, ADMIN);
      const t0 = Date.now();
      const weiter = request({ host: "127.0.0.1", port: server.port, method: rq.method, path: pfad, headers: header }, (antwort) => {
        const stuecke = [];
        antwort.on("data", (d) => stuecke.push(d));
        antwort.on("end", () => {
          const daten = Buffer.concat(stuecke);
          if (pfad.startsWith("/api/")) p.anfragen.push({ methode: rq.method, pfad, status: antwort.statusCode, rein: body.length, raus: daten.length, ms: Date.now() - t0 });
          if (art === "nachher") { rq.socket.destroy(); return; }
          rs.writeHead(antwort.statusCode, antwort.headers).end(daten);
        });
      });
      weiter.on("error", () => rq.socket.destroy()); // Server weg
      weiter.end(body);
    })());
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  p.url = `http://127.0.0.1:${srv.address().port}${PRAEFIX}`;
  p.stoppe = () => new Promise((r) => { srv.closeAllConnections(); srv.close(r); });
  return p;
}

export async function browserStarten() {
  return await lade("playwright").chromium.launch();
}

/**
 * Ein „Gerät“ = eigener Browser-Kontext (eigene IndexedDB). `window.__skew` (ms) verstellt Date.now.
 * Konsolen-/Seitenfehler landen in `page.fehler`.
 */
async function seiteNeu(browser, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "de-DE", timezoneId: "Europe/Berlin" });
  await ctx.addInitScript(() => {
    const echt = Date.now.bind(Date);
    window.__skew = Number(sessionStorage.getItem("skew") || 0);
    Date.now = () => echt() + window.__skew;
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(opt.zeit ?? 30_000);
  page.fehler = [];
  page.on("pageerror", (e) => page.fehler.push(e.message));
  return { ctx, page };
}

export async function geraet(browser, proxy, id, opt = {}) {
  const { ctx, page } = await seiteNeu(browser, opt);
  const g = { id, ctx, page };
  g.lade = async () => {
    await page.goto(proxy.url + "/geraet.html");
    await page.waitForFunction(() => window.E2E?.bereit);
    await page.evaluate((o) => window.E2E.oeffne(o), { geraetId: id, basis: proxy.url, ...opt });
  };
  g.tu = (fn, arg) => page.evaluate(fn, arg);
  g.offline = (an) => ctx.setOffline(an);
  g.uhr = (ms) => page.evaluate((v) => { window.__skew = v; sessionStorage.setItem("skew", String(v)); }, ms);
  g.sync = () => page.evaluate(async () => { const e = await window.E2E.client.sync(); await window.E2E.store.flush(); return e; });
  g.stand = async () => normiere(await page.evaluate(() => window.E2E.store.snapshot().map((r) => ({ ...r }))));
  g.abgelehnte = () => page.evaluate(async () => (await window.E2E.client.abgelehnte()).map((a) => ({ ...a })));
  g.status = () => page.evaluate(() => window.E2E.client.getStatus());
  g.zeile = (tbl, zid) => page.evaluate(([t, i]) => { const r = window.E2E.store.rohZeile(t, i); return r ? { ...r.data } : null; }, [tbl, zid]);
  g.zu = () => ctx.close();
  await g.lade();
  return g;
}

/**
 * Echte Oberfläche über den Ingress öffnen. Geräte-ID und Sync-Client stellt die Oberfläche selbst (lib/websync.ts);
 * hier wird nur gewartet und über den Galerie-Zugriff `window.__fit` zugesehen.
 */
export async function app(browser, proxy, name) {
  const { ctx, page } = await seiteNeu(browser);
  const g = { name, ctx, page };
  g.verbinde = () => page.waitForFunction(() => window.__fit?.sync() && document.querySelector("#app [data-seite]"));
  g.sync = () => page.evaluate(async () => { const e = await window.__fit.sync().sync(); await window.__fit.store.flush(); return e; });
  g.status = () => page.evaluate(() => window.__fit.sync().getStatus());
  g.stand = async () => normiere(await page.evaluate(() => window.__fit.store.snapshot().map((r) => ({ ...r }))));
  g.geraetId = () => page.evaluate(() => window.__fit.store.geraetId);
  g.gehe = async (route, seite) => {
    await page.evaluate((r) => { location.hash = r; }, route);
    await page.locator(`[data-seite="${seite}"]`).waitFor();
  };
  g.zu = () => ctx.close();
  await page.goto(proxy.url + "/#/heute");
  await g.verbinde();
  return g;
}
