// Migration-E2E: synthetische v0.3-DB → Add-on-Start (migriert) → echte Oberfläche synchronisiert → Daten sichtbar (WP15).
// Aufruf in web/: node --test tests/e2e/migration.e2e.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addonServer, app, baue, browserStarten, ingress, REPO, temp, weg } from "./sync/umgebung.mjs";

const offen = [];
let einheitText = "";
after(async () => { for (const f of offen.reverse()) await f(); });

test("v0.3-DB → Add-on-Start → App-Sync → Daten in der Oberfläche", { timeout: 180_000 }, async () => {
  const daten = temp("migration");
  const dist = await baue();
  offen.push(() => { weg(daten); weg(dist); });
  const alt = join(daten, "fitness.db");
  execFileSync(process.env.FITNESS_PYTHON ?? "python3",
    ["-I", "-c", "import sys; sys.path.insert(0, sys.argv[1]); import alt_db; alt_db.realistisch(sys.argv[2])", join(REPO, "addon/tests"), alt]);
  const hash = () => createHash("sha256").update(readFileSync(alt)).digest("hex");
  const vorher = hash();

  const server = await addonServer({ daten, static: dist });
  offen.push(() => server.stoppe());
  assert.match(server.ausgabe, /Migration v0\.3 -> v1:/, server.ausgabe);
  assert.doesNotMatch(server.ausgabe, /abgebrochen/);
  assert.ok(existsSync(join(daten, "migration_v03_protokoll.json")));
  assert.equal(hash(), vorher, "alte DB unverändert");
  const stand = await server.stand();
  const zahl = (tbl) => stand.filter((r) => r.tbl === tbl).length;
  assert.equal(zahl("plaene"), 3);
  assert.equal(zahl("workouts"), 5);
  assert.equal(zahl("saetze"), 9);
  assert.equal(zahl("koerperwerte"), 3);

  const proxy = await ingress(server);
  const browser = await browserStarten();
  offen.push(() => proxy.stoppe(), () => browser.close());
  const A = await app(browser, proxy, "geraet-mig");
  const e = await A.sync();
  assert.equal(e.ok, true, JSON.stringify(e.fehler));
  assert.equal(e.serverdatenAbgelehnt, 0, "App nimmt alle migrierten Zeilen an");
  assert.deepEqual(await A.stand(), stand);

  await A.gehe("/plaene", "plaene");
  await A.page.getByText("Oberkörper A").first().waitFor();
  await A.page.getByText("Zuhause Ganzkörper").first().waitFor();
  await A.gehe("/fortschritt", "fortschritt");
  await A.page.getByRole("radio", { name: "Körper" }).click();
  await A.page.getByText(/91,8|92,4/).first().waitFor();
  assert.ok(stand.some((r) => r.tbl === "eigene_uebungen" && r.data.name?.startsWith("Käsekuchen")));
  // Plan-Einheit: Katalogübungen der Altdaten erscheinen mit Namen
  const zuhause = stand.find((r) => r.tbl === "plaene" && r.data.name === "Zuhause Ganzkörper");
  const einheit = stand.find((r) => r.tbl === "plan_einheiten" && r.data.plan_id === zuhause.id);
  await A.page.evaluate((h) => { location.hash = h; }, `/plaene/${zuhause.id}/${einheit.id}`);
  await A.page.locator('[data-seite="einheit"]').waitFor();
  await A.page.getByText("Plank", { exact: true }).first().waitFor();
  const text = await A.page.locator("#app").innerText();
  const eigene = stand.filter((r) => r.tbl === "eigene_uebungen");
  const genutzt = stand.filter((r) => r.tbl === "plan_eintraege" && r.data.einheit_id === einheit.id)
    .map((r) => eigene.find((x) => x.id === r.data.uebung_id)).filter(Boolean);
  assert.ok(genutzt.length > 0, "Testdaten: die Einheit enthält eine eigene Übung");
  for (const x of genutzt) assert.ok(text.includes(x.data.name), "Name fehlt im Plan: " + x.data.name);
  await A.gehe("/uebungen", "uebungen");
  await A.page.locator('[data-aktion="nur-eigene"]').click();
  await A.page.locator(".liste-zeile .uz-name").first().waitFor();
  // „Was ich habe“ (Standard an) prüft auch bei eigenen Übungen die Geräte (Design-Entscheidung, Auflage A3b). Die migrierten Orte haben noch
  // keine Geräte („Einrichtung später“), Übungen mit Gerät sind dann wie im Katalog ausgeblendet. Ohne Filter: alle sichtbar.
  const habe = A.page.locator("button.chip", { hasText: "Was ich habe" }).first();
  if ((await habe.getAttribute("aria-pressed")) === "true") await habe.click();
  await A.page.waitForFunction((n) => new RegExp(`^${n} von `).test(document.querySelector(".liste-zusammenfassung")?.textContent ?? ""), eigene.length, { timeout: 5000 }).catch(() => undefined);
  assert.match(await A.page.locator(".liste-zusammenfassung").innerText(), new RegExp(`^${eigene.length} von `));
  for (const x of eigene) await A.page.locator(".liste-zeile .uz-name", { hasText: x.data.name }).first().waitFor();
  // Neuladen (IndexedDB) und Add-on-Neustart: Daten bleiben, keine zweite Migration
  await A.page.reload();
  await A.verbinde();
  await A.gehe("/plaene", "plaene");
  await A.page.getByText("Oberkörper A").first().waitFor();
  await server.stoppe();
  server.ausgabe = "";
  await server.starte();
  assert.doesNotMatch(server.ausgabe, /Migration/);
  assert.equal((await A.sync()).ok, true);
  assert.deepEqual(await A.stand(), await server.stand());
  assert.deepEqual(await server.stand(), stand);
  assert.deepEqual(A.page.fehler, []);
  einheitText = text;
});

test("eigene Übungen aus v0.3 erscheinen mit Namen statt ID", () => {
  assert.ok(einheitText.length > 0);
  assert.doesNotMatch(einheitText, /own-[0-9a-f]{8}-/);
});
