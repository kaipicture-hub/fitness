/**
 * Konvergenz-Eigenschaftstest (sync.md §3, Pflichttest): 3 simulierte Replikate + Server-Simulation (generischer
 * Zeilenspeicher mit Feld-LWW, server_seq, Cursor, Idempotenz), zufällige Änderungen/Löschungen/Umordnungen,
 * Netzunterbrechungen, verlorene Antworten, Uhrabweichungen. Nach vollständigem Sync muss alles identisch sein.
 */
import { describe, expect, it, zufall } from "./harness.ts";
import { hlcPlausibel } from "../src/hlc.ts";
import { positionFuerIndex } from "../src/fractional-index.ts";
import { mergeChange, neueZeile, pruefeChangeForm, rowToChange } from "../src/store/merge.ts";
import type { Change, Row } from "../src/store/merge.ts";
import { Store } from "../src/store/store.ts";
import { istHlc } from "../src/hlc.ts";
import { detId } from "../src/util/id.ts";
import { canonical } from "../src/util/json.ts";
import type { Json } from "../src/util/json.ts";

const wire = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Server-Simulation entsprechend sync.md (Python-Server folgt in WP7 mit denselben Regeln). */
class Server {
  rows = new Map<string, Row>();
  seq = 0;
  abgelehnt = 0;
  private readonly jetzt: () => number;
  constructor(jetzt: () => number) {
    this.jetzt = jetzt;
  }
  push(changes: Change[]): void {
    for (const c of changes) {
      if (pruefeChangeForm(c, istHlc) || Object.values(c.f).some(([, h]) => !hlcPlausibel(h, this.jetzt()))) {
        this.abgelehnt++;
        continue;
      }
      const k = c.tbl + "\u0000" + c.id;
      const r = this.rows.get(k) ?? neueZeile(c.tbl, c.id, c.v ?? 1);
      if (mergeChange(r, c) > 0) {
        r.seq = ++this.seq;
        this.rows.set(k, r);
      }
    }
  }
  pull(cursor: number): { changes: Change[]; cursor: number } {
    const aus = [...this.rows.values()].filter((r) => r.seq > cursor).sort((a, b) => a.seq - b.seq);
    return { changes: aus.map((r) => ({ ...rowToChange(r), seq: r.seq })), cursor: this.seq };
  }
  snapshot(): unknown {
    return [...this.rows.values()].map((r) => ({ tbl: r.tbl, id: r.id, data: r.data, hlc: r.hlc })).sort((a, b) => (a.tbl + a.id < b.tbl + b.id ? -1 : 1));
  }
}

interface Replikat {
  store: Store;
  cursor: number;
  uhr: { ms: number };
}

function neuesReplikat(name: string, basis: number, skew: number): Replikat {
  const uhr = { ms: basis + skew };
  return { store: Store.erzeuge({ geraetId: name, jetzt: () => uhr.ms }), cursor: 0, uhr };
}

/** Ein Sync-Lauf; `verliereAntwort`: Server hat angewendet, Client erfährt es nicht (wird später wiederholt). */
function sync(r: Replikat, server: Server, verliereAntwort = false, limit = 2000): void {
  const { changes, bisSeq } = r.store.ausstehendeAenderungen(limit);
  server.push(wire(changes));
  if (verliereAntwort) return;
  const antwort = wire(server.pull(r.cursor));
  const erg = r.store.wendeRemoteAn(antwort.changes);
  if (erg.abgelehnt.length) throw new Error("Client lehnt Serverdaten ab: " + JSON.stringify(erg.abgelehnt[0]));
  r.cursor = antwort.cursor;
  if (changes.length) r.store.bestaetigeOplog(bisSeq);
}

const TAGE = ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"];

function zufallsOperation(r: Replikat, rnd: () => number): void {
  const s = r.store;
  const wahl = <T>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)]!;
  const op = rnd();
  const lebend = (tbl: string): { id: string }[] => s.alle(tbl, { mitGeloeschten: true }) as { id: string }[];
  if (op < 0.14) {
    s.einfuegen("workouts", { gestartet_am: Math.floor(r.uhr.ms), datum: wahl(TAGE), zeitzone: "Europe/Berlin", status: "aktiv" });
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
    if (sa.length) {
      const id = wahl(sa).id;
      s.aendere("saetze", id, wahl([{ zeit_s: Math.floor(rnd() * 120) }, { notiz: `n${Math.floor(rnd() * 5)}` }, { schmerz: wahl(["kein", "leicht", "deutlich"] as const) }, { erledigt: true, zeit_s: 30 }, { rir: Math.floor(rnd() * 4) }]));
    }
  } else if (op < 0.5) {
    const ws = lebend("workouts");
    if (ws.length) s.aendere("workouts", wahl(ws).id, wahl([{ status: wahl(["aktiv", "beendet", "verworfen"] as const) }, { notiz: `w${Math.floor(rnd() * 4)}` }, { gefuehl: 1 + Math.floor(rnd() * 5) }, { name: wahl(["A", "B", "C"]) }]));
  } else if (op < 0.6) {
    const tbl = wahl(["workouts", "saetze", "workout_uebungen", "plan_einheiten"] as const);
    const l = lebend(tbl);
    if (l.length) (rnd() < 0.7 ? s.loesche : s.stelleWiederHer).call(s, tbl, wahl(l).id);
  } else if (op < 0.68) {
    const plan = lebend("plaene");
    if (plan.length === 0 || rnd() < 0.2) s.einfuegen("plaene", { name: `Plan ${Math.floor(rnd() * 99)}` });
    else s.einfuegen("plan_einheiten", { plan_id: wahl(plan).id, name: `E${Math.floor(rnd() * 99)}`, position: s.positionAmEnde("plan_einheiten") });
  } else if (op < 0.78) {
    // Umordnen (Fractional-Index)
    const liste = s.nachPosition("plan_einheiten");
    if (liste.length > 1) {
      const bewege = wahl(liste);
      const rest = liste.filter((z) => z.id !== bewege.id);
      s.aendere("plan_einheiten", bewege.id, { position: positionFuerIndex(rest, Math.floor(rnd() * (rest.length + 1))) });
    }
  } else if (op < 0.88) {
    // Deterministische IDs: gleiche Zeile auf mehreren Geräten
    const tag = wahl(TAGE);
    s.setze("fasten_tage", detId.fastenTag(tag), wahl([{ datum: tag, geschafft: rnd() < 0.5 }, { datum: tag, kcal: Math.floor(rnd() * 600) }, { datum: tag, notiz: `x${Math.floor(rnd() * 3)}` }]));
  } else if (op < 0.95) {
    const k = wahl(["wochenziel", "einheit", "theme"] as const);
    const w: Json = k === "wochenziel" ? 1 + Math.floor(rnd() * 7) : k === "einheit" ? wahl(["kg", "lb"]) : wahl(["system", "hell", "dunkel"]);
    s.setze("settings", k, { wert: w });
  } else {
    const id = s.einfuegen("koerperwerte", { datum: wahl(TAGE), gewicht_kg: 70 + Math.floor(rnd() * 200) / 10 });
    if (rnd() < 0.3) s.loesche("koerperwerte", id);
  }
}

function lauf(seed: number, ops: number): { zeilen: number; mehrgeraet: number; fehlgeschlagen: number; ops: number } {
  let fehlgeschlagen = 0;
  const rnd = zufall(seed);
  const basis = Date.now();
  const reps = ["a", "b", "c"].map((n, i) => neuesReplikat(n, basis, (i - 1) * 3 * 3600_000 + Math.floor(rnd() * 1000)));
  const server = new Server(() => basis + 600_000_000 / 1000);
  for (let i = 0; i < ops; i++) {
    const r = reps[Math.floor(rnd() * 3)]!;
    if (rnd() < 0.7) r.uhr.ms += Math.floor(rnd() * 50) * (rnd() < 0.3 ? 0 : 1);
    if (rnd() < 0.03) r.uhr.ms -= Math.floor(rnd() * 5000); // Uhr springt zurück
    const x = rnd();
    if (x < 0.78) {
      try {
        zufallsOperation(r, rnd);
      } catch (e) {
        if (!(e instanceof Error) || e.name !== "ValidierungsFehler") throw e;
        fehlgeschlagen++;
      }
    } else if (x < 0.93) sync(r, server, rnd() < 0.2, 1 + Math.floor(rnd() * 20));
    // sonst: Netz weg (nichts)
  }
  // Abschluss: alle Replikate synchronisieren bis nichts mehr aussteht
  for (let runde = 0; runde < 4; runde++) for (const r of reps) sync(r, server);
  for (const r of reps) expect(r.store.oplogLaenge).toBe(0);
  const s0 = canonical(reps[0]!.store.snapshot());
  expect(canonical(reps[1]!.store.snapshot())).toBe(s0);
  expect(canonical(reps[2]!.store.snapshot())).toBe(s0);
  expect(canonical(server.snapshot())).toBe(s0);
  expect(server.abgelehnt).toBe(0);
  // Idempotenz: erneutes vollständiges Senden/Empfangen ändert nichts
  for (const r of reps) {
    const rows = r.store.exportiere();
    const e = r.store.wendeRemoteAn(rows.map(rowToChange));
    expect(e.angewendet).toBe(0);
    expect(canonical(r.store.snapshot())).toBe(s0);
  }
  const mehrgeraet = [...server.rows.values()].filter((r) => new Set(Object.values(r.hlc).map((h) => h.slice(18))).size > 1).length;
  return { zeilen: server.rows.size, mehrgeraet, fehlgeschlagen, ops };
}

describe("Konvergenz (3 Replikate, Server-Simulation)", () => {
  it("300 Zufallsläufe à 160 Operationen konvergieren zum identischen Endstand", () => {
    let zeilen = 0;
    let mehrgeraet = 0;
    let fehl = 0;
    let ops = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = lauf(seed, 160);
      zeilen += r.zeilen;
      mehrgeraet += r.mehrgeraet;
      fehl += r.fehlgeschlagen;
      ops += r.ops;
    }
    // Der Test ist nur aussagekräftig, wenn wirklich Zeilen entstehen und mehrere Geräte dieselben Zeilen ändern.
    expect(zeilen).toBeGreaterThan(300 * 15);
    expect(mehrgeraet).toBeGreaterThan(300 * 3);
    expect(fehl).toBeLessThan(ops / 10);
  });
  it("ein langer Lauf (3000 Operationen)", () => {
    lauf(98765, 3000);
  });
  it("Reihenfolge-Unabhängigkeit und Duplikate: gleiche Änderungsmenge in beliebiger Reihenfolge → gleicher Stand", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rnd = zufall(seed * 7919);
      const basis = Date.now();
      const reps = ["a", "b", "c"].map((n, i) => neuesReplikat(n, basis, i * 1000));
      for (let i = 0; i < 80; i++) {
        const r = reps[Math.floor(rnd() * 3)]!;
        r.uhr.ms += Math.floor(rnd() * 20);
        try {
          zufallsOperation(r, rnd);
        } catch (e) {
          if (!(e instanceof Error) || e.name !== "ValidierungsFehler") throw e;
        }
      }
      const alle = reps.flatMap((r) => wire(r.store.ausstehendeAenderungen().changes));
      // Ohne Austausch: jedes Replikat hat nur seine eigenen Änderungen. Nun in verschiedenen Reihenfolgen mischen.
      const stande = [0, 1, 2, 3].map((k) => {
        const frisch = Store.erzeuge({ geraetId: `frisch${k}`, jetzt: () => basis + 10_000_000 });
        const liste = [...alle, ...alle.filter(() => rnd() < 0.3)];
        for (let i = liste.length - 1; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1));
          [liste[i], liste[j]] = [liste[j]!, liste[i]!];
        }
        // in zufälligen Häppchen anwenden
        for (let i = 0; i < liste.length; ) {
          const n = 1 + Math.floor(rnd() * 12);
          expect(frisch.wendeRemoteAn(liste.slice(i, i + n)).abgelehnt).toEqual([]);
          i += n;
        }
        return canonical(frisch.snapshot());
      });
      expect(stande[1]).toBe(stande[0]);
      expect(stande[2]).toBe(stande[0]);
      expect(stande[3]).toBe(stande[0]);
    }
  });
  it("Server und Client lehnen HLCs > 24 h in der Zukunft ab (Uhr-Schutz); Rest wird angewendet", () => {
    const basis = Date.now();
    const a = neuesReplikat("a", basis, 0);
    const kaputt = neuesReplikat("kaputt", basis, 48 * 3600_000); // Uhr 2 Tage vor
    kaputt.store.einfuegen("workouts", { gestartet_am: 1, datum: "2027-01-01", zeitzone: "Europe/Berlin", status: "aktiv" });
    const gesendet = wire(kaputt.store.ausstehendeAenderungen().changes);
    const server = new Server(() => basis);
    sync(kaputt, server);
    expect(server.abgelehnt).toBe(1);
    expect(server.rows.size).toBe(0);
    expect(a.store.wendeRemoteAn(gesendet).abgelehnt).toHaveLength(1);
  });
});
