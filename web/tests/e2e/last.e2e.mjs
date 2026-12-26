// Last-E2E: 10-Jahres-Datensatz über echten Sync (Paging, Zeiten, Speicher, Server-DB-Größe) (WP15).
// Aufruf in web/: node --test tests/e2e/last.e2e.mjs   (JAHRE=1 für einen kurzen Lauf)
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { ADMIN, addonServer, baue, browserStarten, geraet, ingress, weg } from "./sync/umgebung.mjs";

const JAHRE = Number(process.env.JAHRE ?? 10);
const offen = [];
after(async () => { for (const f of offen.reverse()) await f(); });

const MB = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
const messung = [];
const merke = (name, wert) => { messung.push(`${name}: ${wert}`); console.log(`# ${name}: ${wert}`); };
async function zeit(name, fn) {
  const t = Date.now();
  const r = await fn();
  merke(name, `${((Date.now() - t) / 1000).toFixed(1)} s`);
  return r;
}
/** Höchster Arbeitsspeicher des Serverprozesses (nur Linux). */
function rss(pid) {
  try { return `${Math.round(Number(/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))[1]) / 1024)} MB`; } catch { return "n/a"; }
}
/** Vergleich großer Bestände ohne Übertragung aller Zeilen nach Node. */
const pruefsumme = (g) => g.tu(async () => {
  const kanon = (v) => (Array.isArray(v) ? v.map(kanon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, kanon(v[k])])) : v);
  const t = window.E2E.store.snapshot().filter((r) => r.tbl !== "geraete").map((r) => JSON.stringify(kanon({ tbl: r.tbl, id: r.id, data: r.data, hlc: r.hlc }))).sort().join("\n");
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return { n: t.split("\n").length, sha: [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("") };
});
const speicher = (g) => g.tu(async () => ({ heap: performance.memory?.usedJSHeapSize ?? 0, idb: (await navigator.storage.estimate()).usage ?? 0 }));

test(`${JAHRE} Jahre Daten: Erst-Sync zweier Geräte, Delta, Restore, Größen`, { timeout: 900_000 }, async () => {
  const dist = await baue();
  // Standard-Rate-Limit des Betriebs (60/min je Gerät)
  const server = await addonServer({ static: dist, env: { FITNESS_RATE_PRO_MINUTE: "60" } });
  const proxy = await ingress(server);
  const browser = await browserStarten();
  offen.push(() => { weg(dist); weg(server.daten); }, () => server.stoppe(), () => proxy.stoppe(), () => browser.close());

  const A = await geraet(browser, proxy, "last-a", { zeit: 600_000 });
  await zeit("A: Daten erzeugen und in IndexedDB speichern", () => A.tu(async (jahre) => {
    const s = window.E2E.store;
    const uebungen = ["kniebeuge", "liegestuetz", "plank", "bankdruecken-lh", "kreuzheben"];
    for (let n = 0; n < jahre * 156; n++) { // 3 Trainings je Woche, 4 Übungen, je 5 Sätze
      const datum = new Date(Date.UTC(2017, 0, 1) + n * 2.33 * 86_400_000).toISOString().slice(0, 10);
      s.transaktion((tx) => {
        const w = tx.einfuegen("workouts", { gestartet_am: Date.parse(datum), datum, zeitzone: "Europe/Berlin", status: "beendet" });
        for (let u = 0; u < 4; u++) {
          const wu = tx.einfuegen("workout_uebungen", { workout_id: w, uebung_id: uebungen[(n + u) % uebungen.length], position: `a${u}` });
          for (let i = 0; i < 5; i++) tx.einfuegen("saetze", { workout_uebung_id: wu, workout_id: w, position: `a${i}`, satz_typ: "arbeit", tracking: "gewicht_wdh", gewicht_kg: 40 + (n % 60), wdh: 8, erledigt: true });
        }
      });
    }
    for (let t = 0; t < jahre * 365; t++) s.einfuegen("koerperwerte", { datum: new Date(Date.UTC(2017, 0, 1) + t * 86_400_000).toISOString().slice(0, 10), gewicht_kg: 80 + (t % 100) / 10 });
    await s.flush();
  }, JAHRE));
  const zeilen = await A.tu(() => window.E2E.store.zeilenZahl);
  merke("Zeilen", zeilen);

  const vor = proxy.anfragen.length;
  let e = await zeit("A: Erst-Sync (Push)", () => A.sync());
  assert.equal(e.ok, true, JSON.stringify(e.fehler));
  assert.equal(e.endgueltigAbgelehnt, 0);
  const seiten = proxy.anfragen.slice(vor).filter((r) => r.pfad === "/api/v1/sync");
  assert.ok(seiten.every((r) => r.status === 200));
  assert.ok(seiten.length >= Math.ceil(zeilen / 2000), "Paging");
  merke("A: Anfragen / größte hin / größte zurück", `${seiten.length} / ${MB(Math.max(...seiten.map((r) => r.rein)))} / ${MB(Math.max(...seiten.map((r) => r.raus)))}`);
  assert.ok(Math.max(...seiten.map((r) => r.rein)) < 5 * 1024 * 1024);

  const B = await geraet(browser, proxy, "last-b", { zeit: 600_000 });
  const vorB = proxy.anfragen.length;
  e = await zeit("B: Erst-Sync (Pull)", () => B.sync());
  assert.equal(e.ok, true, JSON.stringify(e.fehler));
  merke("B: Anfragen", proxy.anfragen.length - vorB);
  const [pa, pb] = [await pruefsumme(A), await pruefsumme(B)];
  assert.deepEqual(pb, pa, "A und B identisch");
  assert.equal(pa.n >= zeilen, true);

  await B.tu(async () => { window.E2E.store.einfuegen("koerperwerte", { datum: "2026-12-26", gewicht_kg: 81 }); await window.E2E.store.flush(); });
  await zeit("B: Delta-Sync (1 Zeile)", () => B.sync());
  await zeit("A: Delta-Sync (1 Zeile)", () => A.sync());
  await zeit("B: Neustart (IndexedDB laden)", () => B.lade());
  for (const g of [A, B]) {
    const m = await speicher(g);
    merke(`${g.id}: JS-Heap / IndexedDB`, `${MB(m.heap)} / ${MB(m.idb)}`);
  }

  const groesse = () => readdirSync(server.daten).filter((n) => n.startsWith("fitness_v1.db") && !n.endsWith(".marke")).reduce((s, n) => s + statSync(join(server.daten, n)).size, 0);
  merke("Server-DB inkl. WAL", MB(groesse()));
  const exp = await zeit("Server: Export", async () => (await fetch(server.basis + "/api/v1/export", { headers: ADMIN })).arrayBuffer());
  merke("Export-Größe (Import-Grenze 50 MB)", MB(exp.byteLength));
  assert.ok(exp.byteLength < 50 * 1024 * 1024, "Sicherung muss wieder importierbar sein");
  const imp = await zeit("Server: Import derselben Sicherung", () => server.api("POST", "/api/v1/import", Buffer.from(exp).toString()));
  assert.equal(imp.status, 200);
  assert.equal(imp.json.applied, 0);

  const sich = await zeit("Server: Sicherung", () => server.api("POST", "/api/v1/backups", {}));
  assert.equal(sich.status, 201);
  await server.api("POST", "/api/v1/backups/restore", { name: sich.json.name });
  e = await zeit("A: Sync nach Restore (Repush aller Zeilen)", () => A.sync());
  assert.equal(e.ok, true, JSON.stringify(e.fehler));
  assert.deepEqual(await A.abgelehnte(), []);
  e = await zeit("B: Sync nach Restore", () => B.sync());
  assert.equal(e.ok, true, JSON.stringify(e.fehler));
  await A.sync();
  assert.equal(createHash("sha256").update(JSON.stringify(await pruefsumme(A))).digest("hex"),
    createHash("sha256").update(JSON.stringify(await pruefsumme(B))).digest("hex"));
  merke("Server: Spitzen-RSS", rss(server.kind.pid));
});
