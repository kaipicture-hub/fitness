/**
 * Transport-Schnittstelle des Sync-Clients (sync.md §1). Beide Zugänge sprechen dieselbe API und sind austauschbar:
 *  - A: HA-Login + Ingress. Native Hülle: Tokens/Ingress-Session bleiben in Kotlin, TS sieht nur `Plattform.netz`
 *       (strukturell ein `Transport`). Web-Oberfläche im Add-on: `erzeugeIngressTransport` mit relativer Basis; das
 *       Browser-Cookie `ingress_session` hängt der Browser selbst an.
 *  - B: eigener Add-on-Port mit Geräteschlüssel (`erzeugeGeraeteschluesselTransport`).
 * `FallbackTransport` probiert bei Netz-/Auth-Fehlern den zweiten Zugang. Schlüssel und Tokens landen nie in Fehlermeldungen.
 */
import type { NetzAnschluss } from "../adapter/ports.ts";

export interface TransportAntwort {
  status: number;
  json: unknown;
  /** Aus dem Header Retry-After (Sekunden), falls vorhanden. */
  retryNachS?: number;
}

export interface Transport {
  anfrage(methode: "GET" | "POST", pfad: string, body?: unknown): Promise<TransportAntwort>;
}

/** Jeder `NetzAnschluss` (Plattform) ist ein Transport. */
export function alsTransport(netz: NetzAnschluss): Transport {
  return netz;
}

export class TransportFehler extends Error {
  readonly art: "netz" | "zeitueberschreitung" | "abgebrochen";
  constructor(art: TransportFehler["art"], meldung: string) {
    super(meldung);
    this.name = "TransportFehler";
    this.art = art;
  }
}

export interface HttpTransportOptionen {
  /** Ohne abschließenden Schrägstrich, z. B. `https://ha.example/api/hassio_ingress/<token>` oder `http://nuc:8100`. */
  basis: string;
  /** Zusätzliche Kopfzeilen je Anfrage (z. B. Authorization). Werden nie geloggt. */
  kopfzeilen?: () => Record<string, string> | Promise<Record<string, string>>;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  credentials?: RequestCredentials;
}

export class HttpTransport implements Transport {
  private readonly o: HttpTransportOptionen;

  constructor(o: HttpTransportOptionen) {
    this.o = o;
  }

  async anfrage(methode: "GET" | "POST", pfad: string, body?: unknown): Promise<TransportAntwort> {
    const f = this.o.fetchFn ?? fetch;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.o.timeoutMs ?? 20_000);
    try {
      const extra = this.o.kopfzeilen ? await this.o.kopfzeilen() : {};
      const kopf: Record<string, string> = { Accept: "application/json", ...extra };
      const init: RequestInit = { method: methode, headers: kopf, signal: ctrl.signal, credentials: this.o.credentials ?? "same-origin", cache: "no-store" };
      if (body !== undefined) {
        kopf["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
      const r = await f(this.o.basis.replace(/\/+$/, "") + pfad, init);
      let json: unknown = null;
      try {
        json = await r.json();
      } catch {
        json = null;
      }
      const ra = Number(r.headers.get("retry-after"));
      return { status: r.status, json, ...(Number.isFinite(ra) && ra > 0 ? { retryNachS: ra } : {}) };
    } catch (e) {
      // Bewusst nur der Fehlertyp: Fehlermeldungen von fetch können URLs enthalten.
      if (ctrl.signal.aborted) throw new TransportFehler("zeitueberschreitung", "Zeitüberschreitung");
      throw new TransportFehler("netz", `Netzwerkfehler (${e instanceof Error ? e.name : "unbekannt"})`);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Web-Oberfläche im Add-on: Basis = Verzeichnis der aktuellen Seite (hinter Ingress `/api/hassio_ingress/<token>/`). */
export function ingressBasisAus(seitenUrl: string): string {
  const ohne = seitenUrl.split("#")[0]!.split("?")[0]!;
  return ohne.slice(0, ohne.lastIndexOf("/") + 1).replace(/\/+$/, "");
}

export function erzeugeIngressTransport(o: { basis: string; kopfzeilen?: HttpTransportOptionen["kopfzeilen"]; fetchFn?: typeof fetch; timeoutMs?: number }): Transport {
  return new HttpTransport({ ...o, credentials: "same-origin" });
}

export function erzeugeGeraeteschluesselTransport(o: { basis: string; schluessel: string; fetchFn?: typeof fetch; timeoutMs?: number }): Transport {
  const schluessel = o.schluessel;
  const { schluessel: _ignoriert, ...rest } = o;
  void _ignoriert;
  return new HttpTransport({ ...rest, credentials: "omit", kopfzeilen: () => ({ Authorization: `Bearer ${schluessel}` }) });
}

const STATUS_FALLBACK = new Set([401, 403, 404, 502, 503, 504]);

/**
 * Probiert zuerst den bevorzugten Zugang; bei Netzfehler oder Status 401/403/404/502–504 den zweiten. Der zuletzt
 * funktionierende Zugang wird `merkenMs` lang bevorzugt, damit nicht jede Anfrage doppelt läuft. Alle API-Aufrufe sind
 * idempotent (Sync = Feld-LWW), doppeltes Senden ist unkritisch.
 */
export class FallbackTransport implements Transport {
  private readonly zugaenge: [Transport, Transport];
  private erster = 0;
  private bisMs = 0;
  private readonly jetzt: () => number;
  private readonly merkenMs: number;

  constructor(primaer: Transport, ausweich: Transport, o: { jetzt?: () => number; merkenMs?: number } = {}) {
    this.zugaenge = [primaer, ausweich];
    this.jetzt = o.jetzt ?? Date.now;
    this.merkenMs = o.merkenMs ?? 10 * 60_000;
  }

  get bevorzugt(): 0 | 1 {
    return this.jetzt() < this.bisMs ? (this.erster as 0 | 1) : 0;
  }

  async anfrage(methode: "GET" | "POST", pfad: string, body?: unknown): Promise<TransportAntwort> {
    const start = this.bevorzugt;
    const reihenfolge: (0 | 1)[] = start === 0 ? [0, 1] : [1, 0];
    let letzte: TransportAntwort | undefined;
    let letzterFehler: unknown;
    for (const idx of reihenfolge) {
      try {
        const a = await this.zugaenge[idx].anfrage(methode, pfad, body);
        if (!STATUS_FALLBACK.has(a.status)) {
          if (idx !== 0) {
            this.erster = idx;
            this.bisMs = this.jetzt() + this.merkenMs;
          } else this.bisMs = 0;
          return a;
        }
        letzte = a;
      } catch (e) {
        letzterFehler = e;
      }
    }
    if (letzte) return letzte;
    throw letzterFehler instanceof Error ? letzterFehler : new TransportFehler("netz", "Kein Zugang erreichbar");
  }
}
