// Vertrag der Android-Brücke: TS-Seite gegen schema/vertrag/bruecke.json und gegen die Methodenliste der Kotlin-Seite.
// Läuft unter Vitest (CI) und mit `node --experimental-strip-types --test` (harness.ts; @fitness/core braucht dann einen Resolver).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "../../core/tests/harness.ts";
import { createAndroidAdapter, createBruecke, createAndroidPersistenz, createAndroidNetz, createAndroidHuelle, blobZuBase64 } from "../../platform/src/index.ts";
import type { Aufruf, BridgeObject } from "../../platform/src/index.ts";

const lies = (rel: string): string => readFileSync(new URL(rel, import.meta.url), "utf8");

/** Wartet auf die Ablehnung eines Promise und liefert den Fehler (die gemeinsame Test-Hülle kennt kein `rejects`). */
async function fehlerVon(p: Promise<unknown>): Promise<Error> {
  try {
    await p;
  } catch (e) {
    return e as Error;
  }
  throw new Error("Es wurde ein Fehler erwartet");
}

interface Fall {
  name: string;
  anfrage: string;
  antwort: string;
}

/** Fake-Brücke: antwortet je Methode mit `behandle`; Ereignisse lassen sich einspeisen. */
function fakeBruecke(behandle: (method: string, params: unknown) => unknown): BridgeObject & { gesendet: string[]; ereignis(e: unknown): void } {
  const b = {
    gesendet: [] as string[],
    onmessage: null as ((e: { data: string }) => void) | null,
    postMessage(m: string) {
      b.gesendet.push(m);
      const { id, method, params } = JSON.parse(m) as { id: number; method: string; params: unknown };
      queueMicrotask(() => {
        try {
          const result = behandle(method, params);
          b.onmessage?.({ data: JSON.stringify({ id, result }) });
        } catch (e) {
          b.onmessage?.({ data: JSON.stringify({ id, error: (e as Error).message }) });
        }
      });
    },
    ereignis(e: unknown) {
      b.onmessage?.({ data: JSON.stringify(e) });
    },
  };
  return b;
}

describe("Brücke: Vertragsdatei", () => {
  const v = JSON.parse(lies("../../../schema/vertrag/bruecke.json")) as { huellenVersion: string; faelle: Fall[] };

  it("TS sendet das vereinbarte Format und liest die vereinbarten Antworten (Fälle mit gültiger Anfrage)", async () => {
    let geprueft = 0;
    for (const f of v.faelle) {
      if (!f.anfrage.startsWith("{")) continue; // „kein JSON“ kann die TS-Seite nicht erzeugen (nur Kotlin-Test)
      const anfrage = JSON.parse(f.anfrage) as { id?: unknown; method?: string };
      const antwort = JSON.parse(f.antwort) as { id: number; result?: unknown; error?: string };
      if (typeof anfrage.id !== "number" || antwort.id === 0 || !/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)?$/.test(anfrage.method ?? "")) continue;
      let gesendet = "";
      const bridge: BridgeObject = {
        onmessage: null,
        postMessage(m) {
          gesendet = m;
          const { id } = JSON.parse(m) as { id: number };
          queueMicrotask(() => bridge.onmessage?.({ data: JSON.stringify({ ...antwort, id }) }));
        },
      };
      const { roh } = createBruecke(bridge);
      const p = roh(anfrage.method as string);
      if (antwort.error !== undefined) expect((await fehlerVon(p)).message).toBe(antwort.error);
      else expect(await p).toBe(antwort.result);
      const s = JSON.parse(gesendet) as { id: number; method: string; params: unknown };
      expect(s.method).toBe(anfrage.method);
      expect(s.params).toEqual({});
      geprueft++;
    }
    expect(geprueft).toBeGreaterThan(1);
  });

  it("Ping über den Adapter liefert die Hüllenversion", async () => {
    const bridge = fakeBruecke((m) => (m === "ping" ? `android ${v.huellenVersion}` : null));
    expect(await createAndroidAdapter(bridge).ping()).toBe("android 1.2.3");
  });
});

describe("Brücke: Methodenliste Kotlin = TypeScript", () => {
  it("jede in Kotlin registrierte Methode steht in bruecke-typen.ts und umgekehrt", () => {
    const kt = lies("../../../android/app/src/main/kotlin/de/kaipicture/fitness/BrueckenMethoden.kt");
    const ts = lies("../../platform/src/bruecke-typen.ts");
    const kotlin = new Set<string>(["ping"]);
    for (const m of kt.matchAll(/registriere(?:Async)?\("([A-Za-z.]+)"/g)) kotlin.add(m[1] as string);
    const block = ts.slice(ts.indexOf("export interface BrueckenMethoden"), ts.indexOf("export interface BrueckenEreignisse"));
    const typen = new Set<string>();
    for (const m of block.matchAll(/^\s+"?([A-Za-z.]+)"?: M</gm)) typen.add(m[1] as string);
    expect([...kotlin].sort()).toEqual([...typen].sort());
    expect(kotlin.size).toBeGreaterThan(35);
  });

  it("jedes in Kotlin gemeldete Ereignis ist typisiert", () => {
    const quellen = ["BrueckenMethoden.kt", "HaLogin.kt", "SyncWorker.kt", "Timer.kt", "MainActivity.kt"].map((d) => lies(`../../../android/app/src/main/kotlin/de/kaipicture/fitness/${d}`)).join("\n");
    const ts = lies("../../platform/src/bruecke-typen.ts");
    const typisiert = new Set<string>();
    for (const m of ts.slice(ts.indexOf("export interface BrueckenEreignisse")).matchAll(/^\s+"([a-z.]+)":/gm)) typisiert.add(m[1] as string);
    const gemeldet = new Set<string>();
    for (const m of quellen.matchAll(/Ereignisse\.melde\("([a-z.]+)"/g)) gemeldet.add(m[1] as string);
    expect([...gemeldet].sort()).toEqual([...typisiert].sort());
  });
});

describe("Brücke: Verhalten", () => {
  it("Ereignisse gehen an Hörer, Fehler eines Hörers und kaputte Nachrichten stören nichts", async () => {
    const bridge = fakeBruecke(() => "x");
    const { beiEreignis, roh } = createBruecke(bridge);
    const erhalten: unknown[] = [];
    beiEreignis("timer.ende", () => {
      throw new Error("Hörerfehler");
    });
    const weg = beiEreignis("timer.ende", (d) => erhalten.push(d));
    bridge.onmessage?.({ data: "kein json" });
    bridge.onmessage?.({ data: "null" });
    bridge.ereignis({ event: "timer.ende", data: { ts: 5 } });
    expect(erhalten).toEqual([{ ts: 5 }]);
    weg();
    bridge.ereignis({ event: "timer.ende", data: { ts: 6 } });
    expect(erhalten).toHaveLength(1);
    expect(await roh("ping")).toBe("x");
  });

  it("Zeitüberschreitung und Senden-Fehler werden zu Ausnahmen", async () => {
    const stumm: BridgeObject = { onmessage: null, postMessage() { /* antwortet nie */ } };
    expect((await fehlerVon(createBruecke(stumm, 10).roh("ping"))).message).toContain("Zeitüberschreitung");
    const kaputt: BridgeObject = { onmessage: null, postMessage() { throw new Error("weg"); } };
    expect((await fehlerVon(createBruecke(kaputt, 10).roh("ping"))).message).toBe("weg");
  });

  it("Persistenz: laden() setzt Seiten zusammen, commit/cache gehen als Einzelaufrufe", async () => {
    const aufrufe: string[] = [];
    const bridge = fakeBruecke((m, p) => {
      aufrufe.push(m);
      const q = p as { art?: string; nach?: number };
      if (m === "persistenz.seite") {
        if (q.art === "rows") return q.nach === 0 ? { items: [{ tbl: "a", id: "1" }, { tbl: "a", id: "2" }], weiter: 2 } : { items: [{ tbl: "a", id: "3" }], weiter: null };
        if (q.art === "oplog") return { items: [{ seq: 1, change: { tbl: "a", id: "1", f: {} }, erstellt: 1 }], weiter: null };
        return { items: [], weiter: null };
      }
      if (m === "persistenz.kv") return { hlc: "h" };
      if (m === "persistenz.cacheLesen") return null;
      return null;
    });
    const { aufruf } = createBruecke(bridge);
    const pers = createAndroidPersistenz(aufruf, 2);
    const z = await pers.laden();
    expect(z.rows.map((r) => r.id)).toEqual(["1", "2", "3"]);
    expect(z.oplog).toHaveLength(1);
    expect(z.kv).toEqual({ hlc: "h" });
    await pers.commit({ rows: [], oplogNeu: [], kv: { a: "b" } });
    expect(await pers.cacheLesen("k")).toBeUndefined();
    await pers.cacheLeeren();
    expect(aufrufe).toContain("persistenz.commit");
    expect(JSON.parse(bridge.gesendet.at(-1) as string)).toEqual({ id: bridge.gesendet.length, method: "persistenz.cacheLeeren", params: {} });
  });

  it("Persistenz: ein Seitenzähler, der nicht vorwärts läuft, bricht ab (keine Endlosschleife)", async () => {
    const { aufruf } = createBruecke(fakeBruecke(() => ({ items: [], weiter: 0 })));
    expect((await fehlerVon(createAndroidPersistenz(aufruf).laden())).message).toContain("Seitenzähler");
  });

  it("Netz: Status/JSON/Retry-After kommen durch, Fehler werden TransportFehler ohne Meldungstext der Hülle", async () => {
    const bridge = fakeBruecke((m, p) => {
      if ((p as { pfad: string }).pfad === "/api/v1/info") return { status: 429, json: { code: "rate" }, retryNachS: 7 };
      throw new Error("https://geheim.example/pfad nicht erreichbar");
    });
    const netz = createAndroidNetz(createBruecke(bridge).aufruf);
    expect(await netz.anfrage("GET", "/api/v1/info")).toEqual({ status: 429, json: { code: "rate" }, retryNachS: 7 });
    try {
      await netz.anfrage("POST", "/api/v1/sync", { a: 1 });
      expect("kein Fehler").toBe("Fehler erwartet");
    } catch (e) {
      expect((e as Error).name).toBe("TransportFehler");
      expect((e as Error).message).not.toContain("geheim");
    }
  });

  it("Foto: Blob ↔ Base64 und Aufrufe", async () => {
    const gesehen: string[] = [];
    const bridge = fakeBruecke((m, p) => {
      gesehen.push(m);
      if (m === "foto.speichere") return { ref: `foto-${(p as { base64: string }).base64.length}` };
      if (m === "foto.lade") return { base64: btoa("JPEG") };
      return null;
    });
    const b = createBruecke(bridge); // genau eine Brücke je Objekt (sie belegt `onmessage`)
    const huelle = createAndroidHuelle(b.aufruf, b.beiEreignis);
    const b64 = await blobZuBase64(new Blob([new Uint8Array([1, 2, 3, 250])]));
    expect(b64).toBe(btoa(String.fromCharCode(1, 2, 3, 250)));
    expect(await huelle.foto.speichere(new Blob([new Uint8Array([1, 2, 3])]))).toBe("foto-4");
    const geladen = await huelle.foto.lade("foto-x");
    expect(geladen?.size).toBe(4);
    expect(await huelle.foto.waehle()).toBeNull();
    expect(gesehen).toContain("foto.waehle");
  });
});

// Typprobe zur Compile-Zeit: falsche Parameter dürfen nicht kompilieren (tsc prüft diese Zeilen, Laufzeit unbeteiligt).
export function typprobe(aufruf: Aufruf): void {
  void aufruf("ping");
  void aufruf("sprich", { text: "x" });
  // @ts-expect-error – Parameter fehlen
  void aufruf("sprich");
  // @ts-expect-error – unbekannte Methode
  void aufruf("rm", {});
}
