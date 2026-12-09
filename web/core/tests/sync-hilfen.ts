/** Hilfen für die Sync-Tests: lokaler Python-Server (echt, als Kindprozess), Replikate, skriptierter Transport. */
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "../src/store/store.ts";
import { SyncClient } from "../src/sync/client.ts";
import type { SyncClientOptionen } from "../src/sync/client.ts";
import { HttpTransport } from "../src/sync/transport.ts";
import type { Transport, TransportAntwort } from "../src/sync/transport.ts";
import { kvImSpeicher } from "../src/sync/zustand.ts";
import type { Migration } from "../src/migrations/index.ts";

const HIER = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HIER, "..", "..", "..");
export const VERTRAG = join(REPO, "schema", "vertrag");

/** Simulierte Ingress-Header (der Supervisor setzt sie in echt). */
export const ADMIN_HEADER: Record<string, string> = { "X-Remote-User-Id": "u-test", "X-Remote-User-Name": "tester", "X-Remote-User-Groups": "system-admin" };

export interface LaufenderServer {
  port: number;
  devicePort: number;
  basis: string;
  deviceBasis: string;
  tmp: string;
  stoppe(): Promise<void>;
}

async function freierPort(): Promise<number> {
  return await new Promise<number>((ok, fehl) => {
    const s = createServer();
    s.on("error", fehl);
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => ok(p));
    });
  });
}

/** Startet addon/server.py lokal (Entwicklungsmodus: Ingress-Header werden von localhost geglaubt) + Geräteport. */
export async function starteServer(extraEnv: Record<string, string> = {}): Promise<LaufenderServer> {
  const port = await freierPort();
  const devicePort = await freierPort();
  const tmp = mkdtempSync(join(tmpdir(), "fitness-sync-"));
  const env = {
    ...process.env,
    FITNESS_PORT: String(port),
    FITNESS_DEVICE_PORT: String(devicePort),
    FITNESS_HOST: "127.0.0.1",
    FITNESS_REQUIRE_INGRESS: "0",
    FITNESS_DEV: "1",
    FITNESS_DB: join(tmp, "fitness_v1.db"),
    FITNESS_TABLES: join(REPO, "schema", "tables.json"),
    FITNESS_OPTIONS: "",
    FITNESS_BESITZER: "",
    FITNESS_RATE_PRO_MINUTE: "100000",
    ...extraEnv,
  };
  const kind: ChildProcess = spawn(process.env["FITNESS_PYTHON"] ?? "python3", ["-I", join(REPO, "addon", "server.py")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let ausgabe = "";
  kind.stdout?.on("data", (d: unknown) => void (ausgabe += String(d)));
  kind.stderr?.on("data", (d: unknown) => void (ausgabe += String(d)));
  kind.unref();
  (kind.stdout as unknown as { unref?: () => void } | null)?.unref?.();
  (kind.stderr as unknown as { unref?: () => void } | null)?.unref?.();
  process.once("exit", () => void kind.kill("SIGKILL"));
  const basis = `http://127.0.0.1:${port}`;
  const start = Date.now();
  for (;;) {
    if (kind.exitCode !== null) throw new Error("Server beendet: " + ausgabe);
    try {
      const r = await fetch(basis + "/api/v1/info", { headers: ADMIN_HEADER });
      if (r.status === 200) break;
    } catch {
      // noch nicht bereit
    }
    if (Date.now() - start > 15_000) {
      kind.kill();
      throw new Error("Server startet nicht: " + ausgabe);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return {
    port,
    devicePort,
    basis,
    deviceBasis: `http://127.0.0.1:${devicePort}`,
    tmp,
    stoppe: async () => {
      kind.kill("SIGTERM");
      await new Promise<void>((r) => {
        if (kind.exitCode !== null) return r();
        kind.once("exit", () => r());
        setTimeout(r, 2000);
      });
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}

export interface Replikat {
  name: string;
  store: Store;
  client: SyncClient;
  kv: ReturnType<typeof kvImSpeicher>;
  /** Uhrabweichung in ms gegenüber der Serverzeit. */
  skew: { ms: number };
  offline: { an: boolean };
  /** Zähler für verhinderte Verbindungen. */
  geblockt: { n: number };
  jetzt: () => number;
}

export interface ReplikatOptionen {
  skewMs?: number;
  transport?: (offline: { an: boolean }, geblockt: { n: number }) => Transport;
  migrationen?: readonly Migration[];
  userSchema?: number;
  plattform?: "android" | "web";
  seitenGroesse?: number;
  kv?: ReturnType<typeof kvImSpeicher>;
  store?: Store;
  clientOpt?: Partial<SyncClientOptionen>;
}

export function neuesReplikat(srv: LaufenderServer, name: string, o: ReplikatOptionen = {}): Replikat {
  const skew = { ms: o.skewMs ?? 0 };
  const offline = { an: false };
  const geblockt = { n: 0 };
  const jetzt = (): number => Date.now() + skew.ms;
  const store = o.store ?? Store.erzeuge({ geraetId: name, jetzt, ...(o.userSchema ? { userSchema: o.userSchema } : {}) });
  const echt = new HttpTransport({ basis: srv.basis, kopfzeilen: () => ADMIN_HEADER, timeoutMs: 10_000 });
  const transport: Transport = o.transport
    ? o.transport(offline, geblockt)
    : {
        anfrage: (m, p, b) => {
          if (offline.an) {
            geblockt.n++;
            return Promise.reject(new Error("offline"));
          }
          return echt.anfrage(m, p, b);
        },
      };
  const kv = o.kv ?? kvImSpeicher();
  const client = new SyncClient({
    store, transport, kv, jetzt,
    geraet: { id: name, name: `Gerät ${name}`, plattform: o.plattform ?? "android", appVersion: "1.0.0-test" },
    ...(o.migrationen ? { migrationen: o.migrationen } : {}),
    ...(o.seitenGroesse ? { seitenGroesse: o.seitenGroesse } : {}),
    warte: () => Promise.resolve(),
    ...o.clientOpt,
  });
  return { name, store, client, kv, skew, offline, geblockt, jetzt };
}

export interface Skript {
  methode: "GET" | "POST";
  pfad: string;
  request?: unknown;
  status: number;
  antwort: unknown;
  retryNachS?: number;
}

/** Spielt festgelegte Antworten ab und prüft Methode/Pfad/Body jeder Anfrage. */
export class SkriptTransport implements Transport {
  readonly protokoll: { methode: string; pfad: string; body: unknown }[] = [];
  private i = 0;
  private readonly schritte: Skript[];
  private readonly pruefeBody: ((erwartet: unknown, ist: unknown, nr: number) => void) | undefined;
  constructor(schritte: Skript[], pruefeBody?: (erwartet: unknown, ist: unknown, nr: number) => void) {
    this.schritte = schritte;
    this.pruefeBody = pruefeBody;
  }
  get verbraucht(): boolean {
    return this.i >= this.schritte.length;
  }
  get naechster(): number {
    return this.i;
  }
  anfrage(methode: "GET" | "POST", pfad: string, body?: unknown): Promise<TransportAntwort> {
    this.protokoll.push({ methode, pfad, body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)) });
    const s = this.schritte[this.i++];
    if (!s) return Promise.reject(new Error(`Unerwartete Anfrage ${methode} ${pfad}`));
    if (s.methode !== methode || s.pfad !== pfad) return Promise.reject(new Error(`Erwartet ${s.methode} ${s.pfad}, bekommen ${methode} ${pfad}`));
    if (s.request !== undefined) this.pruefeBody?.(s.request, body, this.i - 1);
    return Promise.resolve({ status: s.status, json: JSON.parse(JSON.stringify(s.antwort)) as unknown, ...(s.retryNachS !== undefined ? { retryNachS: s.retryNachS } : {}) });
  }
}

/** Alle Zeilen (ohne `geraete`) als vergleichbare Struktur. */
export function zeilenOhneGeraete(store: Store): { tbl: string; id: string; data: Record<string, unknown>; hlc: Record<string, string> }[] {
  return store.snapshot().filter((r) => r.tbl !== "geraete");
}
