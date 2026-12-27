// Sync-E2E: echter Add-on-Server (Ingress simuliert) + zwei Browser-„Geräte“ mit IndexedDB (WP15).
// Aufruf in web/: node --test tests/e2e/sync.e2e.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { addonServer, app, baue, browserStarten, geraet, ingress, REPO, temp, weg } from "./sync/umgebung.mjs";

let dist, server, proxy, browser, A, B;
const T = { timeout: 180_000 };

before(async () => {
  dist = await baue();
  server = await addonServer({ static: dist });
  proxy = await ingress(server);
  browser = await browserStarten();
  A = await geraet(browser, proxy, "geraet-a");
  B = await geraet(browser, proxy, "geraet-b");
}, T);

after(async () => {
  await browser?.close();
  await proxy?.stoppe();
  await server?.stoppe();
  for (const p of [dist, server?.daten]) if (p) weg(p);
});

/** A → B → A: danach müssen Server, A und B identisch sein. */
async function abgleich() {
  for (const g of [A, B, A, B]) {
    const e = await g.sync();
    assert.equal(e.ok, true, `${g.id}: ${JSON.stringify(e.fehler)}`);
  }
  const s = await server.stand();
  const [a, b] = [await A.stand(), await B.stand()];
  assert.deepEqual(a, s, "A == Server");
  assert.deepEqual(b, s, "B == Server");
  return s;
}
const offline = async (an) => { await A.offline(an); await B.offline(an); };
const spaeter = () => A.page.waitForTimeout(15);

/** Ein komplettes Training, Körperwert und Beschwerde auf einem Gerät. */
const erfasse = (g, kg) => g.tu(async (gewicht) => {
  const s = window.E2E.store;
  const w = s.einfuegen("workouts", { gestartet_am: Date.now(), datum: "2026-12-26", zeitzone: "Europe/Berlin", status: "aktiv", name: `Training ${gewicht}` });
  const wu = s.einfuegen("workout_uebungen", { workout_id: w, uebung_id: "liegestuetz", position: "a0" });
  const saetze = ["a0", "a1", "a2"].map((position) => s.einfuegen("saetze", { workout_uebung_id: wu, workout_id: w, position, satz_typ: "arbeit", tracking: "wdh", wdh: 10, erledigt: true }));
  const k = s.einfuegen("koerperwerte", { datum: "2026-12-26", gewicht_kg: gewicht });
  const b = s.einfuegen("beschwerden", { condition_id: "knie-arthrose", seite: gewicht > 80 ? "links" : "rechts", antworten: { q1: "o1" }, aktiv: true });
  await s.flush();
  return { w, wu, saetze, k, b };
}, kg);

test("offline erfassen auf zwei Geräten, online gehen, identischer Stand", T, async () => {
  await offline(true);
  const a = await erfasse(A, 92.5);
  const b = await erfasse(B, 61);
  const e = await A.sync();
  assert.equal(e.ok, false);
  assert.equal(e.fehler.art, "netz");
  assert.ok((await A.status()).ausstehend > 0, "Oplog bleibt offline erhalten");
  await A.lade().catch(() => undefined); // offline neu laden scheitert (kein Service Worker) …
  await offline(false);
  await A.lade(); // … nach Neustart der Seite ist alles noch in IndexedDB
  const stand = await abgleich();
  for (const id of [a.w, b.w, a.k, b.k, a.b, b.b, ...a.saetze, ...b.saetze]) assert.ok(stand.some((r) => r.id === id), "fehlt: " + id);
});

test("Konflikte: gleiches Feld → spätere HLC gewinnt (auch wenn früher gesendet), verschiedene Felder bleiben", T, async () => {
  const x = await erfasse(A, 90);
  await abgleich();
  await offline(true);
  const [s1, s2] = x.saetze;
  await A.tu(([i, j]) => { const s = window.E2E.store; s.aendere("saetze", i, { wdh: 11 }); s.aendere("saetze", j, { notiz: "von A" }); }, [s1, s2]);
  await spaeter();
  await B.tu(([i, j]) => { const s = window.E2E.store; s.aendere("saetze", i, { wdh: 12 }); s.aendere("saetze", j, { rir: 2 }); }, [s1, s2]);
  await offline(false);
  await B.sync(); // späterer Wert kommt zuerst an
  await abgleich();
  assert.equal((await A.zeile("saetze", s1)).wdh, 12);
  const z = await A.zeile("saetze", s2);
  assert.equal(z.notiz, "von A");
  assert.equal(z.rir, 2);
});

test("Löschungen: Löschen + anderes Feld ändern, Wiederherstellen nach Löschen", T, async () => {
  const x = await erfasse(A, 70);
  await abgleich();
  await offline(true);
  await A.tu(([s, k]) => { window.E2E.store.loesche("saetze", s); window.E2E.store.loesche("koerperwerte", k); }, [x.saetze[0], x.k]);
  await spaeter();
  await B.tu((s) => window.E2E.store.aendere("saetze", s, { wdh: 3 }), x.saetze[0]);
  await offline(false);
  await abgleich();
  let z = await B.zeile("saetze", x.saetze[0]);
  assert.equal(z.geloescht, true, "Löschung bleibt trotz späterer Feldänderung");
  assert.equal(z.wdh, 3);
  assert.equal((await B.zeile("koerperwerte", x.k)).geloescht, true);
  await B.tu((k) => window.E2E.store.stelleWiederHer("koerperwerte", k), x.k);
  await abgleich();
  z = await A.zeile("koerperwerte", x.k);
  assert.notEqual(z.geloescht, true, "Wiederherstellen (spätere HLC) gewinnt");
});

test("Reorder (fractional index) gleichzeitig auf beiden Geräten", T, async () => {
  const ids = await A.tu(() => {
    const s = window.E2E.store;
    const p = s.einfuegen("plaene", { name: "Reihenfolge" });
    const e = ["E1", "E2", "E3", "E4"].map((name) => s.einfuegen("plan_einheiten", { plan_id: p, name, position: s.positionAmEnde("plan_einheiten", (z) => z.plan_id === p) }));
    return { p, e };
  });
  await abgleich();
  const verschiebe = ([p, welche, ziel]) => {
    const s = window.E2E.store;
    const liste = s.nachPosition("plan_einheiten", (z) => z.plan_id === p);
    const rest = liste.filter((z) => z.id !== welche);
    s.aendere("plan_einheiten", welche, { position: window.E2E.positionFuerIndex(rest, ziel) });
  };
  const neu = ([p, name]) => { const s = window.E2E.store; s.einfuegen("plan_einheiten", { plan_id: p, name, position: s.positionAmEnde("plan_einheiten", (z) => z.plan_id === p) }); };
  await offline(true);
  await A.tu(verschiebe, [ids.p, ids.e[3], 0]);
  await B.tu(verschiebe, [ids.p, ids.e[0], 3]);
  await A.tu(neu, [ids.p, "A-neu"]);
  await B.tu(neu, [ids.p, "B-neu"]);
  await offline(false);
  await abgleich();
  const namen = (p) => window.E2E.store.nachPosition("plan_einheiten", (z) => z.plan_id === p).map((z) => z.name);
  const [a, b] = [await A.tu(namen, ids.p), await B.tu(namen, ids.p)];
  assert.deepEqual(a, b);
  assert.equal(a[0], "E4");
  assert.equal(a.length, 6);
});

test("abgelehnte Änderung (Freitext in Beschwerden): sichtbar, lokal behalten, nicht endlos gesendet", T, async () => {
  const id = await A.tu(() => window.E2E.store.einfuegen("beschwerden", { condition_id: "meniskus", seite: "links", antworten: { q1: "o1" }, aktiv: true }));
  await abgleich();
  await A.tu((i) => {
    const s = window.E2E.store;
    const r = s.rohZeile("beschwerden", i);
    const hlc = s.uhr.tick();
    s.importiere([{ ...r, data: { freitext: "mein Knie tut weh" }, hlc: { freitext: hlc } }]); // an der lokalen Prüfung vorbei
  }, id);
  const e = await A.sync();
  assert.equal(e.ok, true);
  assert.equal(e.endgueltigAbgelehnt, 1);
  assert.equal((await A.abgelehnte()).length, 1);
  assert.equal((await A.status()).ausstehend, 0);
  assert.equal((await A.zeile("beschwerden", id)).freitext, "mein Knie tut weh");
  assert.ok(!(await server.stand()).some((r) => JSON.stringify(r).includes("Knie tut weh")), "Freitext nie auf dem Server");
  await A.lade();
  assert.equal((await A.abgelehnte()).length, 1, "überlebt Neuladen");
  assert.equal((await A.sync()).abgelehnt, 0);
  // aufräumen: lokale Zeile weicht absichtlich ab → Gerät neu aufsetzen, damit die folgenden Vergleiche gelten
  await A.zu();
  A = await geraet(browser, proxy, "geraet-a2");
  await abgleich();
});

test("Uhrzeitsprung am Gerät (±3 Tage, Sprung zurück)", T, async () => {
  for (const tage of [3, -3, 0]) {
    await A.uhr(tage * 86_400_000);
    const x = await erfasse(A, 80 + tage);
    const e = await A.sync();
    assert.equal(e.ok, true);
    assert.equal(e.endgueltigAbgelehnt, 0, `Sprung ${tage} d`);
    await abgleich();
    await B.tu((k) => window.E2E.store.aendere("koerperwerte", k, { gewicht_kg: 75 }), x.k);
    await abgleich();
    assert.equal((await A.zeile("koerperwerte", x.k)).gewicht_kg, 75, "spätere Änderung von B gewinnt trotz falscher Uhr bei A");
  }
  assert.deepEqual(await A.abgelehnte(), []);
});

test("Antwort geht verloren → Wiederholung ist idempotent; doppelter Push ändert nichts", T, async () => {
  const x = await erfasse(A, 77);
  let gemerkt = null;
  proxy.stoerung = ({ pfad, body }) => { if (pfad === "/api/v1/sync") { gemerkt ??= body.toString(); return "nachher"; } }; // dauerhaft: Chromium wiederholt selbst
  const e = await A.sync();
  proxy.stoerung = null;
  assert.equal(e.ok, false);
  assert.ok((await server.stand()).some((r) => r.id === x.w), "Server hatte schon verarbeitet");
  assert.ok((await A.status()).ausstehend > 0);
  await abgleich();
  const vorher = await server.stand();
  for (let i = 0; i < 2; i++) {
    const r = await server.api("POST", "/api/v1/sync", gemerkt);
    assert.equal(r.status, 200);
    assert.equal(r.json.applied, 0);
  }
  assert.deepEqual(await server.stand(), vorher);
});

test("Server stirbt mitten im Sync (SIGKILL), App wird neu gestartet, Server kommt wieder", T, async () => {
  const C = await geraet(browser, proxy, "geraet-c", { seitenGroesse: 50 });
  assert.equal((await C.sync()).ok, true);
  await C.tu(async () => {
    const s = window.E2E.store;
    for (let i = 0; i < 300; i++) s.einfuegen("koerperwerte", { datum: "2026-11-01", gewicht_kg: 60 + (i % 30) });
    await s.flush();
  });
  let n = 0;
  proxy.stoerung = async ({ pfad }) => { if (pfad === "/api/v1/sync" && ++n === 3) await server.stoppe("SIGKILL"); };
  const e = await C.sync();
  proxy.stoerung = null;
  assert.equal(e.ok, false);
  assert.equal(e.fehler.wiederholbar, true);
  const offen = (await C.status()).ausstehend;
  assert.ok(offen > 0 && offen < 300, "teilweise bestätigt: " + offen);
  await C.lade().catch(() => undefined); // Neustart der App, solange der Server weg ist (Seite kommt nicht)
  await server.starte();
  await C.lade();
  assert.equal((await C.status()).ausstehend, offen);
  assert.equal((await C.sync()).ok, true);
  await abgleich();
  assert.deepEqual(await C.stand(), await server.stand());
  await C.zu();
});

test("Backup-Restore „auffüllen“ (Server verloren): neue Epoche, Geräte senden alles erneut, nichts geht verloren", T, async () => {
  await abgleich();
  const sicherung = await server.api("POST", "/api/v1/backups", {});
  assert.equal(sicherung.status, 201);
  const x = await erfasse(A, 88); // nach der Sicherung: nur durch den Repush der Geräte wiederherstellbar
  await A.tu((s) => window.E2E.store.loesche("saetze", s), x.saetze[2]);
  await abgleich();
  const vorher = await server.stand();
  const epoche = (await server.api("GET", "/api/v1/info")).json.epoch;
  const r = await server.api("POST", "/api/v1/backups/restore", { name: sicherung.json.name, modus: "auffuellen" });
  assert.equal(r.status, 200);
  assert.notEqual(r.json.epoch, epoche);
  assert.ok((await server.stand()).length < vorher.length);
  const stand = await abgleich();
  assert.deepEqual(stand, vorher);
  assert.equal((await A.zeile("saetze", x.saetze[2])).geloescht, true);
  assert.deepEqual(await A.abgelehnte(), [], "kein falsches „Nicht gespeichert“ nach Restore");
  assert.deepEqual(await B.abgelehnte(), []);
});

test("Rücksprung: Sicherung → Änderungen und Löschungen auf 2 Geräten → Wiederherstellen → beide Geräte = Sicherung, lokale Sicherung vorhanden", T, async () => {
  await abgleich();
  const x = await erfasse(A, 71);
  await abgleich();
  const sicherung = await server.api("POST", "/api/v1/backups", {});
  assert.equal(sicherung.status, 201);
  const gesichert = await server.stand();
  // Nach der Sicherung: A ändert und legt neu an, B löscht (alles gesendet); A hat zusätzlich Ungesendetes
  await A.tu((k) => window.E2E.store.aendere("koerperwerte", k, { gewicht_kg: 72.5 }), x.k);
  const neu = await erfasse(A, 73);
  await abgleich();
  await B.tu((s) => window.E2E.store.loesche("saetze", s), x.saetze[0]);
  await B.tu((b) => window.E2E.store.loesche("beschwerden", b), x.b);
  assert.equal((await B.sync()).ok, true);
  await A.offline(true);
  await A.tu((w) => window.E2E.store.aendere("workouts", w, { status: "beendet" }), x.w);
  await A.offline(false);
  assert.notDeepEqual(await server.stand(), gesichert);

  const r = await server.api("POST", "/api/v1/backups/restore", { name: sicherung.json.name });
  assert.equal(r.status, 200);
  assert.equal(r.json.modus, "rueckspruch");
  for (const g of [A, B]) {
    const e = await g.sync();
    assert.equal(e.ok, true, `${g.id}: ${JSON.stringify(e.fehler)}`);
    assert.equal(e.verworfen, true, `${g.id} hat verworfen`);
  }
  // Server, A und B = Sicherung (nichts kam zurück: weder Änderung, Neuanlage, Löschung noch Ungesendetes)
  assert.deepEqual(await server.stand(), gesichert, "Server == Sicherung");
  assert.deepEqual(await A.stand(), gesichert, "A == Sicherung");
  assert.deepEqual(await B.stand(), gesichert, "B == Sicherung");
  assert.equal((await A.zeile("koerperwerte", x.k)).gewicht_kg, 71);
  assert.equal(await A.zeile("workouts", neu.w), null);
  assert.equal((await B.zeile("saetze", x.saetze[0])).geloescht, undefined);
  assert.deepEqual(await A.abgelehnte(), []);
  assert.equal((await A.status()).ausstehend, 0);
  // Lokale Sicherung (IndexedDB) mit dem jeweils vorherigen Stand, importierbares Exportformat; Hinweis bis „Verstanden“
  const lokal = (g) => g.tu(async () => {
    const s = window.E2E.store;
    const l = await s.lokaleSicherungen();
    const j = l.length ? JSON.parse(await s.lokaleSicherungLesen(l[0].name)) : null;
    return { n: l.length, format: j?.format, zeilen: j ? Object.fromEntries(j.zeilen.map((z) => [`${z.tbl}/${z.id}`, z.data])) : {}, hinweis: window.E2E.client.getStatus().rueckspruch };
  });
  const la = await lokal(A);
  assert.equal(la.n, 1);
  assert.equal(la.format, "fitness-export");
  assert.equal(la.zeilen[`koerperwerte/${x.k}`].gewicht_kg, 72.5);
  assert.equal(la.zeilen[`workouts/${x.w}`].status, "beendet", "Ungesendetes ist in der Sicherung");
  assert.ok(la.zeilen[`workouts/${neu.w}`]);
  assert.equal(la.hinweis.sicherung !== null, true);
  const lb = await lokal(B);
  assert.equal(lb.n, 1);
  assert.equal(lb.zeilen[`saetze/${x.saetze[0]}`].geloescht, true);
  // Lokale Sicherung übersteht Neuladen; danach normal weiter
  await A.lade();
  assert.equal((await lokal(A)).n, 1);
  await A.tu(() => window.E2E.client.quittiereRueckspruch());
  assert.equal((await lokal(A)).hinweis, null);
  await A.tu((k) => window.E2E.store.aendere("koerperwerte", k, { gewicht_kg: 70 }), x.k);
  const stand = await abgleich();
  assert.ok(stand.some((z) => z.id === x.k && z.data.gewicht_kg === 70));
});

test("Export → Import auf dem Gerät meldet keine abgelehnten Änderungen", T, async () => {
  await abgleich();
  const r = await server.api("GET", "/api/v1/export");
  const C = await geraet(browser, proxy, "geraet-import");
  await C.tu((rows) => window.E2E.store.importiere(rows.map((x) => ({ ...x, seq: 0 }))), r.json.rows);
  assert.equal((await C.sync()).ok, true);
  assert.deepEqual(await C.abgelehnte(), []);
  await C.zu();
});

test("Schema-Version: Server verlangt neuere App → 426, Daten bleiben offline, danach Sync", T, async () => {
  const dir = temp("schema");
  const t = JSON.parse(readFileSync(join(REPO, "schema/tables.json"), "utf8"));
  writeFileSync(join(dir, "tables.json"), JSON.stringify({ ...t, user_schema: t.user_schema + 1, min_client_schema: t.user_schema + 1 }));
  await server.stoppe();
  server.env.FITNESS_TABLES = join(dir, "tables.json");
  await server.starte();
  const x = await erfasse(A, 66);
  const e = await A.sync();
  assert.equal(e.ok, false);
  assert.equal(e.fehler.art, "update");
  assert.equal((await A.status()).phase, "pausiert");
  assert.ok((await A.status()).ausstehend > 0);
  await server.stoppe();
  delete server.env.FITNESS_TABLES;
  await server.starte();
  const stand = await abgleich();
  assert.ok(stand.some((r) => r.id === x.w));
  weg(dir);
});

test("Oberfläche im Add-on: eigene Geräte-ID je Browser, Sync beim Start, nach Änderungen und beim Verlassen", T, async () => {
  const uuid7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const C = await app(browser, proxy, "ui-c");
  const D = await app(browser, proxy, "ui-d");
  const [c, d] = [await C.geraetId(), await D.geraetId()];
  assert.match(c, uuid7);
  assert.match(d, uuid7);
  assert.notEqual(c, d);
  await C.page.reload();
  await C.verbinde();
  assert.equal(await C.geraetId(), c, "Geräte-ID überlebt Neuladen");

  const serverHat = async (id) => {
    for (let i = 0; i < 100; i++) {
      if ((await server.stand()).some((r) => r.id === id)) return true;
      await C.page.waitForTimeout(150);
    }
    return false;
  };
  // ohne jeden Aufruf: die Automatik sendet die Änderung (gedrosselt)
  const k = await C.page.evaluate(() => window.__fit.store.einfuegen("koerperwerte", { datum: "2026-12-26", gewicht_kg: 71 }));
  assert.ok(await serverHat(k), "nach Änderung automatisch gesendet");
  // Verlassen (Seite verborgen): sofort, ohne die Drosselzeit abzuwarten
  const t0 = Date.now();
  const k2 = await C.page.evaluate(() => {
    const id = window.__fit.store.einfuegen("koerperwerte", { datum: "2026-12-25", gewicht_kg: 72 });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    return id;
  });
  assert.ok(await serverHat(k2));
  assert.ok(Date.now() - t0 < 4000, "beim Verlassen ohne Wartezeit");
  // Start: der andere Browser hat beim Laden alles
  await D.page.reload();
  await D.verbinde();
  await D.page.waitForFunction((i) => !!window.__fit.store.hole("koerperwerte", i), k2);
  const geraete = (await server.api("GET", "/api/v1/export")).json.rows.filter((r) => r.tbl === "geraete" && [c, d].includes(r.id));
  assert.equal(geraete.length, 2);
  for (const g of geraete) assert.equal(g.data.name, "Browser (HA)");
  assert.deepEqual(C.page.fehler, []);
  assert.deepEqual(D.page.fehler, []);
  await C.zu();
  await D.zu();
});

test("ohne Add-on-Marke (Entwicklung/Galerie): kein Sync, keine Anfrage an die API", T, async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const anfragen = [];
  page.on("request", (r) => { if (r.url().includes("/api/v1/")) anfragen.push(r.url()); });
  await page.route("**/", async (route) => {
    const antwort = await route.fetch();
    await route.fulfill({ response: antwort, body: (await antwort.text()).replace('<meta name="fitness-addon" content="1">', "") });
  });
  await page.goto(proxy.url + "/#/einstellungen");
  await page.waitForFunction(() => window.__fit);
  assert.equal(await page.evaluate(() => window.__fit.sync()), null);
  await page.locator('[data-sync="nicht"]').waitFor();
  assert.deepEqual(anfragen, []);
  await ctx.close();
});

test("Oberfläche zeigt Sync-Status und synchronisierte Daten", T, async () => {
  const C = await app(browser, proxy, "geraet-ui");
  assert.equal((await C.sync()).ok, true);
  await C.gehe("/plaene", "plaene");
  await C.page.getByText("Reihenfolge").first().waitFor();
  await C.gehe("/einstellungen", "einstellungen");
  await C.page.getByText("Verbunden").first().waitFor();
  assert.deepEqual(C.page.fehler, []);
  assert.deepEqual(A.page.fehler, []);
  assert.deepEqual(B.page.fehler, []);
  await C.zu();
});
