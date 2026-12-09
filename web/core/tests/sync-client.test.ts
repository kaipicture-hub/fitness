/** Sync-Client: Wiederholung/Backoff, Fehlerbehandlung, Auflagen A3.1–A3.3, Transporte (mit skriptierten Antworten). */
import { describe, expect, it } from "./harness.ts";
import type { Migration } from "../src/migrations/index.ts";
import { Store } from "../src/store/store.ts";
import type { StoreEreignis } from "../src/store/store.ts";
import { Backoff } from "../src/sync/backoff.ts";
import { SyncClient } from "../src/sync/client.ts";
import type { Zeitgeber } from "../src/sync/client.ts";
import { erzeugeGeraeteschluesselTransport, FallbackTransport, HttpTransport, ingressBasisAus, TransportFehler } from "../src/sync/transport.ts";
import type { Transport, TransportAntwort } from "../src/sync/transport.ts";
import { kvImSpeicher } from "../src/sync/zustand.ts";
import type { Change } from "../src/store/merge.ts";
import { formatHlc, geraeteHash } from "../src/hlc.ts";
import { SkriptTransport } from "./sync-hilfen.ts";
import type { Skript } from "./sync-hilfen.ts";

const N = 1_800_000_000_000;
const GERAET = { id: "g-a", name: "Handy", plattform: "android" as const, appVersion: "t" };
const ok = (j: unknown = { ok: true }): Skript => ({ methode: "POST", pfad: "/api/v1/devices", status: 200, antwort: j });
const antwort = (o: Record<string, unknown> = {}): Record<string, unknown> => ({ applied: 0, rejected: [], cursor: 0, has_more: false, changes: [], server_time_ms: N, epoch: "e1", ...o });
const syncSchritt = (o: Record<string, unknown> = {}, status = 200): Skript => ({ methode: "POST", pfad: "/api/v1/sync", status, antwort: antwort(o) });

function bauen(transport: Transport, o: { jetzt?: () => number; userSchema?: number; migrationen?: readonly Migration[]; kv?: ReturnType<typeof kvImSpeicher>; warte?: (ms: number) => Promise<void>; seiten?: number; zeitgeber?: Zeitgeber } = {}) {
  const jetzt = o.jetzt ?? ((): number => N);
  const store = Store.erzeuge({ geraetId: GERAET.id, jetzt, ...(o.userSchema ? { userSchema: o.userSchema } : {}) });
  const kv = o.kv ?? kvImSpeicher();
  const client = new SyncClient({
    store, transport, kv, jetzt, geraet: GERAET, warte: o.warte ?? (() => Promise.resolve()),
    ...(o.migrationen ? { migrationen: o.migrationen } : {}), ...(o.seiten ? { seitenGroesse: o.seiten } : {}), ...(o.zeitgeber ? { zeitgeber: o.zeitgeber } : {}),
  });
  return { store, kv, client, jetzt };
}

describe("Backoff", () => {
  it("wächst exponentiell, hat Obergrenze und Jitter, Retry-After ist Untergrenze", () => {
    const b = new Backoff({ rnd: () => 1, startMs: 1000, maxMs: 10_000 });
    expect([b.naechste(), b.naechste(), b.naechste(), b.naechste(), b.naechste()]).toEqual([1000, 2000, 4000, 8000, 10_000]);
    b.zuruecksetzen();
    expect(b.naechste()).toBe(1000);
    const halb = new Backoff({ rnd: () => 0, startMs: 1000 });
    expect(halb.naechste()).toBe(500);
    expect(new Backoff({ rnd: () => 0 }).naechste(30_000)).toBe(30_000);
    expect(new Backoff({ rnd: () => 0 }).naechste(10 * 3600_000)).toBe(3600_000);
  });
});

describe("Sync-Client: Fehler und Wiederholung", () => {
  it("Netzfehler: Oplog bleibt, Wiederholung mit Backoff, dann Erfolg (Daten gehen nicht verloren)", async () => {
    let versuche = 0;
    const gesendet: unknown[] = [];
    const transport: Transport = {
      anfrage: (m, p, body) => {
        if (p === "/api/v1/devices") return Promise.resolve({ status: 200, json: { ok: true } });
        gesendet.push(body);
        if (++versuche <= 2) return Promise.reject(new TransportFehler("netz", "weg"));
        return Promise.resolve({ status: 200, json: antwort({ applied: 1, cursor: 1 }) });
      },
    };
    const waits: number[] = [];
    const { store, client } = bauen(transport, { warte: (ms) => (waits.push(ms), Promise.resolve()) });
    store.setze("settings", "einheit", { wert: "lb" });
    const erg = await client.syncMitRetry(5);
    expect(erg.ok).toBe(true);
    expect(versuche).toBe(3);
    expect(waits).toHaveLength(2);
    expect(waits[1]!).toBeGreaterThan(waits[0]! - 1);
    expect(store.oplogLaenge).toBe(0);
    expect((gesendet[0] as { changes: unknown[] }).changes).toHaveLength(1);
    expect(client.getStatus().phase).toBe("bereit");
  });

  it("nach verlorener Antwort wird dieselbe Änderung erneut gesendet (idempotent)", async () => {
    const t = new SkriptTransport([ok(), syncSchritt(), syncSchritt({ cursor: 1 })]);
    const { store, client } = bauen({
      anfrage: async (m, p, b) => {
        if (t.naechster === 1 && p === "/api/v1/sync") {
          await t.anfrage(m, p, b); // Server hat angewendet …
          throw new TransportFehler("netz", "Antwort verloren"); // … Antwort kam nie an
        }
        return t.anfrage(m, p, b);
      },
    });
    store.setze("settings", "einheit", { wert: "lb" });
    const e1 = await client.sync();
    expect(e1.ok).toBe(false);
    expect(store.oplogLaenge).toBe(1);
    const e2 = await client.sync();
    expect(e2.ok).toBe(true);
    expect(store.oplogLaenge).toBe(0);
    expect(JSON.stringify(t.protokoll[1]!.body)).toBe(JSON.stringify(t.protokoll[2]!.body));
  });

  it("429 mit Retry-After: Wartezeit mindestens so lang", async () => {
    const t = new SkriptTransport([ok(), { ...syncSchritt({}, 429), status: 429, retryNachS: 30 }, syncSchritt()]);
    const waits: number[] = [];
    const { client } = bauen(t, { warte: (ms) => (waits.push(ms), Promise.resolve()) });
    const erg = await client.syncMitRetry(3);
    expect(erg.ok).toBe(true);
    expect(waits[0]!).toBeGreaterThan(29_999);
  });

  it("426: kein Wiederholen, Status pausiert, Änderungen bleiben erhalten", async () => {
    const t = new SkriptTransport([ok(), { ...syncSchritt({ code: "app_aktualisieren" }, 426) }]);
    const { store, client } = bauen(t);
    store.setze("settings", "einheit", { wert: "lb" });
    const erg = await client.syncMitRetry(5);
    expect(erg.ok).toBe(false);
    expect(erg.fehler).toEqual({ art: "update", status: 426, code: "app_aktualisieren", wiederholbar: false });
    expect(t.protokoll).toHaveLength(2);
    expect(store.oplogLaenge).toBe(1);
    expect(client.getStatus().phase).toBe("pausiert");
  });

  it("401/403 sind endgültig (Auth), 5xx wiederholbar", async () => {
    for (const [status, art, wdh] of [[401, "auth", false], [403, "auth", false], [500, "http", true], [503, "http", true], [400, "protokoll", false]] as const) {
      const { client } = bauen(new SkriptTransport([ok(), syncSchritt({}, status)]));
      const erg = await client.sync();
      expect({ status, art: erg.fehler?.art, w: erg.fehler?.wiederholbar }).toEqual({ status, art, w: wdh });
    }
  });

  it("409 geraet_unbekannt: neu registrieren und wiederholen", async () => {
    const t = new SkriptTransport([ok(), { ...syncSchritt({ code: "geraet_unbekannt" }, 409) }, ok(), syncSchritt()]);
    const { client } = bauen(t);
    const erg = await client.sync();
    expect(erg.ok).toBe(true);
    expect(t.protokoll.map((x) => x.pfad)).toEqual(["/api/v1/devices", "/api/v1/sync", "/api/v1/devices", "/api/v1/sync"]);
  });

  it("413: Seitengröße wird halbiert", async () => {
    const t = new SkriptTransport([ok(), syncSchritt({}, 413), syncSchritt()]);
    const { client } = bauen(t, { seiten: 400 });
    await client.sync();
    expect((t.protokoll[1]!.body as { limit: number }).limit).toBe(400);
    expect((t.protokoll[2]!.body as { limit: number }).limit).toBe(200);
  });

  it("unsinnige Serverantwort: Fehler, nichts wird bestätigt, Cursor bleibt", async () => {
    for (const kaputt of [null, "x", { changes: "nein" }, { applied: 1, rejected: [], cursor: -1, has_more: false, changes: [], server_time_ms: 1 }, { ...antwort(), server_time_ms: "heute" }]) {
      const t = new SkriptTransport([ok(), { methode: "POST", pfad: "/api/v1/sync", status: 200, antwort: kaputt }]);
      const { store, client, kv } = bauen(t);
      store.setze("settings", "einheit", { wert: "lb" });
      const erg = await client.sync();
      expect(erg.ok).toBe(false);
      expect(erg.fehler?.art).toBe("protokoll");
      expect(store.oplogLaenge).toBe(1);
      expect(kv.daten.get("sync_cursor") ?? "0").toBe("0");
    }
  });

  it("parallele sync()-Aufrufe teilen sich einen Lauf", async () => {
    const t = new SkriptTransport([ok(), syncSchritt()]);
    const { client } = bauen(t);
    const [a, b] = await Promise.all([client.sync(), client.sync()]);
    expect(a).toBe(b);
    expect(t.protokoll).toHaveLength(2);
  });
});

describe("A3.1: abgelehnte Änderungen", () => {
  const rejZukunft = (tbl: string, id: string, feld: string): Record<string, unknown> => ({ i: 0, tbl, id, feld, code: "hlc_zukunft", grund: "x" });

  it("Zukunfts-HLC: Offset setzen, Uhr zurücksetzen, neu stempeln, erst danach Alt-Eintrag bestätigen; Folgeänderungen gehen durch", async () => {
    const SKEW = 3 * 86_400_000;
    const jetzt = (): number => N + SKEW;
    // Serverantworten: 1. lehnt ab, 2. nimmt die neu gestempelte Änderung an
    const t = new SkriptTransport([
      ok(),
      syncSchritt({ rejected: [rejZukunft("settings", "wochenziel", "wert")] }),
      syncSchritt({ applied: 1, cursor: 1 }),
      syncSchritt({ applied: 1, cursor: 2 }),
    ]);
    const { store, client } = bauen(t, { jetzt });
    store.setze("settings", "wochenziel", { wert: 5 });
    const alt = store.hole("settings", "wochenziel");
    expect(alt).toBeTruthy();
    const altHlc = (store.snapshot()[0]!.hlc)["wert"]!;
    expect(parseInt(altHlc.slice(0, 12), 16)).toBe(N + SKEW);
    const erg = await client.sync();
    expect(erg.ok).toBe(true);
    expect(erg.neuGestempelt).toBe(1);
    expect(erg.endgueltigAbgelehnt).toBe(0);
    // Die zweite Anfrage trägt die neue HLC, nicht die alte
    const c2 = (t.protokoll[2]!.body as { changes: Change[] }).changes[0]!;
    const neuHlc = c2.f["wert"]![1];
    expect(neuHlc).not.toBe(altHlc);
    expect(parseInt(neuHlc.slice(0, 12), 16)).toBe(N);
    expect(neuHlc.slice(18)).toBe(geraeteHash(GERAET.id));
    expect(store.snapshot()[0]!.hlc["wert"]).toBe(neuHlc);
    expect(store.oplogLaenge).toBe(0);
    expect(store.uhr.offset).toBe(-SKEW);
    // Folgeänderung bekommt eine gültige HLC (Uhr wurde zurückgesetzt, nicht nur der Offset gesetzt)
    store.setze("settings", "einheit", { wert: "lb" });
    const h2 = store.snapshot().find((r) => r.id === "einheit")!.hlc["wert"]!;
    expect(parseInt(h2.slice(0, 12), 16)).toBeLessThan(N + 60_000);
    await client.sync();
    expect(store.oplogLaenge).toBe(0);
  });

  it("Gerätezeit vor dem Sync schon korrigiert (Offset unverändert): Uhr wird trotzdem zurückgesetzt, Neustempeln gelingt", async () => {
    const SKEW = 3 * 86_400_000;
    let jetztWert = N + SKEW;
    const jetzt = (): number => jetztWert;
    const t = new SkriptTransport([
      ok(),
      syncSchritt({ rejected: [rejZukunft("settings", "wochenziel", "wert")] }),
      syncSchritt({ applied: 1, cursor: 1 }),
    ]);
    const { store, client } = bauen(t, { jetzt });
    store.setze("settings", "wochenziel", { wert: 5 }); // offline mit falscher Uhr gestempelt
    jetztWert = N; // NTP hat die Gerätezeit korrigiert, bevor synchronisiert wird → Offset bleibt 0
    const erg = await client.sync();
    expect(erg.ok).toBe(true);
    expect(erg.endgueltigAbgelehnt).toBe(0);
    expect(erg.neuGestempelt).toBe(1);
    const neuHlc = (t.protokoll[2]!.body as { changes: Change[] }).changes[0]!.f["wert"]![1];
    expect(parseInt(neuHlc.slice(0, 12), 16)).toBeLessThan(N + 60_000);
    expect(store.uhr.offset).toBe(0);
    store.setze("settings", "einheit", { wert: "lb" });
    const h2 = store.snapshot().find((r) => r.id === "einheit")!.hlc["wert"]!;
    expect(parseInt(h2.slice(0, 12), 16)).toBeLessThan(N + 60_000);
  });

  it("wiederholte Ablehnung nach dem Neustempeln wird nicht endlos wiederholt, sondern festgehalten", async () => {
    const schritte: Skript[] = [ok()];
    for (let i = 0; i < 6; i++) schritte.push(syncSchritt({ rejected: [rejZukunft("settings", "wochenziel", "wert")] }));
    schritte.push(syncSchritt());
    const t = new SkriptTransport(schritte);
    const { store, client } = bauen(t);
    store.setze("settings", "wochenziel", { wert: 5 });
    const erg = await client.sync();
    expect(erg.ok).toBe(true);
    expect(erg.neuGestempelt).toBe(2);
    expect(erg.endgueltigAbgelehnt).toBe(1);
    expect(store.oplogLaenge).toBe(0);
    expect((await client.abgelehnte())[0]).toBeTruthy();
    expect(t.protokoll.length).toBeLessThan(8);
  });

  it("endgültig abgelehnt: nie still bestätigt – festgehalten, überlebt Neustart, Statusanzeige, Verwerfen", async () => {
    const kv = kvImSpeicher();
    const rej = { i: 0, tbl: "beschwerden", id: "0193a1b2-c3d4-7000-8000-000000000002", feld: "notiz", code: "unbekanntes_feld", grund: "Feld nicht zulässig" };
    const t = new SkriptTransport([ok(), syncSchritt({ applied: 1, rejected: [rej], cursor: 1 })]);
    const { store, client } = bauen(t, { kv });
    store.setze("settings", "einheit", { wert: "lb" });
    const stati: number[] = [];
    client.abonniereStatus((s) => stati.push(s.abgelehnt));
    const erg = await client.sync();
    expect(erg.endgueltigAbgelehnt).toBe(1);
    expect(client.getStatus().abgelehnt).toBe(1);
    expect(stati).toContain(1);
    // neuer Client mit demselben kv (App-Neustart) kennt sie noch
    const { client: c2 } = bauen(new SkriptTransport([]), { kv });
    const liste = await c2.abgelehnte();
    expect(liste).toHaveLength(1);
    expect(liste[0]).toEqual({ tbl: "beschwerden", id: rej.id, feld: "notiz", code: "unbekanntes_feld", grund: "Feld nicht zulässig", am: N });
    await c2.verwerfeAbgelehnte(0);
    expect(await c2.abgelehnte()).toHaveLength(0);
  });

  it("Feld, das inzwischen neu geschrieben wurde, wird nicht überstempelt", async () => {
    let storeRef: Store | undefined;
    const t = new SkriptTransport([ok(), syncSchritt({ rejected: [rejZukunft("settings", "wochenziel", "wert")] }), syncSchritt()]);
    const orig = t.anfrage.bind(t);
    t.anfrage = (m, p, b) => {
      if (p === "/api/v1/sync" && t.naechster === 1) storeRef!.setze("settings", "wochenziel", { wert: 6 }); // Nutzer ändert während der Anfrage
      return orig(m, p, b);
    };
    const { store, client } = bauen(t, { jetzt: () => N + 3 * 86_400_000 });
    storeRef = store;
    store.setze("settings", "wochenziel", { wert: 5 });
    const erg = await client.sync();
    expect(erg.neuGestempelt).toBe(0);
    expect(store.hole("settings", "wochenziel")?.wert).toBe(6);
    expect(store.oplogLaenge).toBe(0);
  });
});

describe("A3.2: Migration empfangener Altzeilen vor der Benachrichtigung", () => {
  const mig: Migration = {
    nach: 2, name: "einheit_kilogramm",
    migriereZeile: (z) => (z.tbl === "settings" && z.id === "einheit" && z.data["wert"] === "kilogramm" ? { wert: "kg" } : undefined),
  };
  it("Zeile mit v=1 aus dem Sync wird migriert, bevor Abonnenten sie sehen", async () => {
    const altZeile: Change = { tbl: "settings", id: "einheit", f: { wert: ["kilogramm", formatHlc(N - 1000, 0, "00000000")] }, v: 1, seq: 1 };
    const t = new SkriptTransport([ok(), syncSchritt({ changes: [altZeile], cursor: 1 }), syncSchritt({ applied: 1, cursor: 2 })]);
    const { store, client } = bauen(t, { userSchema: 2, migrationen: [mig] });
    const gesehen: { quelle: string; wert: unknown; v: number | undefined }[] = [];
    store.abonniere((e: StoreEreignis) => {
      gesehen.push({ quelle: e.quelle, wert: store.hole("settings", "einheit")?.wert, v: store.rohZeile("settings", "einheit")?.v });
    });
    const erg = await client.sync();
    expect(erg.ok).toBe(true);
    expect(gesehen.length).toBeGreaterThan(0);
    for (const g of gesehen) expect({ wert: g.wert, v: g.v }).toEqual({ wert: "kg", v: 2 });
    expect(store.zeilenUnterVersion(2)).toHaveLength(0);
    // die Migration ist eine normale Änderung und wurde im selben Lauf verteilt
    expect(store.oplogLaenge).toBe(0);
    expect((t.protokoll[2]!.body as { changes: Change[] }).changes[0]!.f["wert"]![0]).toBe("kg");
  });
});

describe("A3.3: verschachtelte Objekte aus hole/alle werden nicht mutiert", () => {
  const tiefEinfrieren = <T>(x: T): T => {
    if (x && typeof x === "object") {
      Object.freeze(x);
      for (const v of Object.values(x)) tiefEinfrieren(v);
    }
    return x;
  };
  it("Neustempeln, Migration und Mischen fassen eingefrorene Ergebnisse nicht an", async () => {
    const SKEW = 3 * 86_400_000;
    const migr: Migration = { nach: 2, name: "m", migriereZeile: (z) => (z.tbl === "beschwerden" ? { aktiv: true } : undefined) };
    const bid = "0193a1b2-c3d4-7000-8000-000000000002";
    const fremd: Change = { tbl: "beschwerden", id: bid, f: { antworten: [{ q9: "o1" }, formatHlc(N + 5, 0, "00000000")] }, v: 1, seq: 1 };
    const t = new SkriptTransport([
      ok(),
      syncSchritt({ rejected: [rejZ("beschwerden", bid, "antworten")], changes: [fremd], cursor: 1 }),
      syncSchritt({ applied: 1, cursor: 1 }),
      syncSchritt({ applied: 1, cursor: 2 }),
    ]);
    const { store, client } = bauen(t, { jetzt: () => N + SKEW, userSchema: 2, migrationen: [migr] });
    store.setze("beschwerden", bid, { condition_id: "knie-arthrose", seite: "links", antworten: { q1: "o1" }, aktiv: true });
    const refs = tiefEinfrieren([store.hole("beschwerden", bid), ...store.alle("beschwerden", { mitGeloeschten: true })]);
    const vorher = JSON.stringify(refs);
    const erg = await client.sync();
    expect(erg.ok).toBe(true);
    expect(JSON.stringify(refs)).toBe(vorher);
  });
  function rejZ(tbl: string, id: string, feld: string): Record<string, unknown> {
    return { i: 0, tbl, id, feld, code: "hlc_zukunft", grund: "x" };
  }
});

describe("Server-Reset (andere Epoche)", () => {
  it("alle lokalen Zeilen werden erneut gesendet, der Zustand merkt sich den Fortschritt", async () => {
    const a = bauen(new SkriptTransport([]), { seiten: 2 });
    a.store.setze("settings", "einheit", { wert: "lb" });
    a.store.setze("settings", "theme", { wert: "dunkel" });
    a.store.setze("settings", "wochenziel", { wert: 4 });
    // erster Lauf: 3 Zeilen bei Seitengröße 2 → es folgt ein zweiter Aufruf
    const t1b = new SkriptTransport([ok(), syncSchritt({ epoch: "e1" }), syncSchritt({ epoch: "e1" })]);
    const c1 = new SyncClient({ store: a.store, transport: t1b, kv: a.kv, geraet: GERAET, jetzt: a.jetzt, seitenGroesse: 2, warte: () => Promise.resolve() });
    expect((await c1.sync()).ok).toBe(true);
    expect(a.store.oplogLaenge).toBe(0);
    // zweiter Lauf: Server meldet reset (z. B. aus älterem Backup wiederhergestellt) → Cursor 0, Epoche neu, alles erneut senden
    const t2 = new SkriptTransport([
      syncSchritt({ epoch: "e2", reset: true }),
      syncSchritt({ epoch: "e2" }),
      syncSchritt({ epoch: "e2" }),
    ]);
    const c2 = new SyncClient({ store: a.store, transport: t2, kv: a.kv, geraet: GERAET, jetzt: a.jetzt, seitenGroesse: 2, warte: () => Promise.resolve() });
    const erg = await c2.sync();
    expect(erg.ok).toBe(true);
    const gesendet = t2.protokoll.slice(1).flatMap((p) => (p.body as { changes: Change[] }).changes.map((c) => c.id)).sort();
    expect(gesendet).toEqual(["einheit", "theme", "wochenziel"]);
    expect((t2.protokoll[0]!.body as { epoch: string }).epoch).toBe("e1");
    expect((t2.protokoll[1]!.body as { epoch: string }).epoch).toBe("e2");
    expect(JSON.parse(a.kv.daten.get("sync_state")!).repushOffen).toBe(false);
    expect(JSON.parse(a.kv.daten.get("sync_state")!).epoch).toBe("e2");
  });
});

describe("Transporte", () => {
  const antw = (status: number, json: unknown = {}): TransportAntwort => ({ status, json });

  it("Fallback: bei Netzfehler/401 zweiter Zugang, danach bevorzugt; beide gleichzeitig tot → Fehler", async () => {
    const log: string[] = [];
    let aTot = true;
    const a: Transport = { anfrage: () => (log.push("A"), aTot ? Promise.reject(new TransportFehler("netz", "x")) : Promise.resolve(antw(200))) };
    const b: Transport = { anfrage: () => (log.push("B"), Promise.resolve(antw(200))) };
    let zeit = 0;
    const f = new FallbackTransport(a, b, { jetzt: () => zeit, merkenMs: 1000 });
    expect((await f.anfrage("GET", "/x")).status).toBe(200);
    expect(log).toEqual(["A", "B"]);
    await f.anfrage("GET", "/x");
    expect(log.slice(2)).toEqual(["B"]); // gemerkt
    zeit = 5000;
    aTot = false;
    await f.anfrage("GET", "/x");
    expect(log.slice(3)).toEqual(["A"]);
    const a401: Transport = { anfrage: () => Promise.resolve(antw(401)) };
    expect((await new FallbackTransport(a401, b).anfrage("GET", "/x")).status).toBe(200);
    const beideTot: Transport = { anfrage: () => Promise.reject(new TransportFehler("netz", "x")) };
    let fehler: unknown;
    try {
      await new FallbackTransport(beideTot, beideTot).anfrage("GET", "/x");
    } catch (e) {
      fehler = e;
    }
    expect(fehler instanceof TransportFehler).toBe(true);
    // 403 vom primären und sekundären → liefert die Antwort statt zu werfen
    const a403: Transport = { anfrage: () => Promise.resolve(antw(403, { code: "nicht_besitzer" })) };
    expect((await new FallbackTransport(a403, a403).anfrage("GET", "/x")).status).toBe(403);
    // 200 vom primären: zweiter wird nicht gefragt
    const nie: Transport = { anfrage: () => Promise.reject(new Error("nicht aufrufen")) };
    expect((await new FallbackTransport({ anfrage: () => Promise.resolve(antw(200)) }, nie).anfrage("GET", "/x")).status).toBe(200);
  });

  it("HttpTransport: Basis, Kopfzeilen, Retry-After; Schlüssel taucht in keiner Fehlermeldung auf", async () => {
    const geheim = "fk1_deadbeef_SEHR-GEHEIMER-SCHLUESSEL-0123456789012345";
    const gesehen: { url: string; auth: string | null; ct: string | null; body: unknown; cred: string | undefined }[] = [];
    const fetchOk = ((url: string, init: RequestInit) => {
      const h = new Headers(init.headers);
      gesehen.push({ url, auth: h.get("authorization"), ct: h.get("content-type"), body: init.body, cred: init.credentials });
      return Promise.resolve(new Response('{"a":1}', { status: 429, headers: { "Retry-After": "7" } }));
    }) as unknown as typeof fetch;
    const t = erzeugeGeraeteschluesselTransport({ basis: "http://nuc.local:8100/", schluessel: geheim, fetchFn: fetchOk });
    const r = await t.anfrage("POST", "/api/v1/sync", { x: 1 });
    expect(r).toEqual({ status: 429, json: { a: 1 }, retryNachS: 7 });
    expect(gesehen[0]).toEqual({ url: "http://nuc.local:8100/api/v1/sync", auth: `Bearer ${geheim}`, ct: "application/json", body: '{"x":1}', cred: "omit" });
    const fetchKaputt = (() => Promise.reject(new Error(`getaddrinfo ENOTFOUND nuc.local ${geheim}`))) as unknown as typeof fetch;
    const t2 = erzeugeGeraeteschluesselTransport({ basis: "http://nuc.local:8100", schluessel: geheim, fetchFn: fetchKaputt });
    let msg = "";
    try {
      await t2.anfrage("GET", "/api/v1/info");
    } catch (e) {
      msg = e instanceof Error ? `${e.name} ${e.message} ${e.stack ?? ""}` : String(e);
    }
    expect(msg).toContain("TransportFehler");
    expect(msg.includes(geheim)).toBe(false);
    expect(msg.includes("nuc.local")).toBe(false);
    // kein JSON in der Antwort → json null, kein Wurf
    const fetchHtml = (() => Promise.resolve(new Response("<html>", { status: 502 }))) as unknown as typeof fetch;
    expect(await new HttpTransport({ basis: "http://x", fetchFn: fetchHtml }).anfrage("GET", "/a")).toEqual({ status: 502, json: null });
  });

  it("ingressBasisAus", () => {
    expect(ingressBasisAus("https://ha.example/api/hassio_ingress/TOKEN/")).toBe("https://ha.example/api/hassio_ingress/TOKEN");
    expect(ingressBasisAus("https://ha.example/api/hassio_ingress/TOKEN/index.html?x=1#y")).toBe("https://ha.example/api/hassio_ingress/TOKEN");
  });
});

describe("Automatik", () => {
  class FakeZeit implements Zeitgeber {
    t = 0;
    private id = 0;
    private readonly q = new Map<number, { at: number; fn: () => void }>();
    setTimeout(fn: () => void, ms: number): unknown {
      this.q.set(++this.id, { at: this.t + ms, fn });
      return this.id;
    }
    clearTimeout(h: unknown): void {
      this.q.delete(h as number);
    }
    async vor(ms: number): Promise<void> {
      this.t += ms;
      for (const [k, v] of [...this.q]) if (v.at <= this.t) {
        this.q.delete(k);
        v.fn();
      }
      await new Promise((r) => setTimeout(r, 5));
    }
    get offen(): number {
      return this.q.size;
    }
  }
  it("lokale Änderungen lösen entprellt genau einen Sync aus; stoppeAutomatik räumt auf", async () => {
    const z = new FakeZeit();
    const kv = kvImSpeicher({ sync_state: JSON.stringify({ registriert: true, epoch: null, offsetMs: 0, repushOffen: false, abgelehnt: [] }) });
    const t = new SkriptTransport([syncSchritt(), syncSchritt({ applied: 1, cursor: 1 }), syncSchritt()]);
    const { store, client } = bauen(t, { zeitgeber: z, kv });
    client.starteAutomatik({ entprellMs: 300 });
    await z.vor(0);
    expect(t.protokoll).toHaveLength(1); // Start-Sync (nichts zu senden)
    store.setze("settings", "einheit", { wert: "lb" });
    store.setze("settings", "theme", { wert: "dunkel" });
    await z.vor(299);
    expect(t.protokoll).toHaveLength(1); // noch entprellt
    await z.vor(1);
    expect(t.protokoll).toHaveLength(2); // genau ein Sync für beide Änderungen
    expect((t.protokoll[1]!.body as { changes: unknown[] }).changes).toHaveLength(2);
    expect(store.oplogLaenge).toBe(0);
    client.stoppeAutomatik();
    store.setze("settings", "ton", { wert: false });
    expect(z.offen).toBe(0);
    await z.vor(10_000);
    expect(t.protokoll).toHaveLength(2);
  });
});
