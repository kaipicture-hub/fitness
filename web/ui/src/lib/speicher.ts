// Dauerhafter Speicher des Stores im Browser/Add-on: IndexedDB (platform/web-persistenz.ts). Die frühere localStorage-Ablage
// darunter bleibt nur als Ausweichweg für Browser ohne nutzbare IndexedDB (dann gilt deren Größengrenze).
import { LOKALE_SICHERUNGEN_MAX, type CommitBatch, type GespeicherterZustand, type InboxEintrag, type OplogEintrag, type PersistenceAdapter, type Row } from "@fitness/core";
import { LS_ALT as ALT_SCHLUESSEL, LS_CACHE as CACHE_PRAEFIX, LS_MERKER, LS_PRAEFIX as P, oeffneWebPersistenz } from "@fitness/platform";

/**
 * IndexedDB (mit Übernahme aus localStorage). Ist IndexedDB nicht nutzbar und wurde sie noch nie verwendet, bleibt es bei
 * localStorage. Wurde sie schon verwendet, wirft die Funktion: lieber das Banner als ein zweiter, leerer Datenbestand.
 */
export async function oeffneWebSpeicher(): Promise<PersistenceAdapter> {
  let adapter: PersistenceAdapter;
  try {
    adapter = await oeffneWebPersistenz();
  } catch (e) {
    if (localStorage.getItem(LS_MERKER)) throw e;
    return createWebSpeicher();
  }
  // Schutz vor Räumung durch den Browser anfragen (ohne zu warten; Ablehnung ändert nichts am Speichern)
  void navigator.storage?.persist?.().catch(() => false);
  return adapter;
}

const ZEILEN_SHARDS = 64; // Zeilen nach Hash von Tabelle/ID verteilt: ein Commit schreibt nur die berührten Shards (UX Nr. 5: kein Vollschreiben bei 31 000 Sätzen)
const OPLOG_BLOCK = 128; // Oplog in Blöcken zu je 128 Sequenznummern
const SICH = `${P}sich.`; // lokale Sicherungen vor einem Rücksprung (wie IndexedDB-Ablage `sicherungen`)

const shardVon = (tbl: string, id: string): number => {
  let hsh = 5381;
  const k = `${tbl}\u0000${id}`;
  for (let i = 0; i < k.length; i++) hsh = ((hsh << 5) + hsh + k.charCodeAt(i)) | 0;
  return Math.abs(hsh) % ZEILEN_SHARDS;
};
const lies = <T>(k: string, standard: T): T => {
  try {
    const roh = localStorage.getItem(k);
    return roh ? (JSON.parse(roh) as T) : standard;
  } catch {
    return standard; // beschädigt oder gesperrt: leer starten statt abstürzen
  }
};

/**
 * Persistenz in localStorage, synchron geschrieben (ein Prozess-Kill nach „Satz fertig“ verliert nichts). Zeilen und Oplog sind
 * in Shards/Blöcke geteilt; ein Commit schreibt nur, was er berührt. Schreibfehler (Speicher voll) werfen weiter – der Store
 * meldet sie über `beiPersistenzFehler`, die UI zeigt ein dauerhaftes Banner.
 */
export function createWebSpeicher(): PersistenceAdapter {
  const shards: Map<string, Row>[] = Array.from({ length: ZEILEN_SHARDS }, () => new Map());
  const op = new Map<number, OplogEintrag[]>();
  let inbox: InboxEintrag[] = [];
  let kv: Record<string, string> = {};
  const schmutzig = new Set<string>(); // Schlüssel, die noch geschrieben werden müssen (bleiben nach einem Fehler erhalten)

  // Laden (und einmalige Übernahme der alten Ablage)
  const alt = lies<Partial<GespeicherterZustand> | null>(ALT_SCHLUESSEL, null);
  if (alt && !localStorage.getItem(`${P}kv`)) {
    for (const r of alt.rows ?? []) shards[shardVon(r.tbl, r.id)]!.set(`${r.tbl}\u0000${r.id}`, r);
    for (const e of alt.oplog ?? []) { const k = Math.floor(e.seq / OPLOG_BLOCK); (op.get(k) ?? op.set(k, []).get(k)!).push(e); }
    inbox = alt.inbox ?? [];
    kv = (alt.kv ?? {}) as Record<string, string>;
    for (let i = 0; i < ZEILEN_SHARDS; i++) schmutzig.add(`${P}z.${i}`);
    for (const k of op.keys()) schmutzig.add(`${P}o.${k}`);
    schmutzig.add(`${P}kv`); schmutzig.add(`${P}inbox`);
  } else {
    for (let i = 0; i < ZEILEN_SHARDS; i++) for (const r of lies<Row[]>(`${P}z.${i}`, [])) shards[i]!.set(`${r.tbl}\u0000${r.id}`, r);
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(`${P}o.`)) op.set(Number(key.slice(P.length + 2)), lies<OplogEintrag[]>(key, []));
    } catch { /* gesperrt */ }
    inbox = lies<InboxEintrag[]>(`${P}inbox`, []);
    kv = lies<Record<string, string>>(`${P}kv`, {});
  }

  const schreibeSchmutzige = (): void => {
    for (const key of [...schmutzig]) {
      if (key.startsWith(`${P}z.`)) {
        localStorage.setItem(key, JSON.stringify([...shards[Number(key.slice(P.length + 2))]!.values()]));
      } else if (key.startsWith(`${P}o.`)) {
        const liste = op.get(Number(key.slice(P.length + 2)));
        if (liste && liste.length) localStorage.setItem(key, JSON.stringify(liste));
        else localStorage.removeItem(key);
      } else if (key === `${P}kv`) localStorage.setItem(key, JSON.stringify(kv));
      else if (key === `${P}inbox`) localStorage.setItem(key, JSON.stringify(inbox));
      schmutzig.delete(key);
    }
    if (alt) { localStorage.removeItem(ALT_SCHLUESSEL); }
  };
  // Übernahme der alten Ablage sofort sichern (scheitert das, bleibt die alte erhalten und die Daten liegen im Speicher)
  if (alt && schmutzig.size > 0) { try { schreibeSchmutzige(); } catch { /* beim nächsten Commit erneut */ } }

  return {
    laden: () => {
      const rows: Row[] = [];
      for (const sh of shards) rows.push(...sh.values());
      const oplog = [...op.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, l]) => l);
      return Promise.resolve(structuredClone({ rows, oplog, inbox, kv }));
    },
    commit: (b: CommitBatch) => {
      try {
        if (b.leeren) {
          // Rücksprung: erst die Sicherung (scheitert sie, z. B. Speicher voll, wird nichts verworfen), dann alles leeren
          const s = b.leeren.sicherung;
          if (s) {
            localStorage.setItem(SICH + s.name, s.inhalt);
            const namen = Object.keys(localStorage).filter((k) => k.startsWith(SICH)).sort().reverse();
            for (const k of namen.slice(LOKALE_SICHERUNGEN_MAX)) localStorage.removeItem(k);
          }
          for (let i = 0; i < ZEILEN_SHARDS; i++) { shards[i]!.clear(); schmutzig.add(`${P}z.${i}`); }
          for (const k of op.keys()) { op.set(k, []); schmutzig.add(`${P}o.${k}`); }
          inbox = [];
          schmutzig.add(`${P}inbox`);
        }
        for (const r of b.rows) {
          const i = shardVon(r.tbl, r.id);
          shards[i]!.set(`${r.tbl}\u0000${r.id}`, r);
          schmutzig.add(`${P}z.${i}`);
        }
        // Wiederholter Commit nach einem Schreibfehler: schon enthaltene Einträge nicht doppeln
        const maxSeq = (): number => { let m = 0; for (const l of op.values()) if (l.length) m = Math.max(m, l[l.length - 1]!.seq); return m; };
        let letzte = maxSeq();
        for (const e of b.oplogNeu) {
          if (e.seq <= letzte) continue;
          const k = Math.floor(e.seq / OPLOG_BLOCK);
          let l = op.get(k);
          if (!l) op.set(k, (l = []));
          l.push(e);
          letzte = e.seq;
          schmutzig.add(`${P}o.${k}`);
        }
        if (b.oplogBis !== undefined) {
          for (const [k, l] of [...op.entries()]) {
            const rest = l.filter((e) => e.seq > b.oplogBis!);
            if (rest.length === l.length) continue;
            if (rest.length) op.set(k, rest); else op.set(k, []);
            schmutzig.add(`${P}o.${k}`);
          }
        }
        if (b.inboxBis !== undefined) { inbox = inbox.filter((e) => e.seq > b.inboxBis!); schmutzig.add(`${P}inbox`); }
        if (b.kv && Object.keys(b.kv).length) { Object.assign(kv, b.kv); schmutzig.add(`${P}kv`); }
        schreibeSchmutzige();
        for (const [k, l] of [...op.entries()]) if (l.length === 0) op.delete(k);
        return Promise.resolve();
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new Error(String(e)));
      }
    },
    lokaleSicherungen: () => {
      try {
        return Promise.resolve(Object.keys(localStorage).filter((k) => k.startsWith(SICH)).sort().reverse()
          .map((k) => ({ name: k.slice(SICH.length), groesse: localStorage.getItem(k)?.length ?? 0 })));
      } catch {
        return Promise.resolve([]);
      }
    },
    lokaleSicherungLesen: (name) => {
      try {
        return Promise.resolve(localStorage.getItem(SICH + name) ?? undefined);
      } catch {
        return Promise.resolve(undefined);
      }
    },
    cacheLesen: (k) => {
      try {
        const roh = localStorage.getItem(CACHE_PRAEFIX + k);
        return Promise.resolve(roh ? (JSON.parse(roh) as { wert: string; quelleHash: string | null }) : undefined);
      } catch {
        return Promise.resolve(undefined);
      }
    },
    cacheSchreiben: (k, wert, quelleHash) => {
      try {
        localStorage.setItem(CACHE_PRAEFIX + k, JSON.stringify({ wert, quelleHash }));
      } catch {
        /* Cache ist jederzeit neu berechenbar */
      }
      return Promise.resolve();
    },
    cacheLeeren: (praefix = "") => {
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE_PRAEFIX + praefix)) localStorage.removeItem(k);
      } catch {
        /* egal */
      }
      return Promise.resolve();
    },
  };
}
