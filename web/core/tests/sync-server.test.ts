/**
 * Sync-Client gegen den echten Python-Server (lokal gestartet): Konvergenz mit 3 Clients, Offline-Phasen,
 * Uhrabweichung (±3 h, ±3 Tage), abgelehnte Änderungen, Geräteschlüssel-Transport (Variante B), Server-Reset.
 */
import { describe, expect, it, zufall } from "./harness.ts";
import { positionFuerIndex } from "../src/fractional-index.ts";
import { Store, ValidierungsFehler } from "../src/store/store.ts";
import { HttpTransport, erzeugeGeraeteschluesselTransport } from "../src/sync/transport.ts";
import { canonical } from "../src/util/json.ts";
import type { Json } from "../src/util/json.ts";
import { detId } from "../src/util/id.ts";
import { ADMIN_HEADER, neuesReplikat, starteServer } from "./sync-hilfen.ts";
import type { LaufenderServer, Replikat } from "./sync-hilfen.ts";

const TAGE = ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"];
const srvPromise = starteServer();

type Zeile = { tbl: string; id: string; data: Record<string, Json>; hlc: Record<string, string> };

async function serverStand(srv: LaufenderServer): Promise<Zeile[]> {
  const r = await fetch(srv.basis + "/api/v1/export", { headers: ADMIN_HEADER });
  expect(r.status).toBe(200);
  const j = (await r.json()) as { rows: Zeile[] };
  return j.rows.map((x) => ({ tbl: x.tbl, id: x.id, data: x.data, hlc: x.hlc }));
}

const sortiere = <T extends { tbl: string; id: string }>(l: T[]): T[] => [...l].sort((a, b) => (a.tbl + "\u0000" + a.id < b.tbl + "\u0000" + b.id ? -1 : 1));

function zufallsOperation(r: Replikat, rnd: () => number): void {
  const s = r.store;
  const wahl = <T>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)]!;
  const lebend = (tbl: string): { id: string }[] => s.alle(tbl, { mitGeloeschten: true }) as { id: string }[];
  const op = rnd();
  if (op < 0.14) {
    s.einfuegen("workouts", { gestartet_am: Math.floor(r.jetzt()), datum: wahl(TAGE), zeitzone: "Europe/Berlin", status: "aktiv" });
  } else if (op < 0.26) {
    const ws = lebend("workouts");
    if (ws.length) {
      const w = wahl(ws).id;
      s.transaktion((tx) => {
        const wu = tx.einfuegen("workout_uebungen", { workout_id: w, uebung_id: wahl(["kniebeuge", "bankdruecken-lh", "plank"]), position: s.positionAmEnde("workout_uebungen", (z) => z.workout_id === w) });
        tx.einfuegen("saetze", { workout_uebung_id: wu, workout_id: w, position: "a0", satz_typ: "arbeit", tracking: "zeit", zeit_s: Math.floor(rnd() * 90) });
      });
    }
  } else if (op < 0.4) {
    const sa = lebend("saetze");
    if (sa.length) s.aendere("saetze", wahl(sa).id, wahl([{ zeit_s: Math.floor(rnd() * 120) }, { notiz: `n${Math.floor(rnd() * 5)}` }, { schmerz: wahl(["kein", "leicht", "deutlich"] as const) }, { erledigt: true, zeit_s: 30 }, { rir: Math.floor(rnd() * 4) }]));
  } else if (op < 0.48) {
    const ws = lebend("workouts");
    if (ws.length) s.aendere("workouts", wahl(ws).id, wahl([{ status: wahl(["aktiv", "beendet", "verworfen"] as const) }, { notiz: `w${Math.floor(rnd() * 4)}` }, { gefuehl: 1 + Math.floor(rnd() * 5) }, { name: wahl(["A", "B", "C"]) }]));
  } else if (op < 0.58) {
    const tbl = wahl(["workouts", "saetze", "workout_uebungen", "plan_einheiten", "beschwerden"] as const);
    const l = lebend(tbl);
    if (l.length) (rnd() < 0.7 ? s.loesche : s.stelleWiederHer).call(s, tbl, wahl(l).id);
  } else if (op < 0.66) {
    const plan = lebend("plaene");
    if (plan.length === 0 || rnd() < 0.2) s.einfuegen("plaene", { name: `Plan ${Math.floor(rnd() * 99)}` });
    else s.einfuegen("plan_einheiten", { plan_id: wahl(plan).id, name: `E${Math.floor(rnd() * 99)}`, position: s.positionAmEnde("plan_einheiten") });
  } else if (op < 0.74) {
    const liste = s.nachPosition("plan_einheiten");
    if (liste.length > 1) {
      const bewege = wahl(liste);
      const rest = liste.filter((z) => z.id !== bewege.id);
      s.aendere("plan_einheiten", bewege.id, { position: positionFuerIndex(rest, Math.floor(rnd() * (rest.length + 1))) });
    }
  } else if (op < 0.82) {
    const tag = wahl(TAGE);
    s.setze("fasten_tage", detId.fastenTag(tag), wahl([{ datum: tag, geschafft: rnd() < 0.5 }, { datum: tag, kcal: Math.floor(rnd() * 600) }, { datum: tag, notiz: `x${Math.floor(rnd() * 3)}` }]));
  } else if (op < 0.88) {
    const k = wahl(["wochenziel", "einheit", "theme"] as const);
    const w: Json = k === "wochenziel" ? 1 + Math.floor(rnd() * 7) : k === "einheit" ? wahl(["kg", "lb"]) : wahl(["system", "hell", "dunkel"]);
    s.setze("settings", k, { wert: w });
  } else if (op < 0.94) {
    const b = lebend("beschwerden");
    if (b.length === 0 || rnd() < 0.3) s.einfuegen("beschwerden", { condition_id: wahl(["knie-arthrose", "khk", "meniskus"]), seite: wahl(["links", "rechts"] as const), antworten: { q1: wahl(["o1", "o2"]) }, aktiv: true });
    else s.aendere("beschwerden", wahl(b).id, wahl([{ antworten: { q1: wahl(["o1", "o2", "o3"]), q2: "o1" } }, { aktiv: rnd() < 0.5 }, { seite: wahl(["links", "rechts", "beide"] as const) }]));
  } else {
    const id = s.einfuegen("koerperwerte", { datum: wahl(TAGE), gewicht_kg: 70 + Math.floor(rnd() * 200) / 10 });
    if (rnd() < 0.3) s.loesche("koerperwerte", id);
  }
}

interface LaufBericht { zeilen: number; mehrgeraet: number; syncs: number; offlineVersuche: number; abgelehnt: number; neuGestempelt: number }

async function konvergenzLauf(srv: LaufenderServer, seed: number, ops: number, skews: number[], opt: { ungueltigeEinstreuen?: boolean } = {}): Promise<LaufBericht> {
  const rnd = zufall(seed);
  const kennung = `s${seed}-${Math.floor(Math.random() * 1e6)}`; // frische Geräte-IDs je Lauf (Server wird wiederverwendet)
  const reps = skews.map((sk, i) => neuesReplikat(srv, `g${i}-${kennung}`, { skewMs: sk + Math.floor(rnd() * 1000), plattform: i === 1 ? "web" : "android" }));
  const ungueltig = new Set<string>();
  const bericht: LaufBericht = { zeilen: 0, mehrgeraet: 0, syncs: 0, offlineVersuche: 0, abgelehnt: 0, neuGestempelt: 0 };
  const sync = async (r: Replikat): Promise<void> => {
    const e = await r.client.sync();
    bericht.syncs++;
    bericht.neuGestempelt += e.neuGestempelt;
    bericht.abgelehnt += e.abgelehnt;
    expect(e.serverdatenAbgelehnt).toBe(0);
  };
  for (let i = 0; i < ops; i++) {
    const r = reps[Math.floor(rnd() * reps.length)]!;
    if (rnd() < 0.06) r.offline.an = !r.offline.an;
    if (rnd() < 0.03) r.skew.ms -= Math.floor(rnd() * 5000); // Uhr springt zurück
    const x = rnd();
    if (x < 0.76) {
      try {
        zufallsOperation(r, rnd);
        if (opt.ungueltigeEinstreuen && rnd() < 0.05) {
          // Defekter/fremder Client: Freitext im Beschwerden-Profil (A3.4) – lokal erzwungen, vom Server abzulehnen
          const bid = r.store.neueId();
          r.store.einfuegen("beschwerden", { condition_id: "x", seite: "links", antworten: {}, aktiv: true }, bid);
          r.store.transaktion((tx) => tx.migriere("beschwerden", bid, { notiz: "Mein Knie tut seit Montag weh" }));
          ungueltig.add("beschwerden\u0000" + bid);
        }
      } catch (e) {
        if (!(e instanceof ValidierungsFehler)) throw e;
      }
    } else if (x < 0.92) await sync(r);
    // sonst: nichts
  }
  bericht.offlineVersuche = reps.reduce((n, r) => n + r.geblockt.n, 0);
  // Abschluss: alle online, bis nichts mehr ausstehend ist
  for (const r of reps) r.offline.an = false;
  for (let runde = 0; runde < 8; runde++) {
    for (const r of reps) await sync(r);
    if (reps.every((r) => r.store.oplogLaenge === 0)) {
      // eine volle Runde ohne Neues
      let neues = 0;
      for (const r of reps) {
        const e = await r.client.sync();
        neues += e.gesendet + e.empfangen;
        expect(e.ok).toBe(true);
      }
      if (neues === 0) break;
    }
  }
  for (const r of reps) {
    expect(r.store.oplogLaenge).toBe(0);
    for (const a of await r.client.abgelehnte()) ungueltig.add(a.tbl + "\u0000" + a.id);
  }
  const ohneUngueltige = (l: Zeile[]): Zeile[] => sortiere(l.filter((z) => !ungueltig.has(z.tbl + "\u0000" + z.id)));
  const ref = canonical(ohneUngueltige(reps[0]!.store.snapshot() as Zeile[]));
  for (const r of reps.slice(1)) expect(canonical(ohneUngueltige(r.store.snapshot() as Zeile[]))).toBe(ref);
  // Der Server hat (für diese Läufe) denselben Stand wie die Clients – er enthält zusätzlich Zeilen früherer Läufe
  const srvZeilen = new Map((await serverStand(srv)).map((z) => [z.tbl + "\u0000" + z.id, z]));
  for (const z of reps[0]!.store.snapshot() as Zeile[]) {
    if (ungueltig.has(z.tbl + "\u0000" + z.id)) continue;
    expect(canonical(srvZeilen.get(z.tbl + "\u0000" + z.id) ?? null)).toBe(canonical(z));
  }
  // Freitext darf nie auf dem Server gelandet sein
  for (const z of srvZeilen.values()) if (z.tbl === "beschwerden") expect(Object.keys(z.data).includes("notiz")).toBe(false);
  const rows = reps[0]!.store.snapshot();
  bericht.zeilen = rows.length;
  bericht.mehrgeraet = rows.filter((z) => new Set(Object.values(z.hlc).map((h) => h.slice(18))).size > 1).length;
  // Idempotenz: weiteres Syncen ändert nichts
  for (const r of reps) {
    const e = await r.client.sync();
    expect({ g: e.gesendet, e: e.empfangen }).toEqual({ g: 0, e: 0 });
  }
  expect(canonical(ohneUngueltige(reps[0]!.store.snapshot() as Zeile[]))).toBe(ref);
  return bericht;
}

describe("Konvergenz gegen den echten Python-Server (3 Clients)", () => {
  it("Zufallsläufe mit Offline-Phasen, Uhrabweichung ±3 h und Zeitsprüngen konvergieren", async () => {
    const srv = await srvPromise;
    let zeilen = 0;
    let mehr = 0;
    let syncs = 0;
    let offline = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const b = await konvergenzLauf(srv, seed, 150, [0, 3 * 3600_000, -3 * 3600_000]);
      zeilen += b.zeilen;
      mehr += b.mehrgeraet;
      syncs += b.syncs;
      offline += b.offlineVersuche;
    }
    // Aussagekraft: es entstehen Zeilen, mehrere Geräte ändern dieselben Zeilen, es gab echte Offline-Phasen
    expect(zeilen).toBeGreaterThan(12 * 8);
    expect(mehr).toBeGreaterThan(12);
    expect(syncs).toBeGreaterThan(12 * 10);
    expect(offline).toBeGreaterThan(5);
  });

  it("Uhr 3 Tage vor bzw. 3 Tage nach: Server lehnt ab, Clients korrigieren und konvergieren (A3.1)", async () => {
    const srv = await srvPromise;
    let gestempelt = 0;
    let abgelehnt = 0;
    for (let seed = 101; seed <= 106; seed++) {
      const b = await konvergenzLauf(srv, seed, 120, [0, 3 * 86_400_000, -3 * 86_400_000]);
      gestempelt += b.neuGestempelt;
      abgelehnt += b.abgelehnt;
    }
    expect(abgelehnt).toBeGreaterThan(0);
    expect(gestempelt).toBeGreaterThan(0);
  });

  it("abgelehnte Änderungen (Freitext im Beschwerden-Profil) bleiben festgehalten, der Rest konvergiert (A3.4)", async () => {
    const srv = await srvPromise;
    let abgelehnt = 0;
    for (let seed = 201; seed <= 206; seed++) {
      const b = await konvergenzLauf(srv, seed, 140, [0, 2 * 3600_000, -3600_000], { ungueltigeEinstreuen: true });
      abgelehnt += b.abgelehnt;
    }
    expect(abgelehnt).toBeGreaterThan(0);
  });
});

describe("A3.1 gegen den echten Server: +3 Tage Uhrabweichung im Detail", () => {
  it("Änderung kommt nach Korrektur an; Folgeänderungen werden angenommen; Daten bleiben erhalten", async () => {
    const srv = await srvPromise;
    const SKEW = 3 * 86_400_000;
    const r = neuesReplikat(srv, `skew-${Math.floor(Math.random() * 1e9)}`, { skewMs: SKEW });
    const w = r.store.einfuegen("workouts", { gestartet_am: Date.now(), datum: "2027-02-01", zeitzone: "Europe/Berlin", status: "aktiv" });
    const alt = Object.values(r.store.snapshot().find((z) => z.id === w)!.hlc)[0]!;
    expect(parseInt(alt.slice(0, 12), 16)).toBeGreaterThan(Date.now() + 2 * 86_400_000);
    const e = await r.client.sync();
    expect(e.ok).toBe(true);
    expect(e.neuGestempelt).toBeGreaterThan(3);
    expect(e.endgueltigAbgelehnt).toBe(0);
    for (const h of Object.values(r.store.snapshot().find((z) => z.id === w)!.hlc)) expect(parseInt(h.slice(0, 12), 16)).toBeLessThan(Date.now() + 60_000);
    // Server hat die Zeile mit den neuen HLCs
    const s = (await serverStand(srv)).find((z) => z.id === w)!;
    expect(s.data["status"]).toBe("aktiv");
    expect(canonical(s.hlc)).toBe(canonical(r.store.snapshot().find((z) => z.id === w)!.hlc));
    // Folgeänderungen laufen ohne Ablehnung durch
    r.store.aendere("workouts", w, { status: "beendet" });
    const e2 = await r.client.sync();
    expect({ ok: e2.ok, abgelehnt: e2.abgelehnt, neu: e2.neuGestempelt }).toEqual({ ok: true, abgelehnt: 0, neu: 0 });
    expect((await serverStand(srv)).find((z) => z.id === w)!.data["status"]).toBe("beendet");
    // nach einem Neustart (frischer Store mit demselben kv ist hier nicht nötig): Offset ist persistiert
    expect(JSON.parse(r.kv.daten.get("sync_state")!).offsetMs).toBeLessThan(-2 * 86_400_000);
  });

  it("Uhr 3 Tage nach: Serverdaten sind für den Client nicht „Zukunft“ (Offset wird vor dem Mischen gesetzt)", async () => {
    const srv = await srvPromise;
    const a = neuesReplikat(srv, `vor-${Math.floor(Math.random() * 1e9)}`);
    const id = a.store.einfuegen("workouts", { gestartet_am: Date.now(), datum: "2027-02-02", zeitzone: "Europe/Berlin", status: "aktiv" });
    expect((await a.client.sync()).ok).toBe(true);
    const b = neuesReplikat(srv, `nach-${Math.floor(Math.random() * 1e9)}`, { skewMs: -3 * 86_400_000 });
    const e = await b.client.sync();
    expect(e.ok).toBe(true);
    expect(e.serverdatenAbgelehnt).toBe(0);
    expect(b.store.hole("workouts", id)?.status).toBe("aktiv");
  });
});

describe("Variante B: Geräteschlüssel-Transport gegen den Geräteport", () => {
  it("Schlüssel anlegen (Ingress), mit Schlüssel synchronisieren, falscher/widerrufener Schlüssel → Auth-Fehler", async () => {
    const srv = await srvPromise;
    const neu = await fetch(srv.basis + "/api/v1/device-keys", { method: "POST", headers: { ...ADMIN_HEADER, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Test-Handy" }) });
    expect(neu.status).toBe(201);
    const { id, key } = (await neu.json()) as { id: string; key: string };
    const geraet = `b-${Math.floor(Math.random() * 1e9)}`;
    const r = neuesReplikat(srv, geraet, { transport: () => erzeugeGeraeteschluesselTransport({ basis: srv.deviceBasis, schluessel: key }) });
    r.store.setze("fasten_tage", "ft-2031-05-05", { datum: "2031-05-05", kcal: 4 });
    expect((await r.client.sync()).ok).toBe(true);
    expect((await serverStand(srv)).find((z) => z.id === "ft-2031-05-05")!.data["kcal"]).toBe(4);
    const info = await r.client.info();
    expect(info.ok && info.info.besitzer_ok).toBe(true);
    // Ingress-Header am Geräteport zählen nicht
    const falsch = neuesReplikat(srv, geraet, { transport: () => new HttpTransport({ basis: srv.deviceBasis, kopfzeilen: () => ADMIN_HEADER }) });
    const ef = await falsch.client.sync();
    expect(ef.ok).toBe(false);
    expect(ef.fehler).toEqual({ art: "auth", status: 401, code: "schluessel_ungueltig", wiederholbar: false });
    // falscher Schlüssel
    const f2 = neuesReplikat(srv, `b2-${Math.floor(Math.random() * 1e9)}`, { transport: () => erzeugeGeraeteschluesselTransport({ basis: srv.deviceBasis, schluessel: key.slice(0, -2) + "xx" }) });
    expect((await f2.client.sync()).fehler?.art).toBe("auth");
    // Widerruf
    const del = await fetch(`${srv.basis}/api/v1/device-keys/${id}`, { method: "DELETE", headers: ADMIN_HEADER });
    expect(del.status).toBe(200);
    r.store.setze("fasten_tage", "ft-2031-05-05", { datum: "2031-05-05", kcal: 5 });
    const e = await r.client.sync();
    expect(e.fehler?.art).toBe("auth");
    expect(r.store.oplogLaenge).toBe(1); // nichts verloren
    expect(r.client.getStatus().phase).toBe("pausiert");
  });

  it("Ohne Admin-Header über Ingress-Port: 403, Client meldet Auth-Fehler und behält die Daten", async () => {
    const srv = await srvPromise;
    const r = neuesReplikat(srv, `x-${Math.floor(Math.random() * 1e9)}`, { transport: () => new HttpTransport({ basis: srv.basis }) });
    r.store.setze("settings", "theme", { wert: "dunkel" });
    const e = await r.client.sync();
    expect({ art: e.fehler?.art, status: e.fehler?.status, code: e.fehler?.code }).toEqual({ art: "auth", status: 403, code: "kein_nutzer" });
    expect(r.store.oplogLaenge).toBe(1);
  });
});

describe("Server-Wiederherstellung (andere Epoche) gegen den echten Server", () => {
  it("Clients schicken nach einem Server-Reset ihre Daten erneut; Stand wird wieder identisch", async () => {
    const s1 = await starteServer();
    let basis = s1.basis;
    const mk = (name: string) => neuesReplikat(s1, name, {
      transport: () => ({ anfrage: (m, p, b) => new HttpTransport({ basis, kopfzeilen: () => ADMIN_HEADER }).anfrage(m, p, b) }),
    });
    const a = mk(`ra-${Math.floor(Math.random() * 1e9)}`);
    const b = mk(`rb-${Math.floor(Math.random() * 1e9)}`);
    a.store.setze("settings", "wochenziel", { wert: 6 });
    const w = a.store.einfuegen("workouts", { gestartet_am: Date.now(), datum: "2027-03-01", zeitzone: "Europe/Berlin", status: "beendet" });
    expect((await a.client.sync()).ok).toBe(true);
    expect((await b.client.sync()).ok).toBe(true);
    await s1.stoppe();
    const s2 = await starteServer(); // leere DB, andere Epoche
    basis = s2.basis;
    const e = await a.client.sync();
    expect(e.ok).toBe(true);
    expect((await b.client.sync()).ok).toBe(true);
    expect((await a.client.sync()).ok).toBe(true);
    const stand = await serverStand(s2);
    expect(stand.find((z) => z.id === w)?.data["status"]).toBe("beendet");
    expect(stand.find((z) => z.id === "wochenziel")?.data["wert"]).toBe(6);
    expect(canonical(sortiere(a.store.snapshot() as Zeile[]))).toBe(canonical(sortiere(b.store.snapshot() as Zeile[])));
    await s2.stoppe();
  });
});

describe("Aufräumen", () => {
  it("Testserver beenden", async () => {
    await (await srvPromise).stoppe();
    expect(true).toBe(true);
  });
});
