/** Echter Rücksprung (out/review/rueckspruch): Client verwirft nach `verwerfen` seinen Stand, legt vorher eine lokale Sicherung an. */
import { describe, expect, it } from "./harness.ts";
import { createFakePersistence } from "../src/adapter/fake.ts";
import { Store } from "../src/store/store.ts";
import { SyncClient } from "../src/sync/client.ts";
import { HttpTransport } from "../src/sync/transport.ts";
import { kvImSpeicher, kvVonPersistenz } from "../src/sync/zustand.ts";
import { canonical } from "../src/util/json.ts";
import type { Json } from "../src/util/json.ts";
import { ADMIN_HEADER, neuesReplikat, SkriptTransport, starteServer } from "./sync-hilfen.ts";
import type { LaufenderServer, Skript } from "./sync-hilfen.ts";

const N = 1_800_000_000_000;
const GERAET = { id: "g-a", name: "Handy", plattform: "android" as const, appVersion: "t" };
const antwort = (o: Record<string, unknown> = {}): Record<string, unknown> => ({ applied: 0, rejected: [], cursor: 0, has_more: false, changes: [], server_time_ms: N, epoch: "e2", ...o });
const sync = (o: Record<string, unknown> = {}, request?: unknown): Skript => ({ methode: "POST", pfad: "/api/v1/sync", status: 200, antwort: antwort(o), ...(request !== undefined ? { request } : {}) });
const VERWERFEN = { verwerfen: true, reset: true, rueckspruch: { am_ms: N, sicherung_s: 1_799_990_000 } };

async function bauen(schritte: Skript[], kvStart: Record<string, string> = {}) {
  const jetzt = (): number => N;
  const adapter = createFakePersistence({ kv: kvStart });
  const store = await Store.oeffne({ geraetId: GERAET.id, jetzt, adapter });
  const transport = new SkriptTransport(schritte, (e, ist, nr) => expect({ nr, body: canonical(ist) }).toEqual({ nr, body: canonical(e) }));
  const kv = kvVonPersistenz(adapter);
  const client = new SyncClient({ store, transport, kv, jetzt, geraet: GERAET, warte: () => Promise.resolve() });
  return { store, adapter, transport, client };
}
const ALT = { sync_state: JSON.stringify({ epoch: "e1", registriert: true }), sync_cursor: "7" };

describe("Rücksprung: Client (skriptierte Antworten)", () => {
  it("verwirft Zeilen und Ungesendetes, sichert vorher lokal, holt dann mit epoch=null/cursor=0 neu", async () => {
    const { store, adapter, transport, client } = await bauen([
      sync({ ...VERWERFEN, rejected: [{ i: 0, tbl: "settings", id: "theme", feld: null, code: "rueckspruch", grund: "x" }] }),
      sync({ cursor: 3, changes: [{ tbl: "settings", id: "wochenziel", f: { wert: [4, "01a3185c4000-0000-aaaaaaaa"] }, v: 1, seq: 3 }] },
        { device_id: "g-a", user_schema: store0Schema(), cursor: 0, limit: 2000, epoch: null, changes: [] }),
    ], ALT);
    store.setze("settings", "theme", { wert: "dunkel" }); // ungesendet
    adapter.legeInboxAb(JSON.stringify({ changes: [] })); // Inbox des Workers wird mit verworfen
    const erg = await client.sync();
    expect(erg.ok).toBe(true);
    expect(erg.verworfen).toBe(true);
    expect(transport.verbraucht).toBe(true);
    // Serverstand gilt, lokales ist weg
    expect(store.hole("settings", "theme")).toBeUndefined();
    expect(store.hole("settings", "wochenziel")?.wert).toBe(4);
    expect(store.oplogLaenge).toBe(0);
    expect((await client.abgelehnte()).length).toBe(0); // „rueckspruch“-Ablehnungen sind kein „Nicht synchronisiert“
    const platte = adapter.zustand();
    expect(platte.oplog.length).toBe(0);
    expect(platte.inbox.length).toBe(0);
    expect(platte.rows.map((r) => r.id)).toEqual(["wochenziel"]);
    expect(JSON.parse(platte.kv["sync_state"]!).epoch).toBe("e2");
    expect(platte.kv["sync_cursor"]).toBe("3");
    // Lokale Sicherung mit dem alten Stand, importierbar (fitness-export)
    const liste = await store.lokaleSicherungen();
    expect(liste.length).toBe(1);
    expect(liste[0]!.name).toMatch(/^rueckspruch_\d{8}T\d{6}Z$/);
    const s = JSON.parse((await store.lokaleSicherungLesen(liste[0]!.name))!) as { format: string; zeilen: { id: string; data: Record<string, Json> }[] };
    expect(s.format).toBe("fitness-export");
    expect(s.zeilen.find((z) => z.id === "theme")?.data["wert"]).toBe("dunkel");
    // Hinweis bleibt bis zum Schließen, auch über einen Neustart
    const info = client.getStatus().rueckspruch;
    expect({ s: info?.sicherung, z: info?.zeilen, u: info?.ungesendet, stand: info?.standS }).toEqual({ s: liste[0]!.name, z: 1, u: 1, stand: 1_799_990_000 });
    const neu = new SyncClient({ store, transport: new SkriptTransport([]), kv: kvVonPersistenz(adapter), jetzt: () => N, geraet: GERAET });
    expect((await neu.rueckspruch())?.sicherung).toBe(liste[0]!.name);
    await neu.quittiereRueckspruch();
    expect(await neu.rueckspruch()).toBeNull();
    expect((await store.lokaleSicherungen()).length).toBe(1); // Sicherung bleibt
  });

  it("Absturz direkt nach dem Verwerfen: Sicherung, leerer Stand und neuer Sync-Zustand liegen gemeinsam auf der Platte", async () => {
    const { store, adapter, client } = await bauen([sync(VERWERFEN), sync({ cursor: 1 })], ALT);
    store.setze("settings", "theme", { wert: "hell" });
    const commit = adapter.commit.bind(adapter);
    const leeren: { sicherung: boolean; kv: Record<string, string> | undefined }[] = [];
    adapter.commit = (b) => {
      if (b.leeren) leeren.push({ sicherung: !!b.leeren.sicherung, kv: b.kv });
      return commit(b);
    };
    await client.sync();
    // Genau ein Verwerfen-Commit: Sicherung + epoch=null/cursor=0 darin (nie Sync-Zustand ohne Verwerfen und umgekehrt)
    expect(leeren.length).toBe(1);
    expect(leeren[0]!.sicherung).toBe(true);
    expect(JSON.parse(leeren[0]!.kv!["sync_state"]!).epoch).toBeNull();
    expect(leeren[0]!.kv!["sync_cursor"]).toBe("0");
  });

  it("leerer Stand: keine Sicherung, Hinweis trotzdem", async () => {
    const { store, client } = await bauen([sync(VERWERFEN), sync({ cursor: 1 })], ALT);
    expect((await client.sync()).ok).toBe(true);
    expect((await store.lokaleSicherungen()).length).toBe(0);
    expect(client.getStatus().rueckspruch?.sicherung).toBeNull();
  });

  it("verlangt der Server nach dem Verwerfen erneut Verwerfen: Abbruch statt Schleife", async () => {
    const { client } = await bauen([sync(VERWERFEN), sync(VERWERFEN)], ALT);
    const erg = await client.sync();
    expect(erg.ok).toBe(false);
    expect(erg.fehler?.code).toBe("rueckspruch_wiederholt");
  });

  it("vom Kotlin-Worker gesetztes verwerfenOffen bleibt beim Speichern erhalten und verschwindet nach dem Verwerfen", async () => {
    const st = JSON.stringify({ epoch: "e1", registriert: true, verwerfenOffen: true });
    const { adapter, client } = await bauen([sync(VERWERFEN), sync({ cursor: 1 })], { sync_state: st, sync_cursor: "7" });
    await client.verwerfeAbgelehnte();
    expect(JSON.parse(adapter.zustand().kv["sync_state"]!).verwerfenOffen).toBe(true);
    await client.sync();
    expect(JSON.parse(adapter.zustand().kv["sync_state"]!).verwerfenOffen).toBe(undefined);
  });
});

function store0Schema(): number {
  return Store.erzeuge({ geraetId: "x" }).userSchema;
}

type Zeile = { tbl: string; id: string; data: Record<string, Json> };
async function serverStand(srv: LaufenderServer): Promise<Zeile[]> {
  const r = await fetch(srv.basis + "/api/v1/export", { headers: ADMIN_HEADER });
  const j = (await r.json()) as { rows: Zeile[] };
  return j.rows.filter((x) => x.tbl !== "geraete").map((x) => ({ tbl: x.tbl, id: x.id, data: x.data }));
}
const sichtbar = (s: Store): Zeile[] => s.snapshot().filter((r) => r.tbl !== "geraete").map((r) => ({ tbl: r.tbl, id: r.id, data: r.data }));
const sortiert = (l: Zeile[]): string => canonical([...l].sort((a, b) => (a.tbl + a.id < b.tbl + b.id ? -1 : 1)) as unknown as Json);

async function post(srv: LaufenderServer, pfad: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const r = await fetch(srv.basis + pfad, { method: "POST", headers: { ...ADMIN_HEADER, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, json: (await r.json()) as Record<string, unknown> };
}

describe("Rücksprung gegen den echten Server", () => {
  it("Sicherung → Änderungen und Löschungen auf 2 Geräten → Wiederherstellen → beide Geräte = Sicherung, lokale Sicherungen vorhanden", async () => {
    const srv = await starteServer();
    try {
      const mk = async (name: string) => {
        const adapter = createFakePersistence();
        const store = await Store.oeffne({ geraetId: name, jetzt: () => Date.now(), adapter });
        return { adapter, ...neuesReplikat(srv, name, { store, kv: kvImSpeicher() }) };
      };
      const a = await mk(`ra-${Math.floor(Math.random() * 1e9)}`);
      const b = await mk(`rb-${Math.floor(Math.random() * 1e9)}`);
      a.store.setze("settings", "wochenziel", { wert: 6 });
      const w = a.store.einfuegen("workouts", { gestartet_am: Date.now(), datum: "2027-03-01", zeitzone: "Europe/Berlin", status: "beendet" });
      expect((await a.client.sync()).ok).toBe(true);
      expect((await b.client.sync()).ok).toBe(true);
      const sich = await post(srv, "/api/v1/backups");
      expect(sich.status).toBe(201);
      const stand = await serverStand(srv);
      // Nach der Sicherung: A ändert, B löscht (beide gesendet), A hat zusätzlich Ungesendetes
      a.store.setze("settings", "wochenziel", { wert: 2 });
      expect((await a.client.sync()).ok).toBe(true);
      expect((await b.client.sync()).ok).toBe(true);
      b.store.loesche("workouts", w);
      b.store.setze("settings", "einheit", { wert: "lb" });
      expect((await b.client.sync()).ok).toBe(true);
      a.store.setze("settings", "theme", { wert: "dunkel" });
      expect(sortiert(await serverStand(srv))).not.toBe(sortiert(stand));
      const r = await post(srv, "/api/v1/backups/restore", { name: sich.json["name"] });
      expect(r.status).toBe(200);
      expect(r.json["modus"]).toBe("rueckspruch");
      const ea = await a.client.sync();
      const eb = await b.client.sync();
      expect({ a: ea.ok, av: ea.verworfen, b: eb.ok, bv: eb.verworfen }).toEqual({ a: true, av: true, b: true, bv: true });
      // Server unverändert = Sicherung; beide Geräte = Sicherung (nichts kam zurück)
      expect(sortiert(await serverStand(srv))).toBe(sortiert(stand));
      expect(sortiert(sichtbar(a.store))).toBe(sortiert(stand));
      expect(sortiert(sichtbar(b.store))).toBe(sortiert(stand));
      expect(a.store.hole("workouts", w)?.status).toBe("beendet");
      // Lokale Sicherungen mit dem jeweils alten Stand
      for (const [g, id, feld, wert] of [[a, "theme", "wert", "dunkel"], [b, w, "geloescht", true]] as const) {
        const l = await g.store.lokaleSicherungen();
        expect(l.length).toBe(1);
        const z = (JSON.parse((await g.store.lokaleSicherungLesen(l[0]!.name))!) as { zeilen: Zeile[] }).zeilen;
        expect(z.find((x) => x.id === id)?.data[feld]).toBe(wert);
      }
      // Danach normal weiter: neue Änderung von A kommt bei B an
      a.store.setze("settings", "wochenziel", { wert: 5 });
      expect((await a.client.sync()).ok).toBe(true);
      expect((await b.client.sync()).ok).toBe(true);
      expect(b.store.hole("settings", "wochenziel")?.wert).toBe(5);
      expect(sortiert(sichtbar(a.store))).toBe(sortiert(sichtbar(b.store)));
    } finally {
      await srv.stoppe();
    }
  });

  it("älterer Client (kennt verwerfen nicht) kann den Rücksprung nicht aufheben und sieht seine Änderungen als abgelehnt", async () => {
    const srv = await starteServer();
    try {
      const name = `alt-${Math.floor(Math.random() * 1e9)}`;
      const echt = new HttpTransport({ basis: srv.basis, kopfzeilen: () => ADMIN_HEADER });
      // Alter Client = heutiger Client, dem das Feld `verwerfen` nie gezeigt wird
      const alt = neuesReplikat(srv, name, { transport: () => ({
        anfrage: async (m, p, b) => {
          const r = await echt.anfrage(m, p, b);
          if (r.json && typeof r.json === "object") delete (r.json as Record<string, unknown>)["verwerfen"];
          return r;
        },
      }) });
      alt.store.setze("settings", "wochenziel", { wert: 6 });
      expect((await alt.client.sync()).ok).toBe(true);
      const sich = await post(srv, "/api/v1/backups");
      alt.store.setze("settings", "wochenziel", { wert: 1 });
      expect((await alt.client.sync()).ok).toBe(true);
      await post(srv, "/api/v1/backups/restore", { name: sich.json["name"] });
      await alt.client.sync();
      await alt.client.sync();
      const server = await serverStand(srv);
      expect(server.find((z) => z.id === "wochenziel")?.data["wert"]).toBe(6);
      expect(alt.store.hole("settings", "wochenziel")?.wert).toBe(1); // lokal nichts verloren
      expect((await alt.client.abgelehnte()).some((x) => x.code === "rueckspruch")).toBe(true); // sichtbar
    } finally {
      await srv.stoppe();
    }
  });
});
