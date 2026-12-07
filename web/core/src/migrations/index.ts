/**
 * Migrationsgerüst (datenmodell.md §7). Brechende Schemaänderung: `user_schema` +1 und eine reine Funktion
 * `NNN_name.ts`. Beim Start laufen alle Migrationen auf Zeilen mit `v` < Zielversion; das Ergebnis wird als normale
 * Änderung (neue HLC) geschrieben und verteilt sich per Sync. Fehlende Felder werden nie verworfen.
 */
import { deepEqual } from "../util/json.ts";
import type { Json } from "../util/json.ts";
import type { Store } from "../store/store.ts";

export interface MigrationsZeile {
  tbl: string;
  id: string;
  data: Readonly<Record<string, Json>>;
}

/** Ergebnis: geänderte/neue Felder (null = Feld leeren). `undefined`/leer = nichts zu tun. */
export type FeldAenderungen = Record<string, Json> | undefined;

export interface Migration {
  /** Zielversion dieser Migration (= user_schema danach), lückenlos aufsteigend ab 2. */
  nach: number;
  name: string;
  /** Rein: gleiche Eingabe → gleiche Ausgabe, keine Zugriffe auf Uhr/Zufall/Store. */
  migriereZeile(zeile: MigrationsZeile): FeldAenderungen;
}

export interface MigrationsBericht {
  geprueft: number;
  geschrieben: number;
}

export function pruefeMigrationen(migrationen: readonly Migration[]): void {
  let erwartet = 2;
  for (const m of migrationen) {
    if (m.nach !== erwartet) throw new Error(`Migrationen nicht lückenlos: ${m.name} hat nach=${m.nach}, erwartet ${erwartet}`);
    erwartet++;
  }
}

/**
 * Führt Migrationen für alle Zeilen mit `v` < `store.userSchema` aus (in einer Transaktion je Zeile, `v` wird
 * dabei durch den Store angehoben). Idempotent: ein zweiter Lauf findet nichts mehr.
 */
export function migriereStore(store: Store, migrationen: readonly Migration[]): MigrationsBericht {
  pruefeMigrationen(migrationen);
  const ziel = store.userSchema;
  const maxVerfuegbar = migrationen.length ? migrationen[migrationen.length - 1]!.nach : 1;
  if (ziel > maxVerfuegbar) throw new Error(`user_schema ${ziel} hat keine Migrationen bis dorthin (vorhanden bis ${maxVerfuegbar})`);
  const bericht: MigrationsBericht = { geprueft: 0, geschrieben: 0 };
  for (const zeile of store.zeilenUnterVersion(ziel)) {
    bericht.geprueft++;
    let daten: Record<string, Json> = JSON.parse(JSON.stringify(zeile.data)) as Record<string, Json>;
    const aenderung: Record<string, Json> = {};
    for (const m of migrationen) {
      if (m.nach <= zeile.v || m.nach > ziel) continue;
      const r = m.migriereZeile({ tbl: zeile.tbl, id: zeile.id, data: daten });
      if (!r) continue;
      daten = { ...daten, ...r };
      Object.assign(aenderung, r);
    }
    const echt: Record<string, Json> = {};
    for (const [k, v] of Object.entries(aenderung)) if (!deepEqual(zeile.data[k], v)) echt[k] = v;
    // Auch ohne Feldänderung muss `v` angehoben werden, sonst läuft die Zeile bei jedem Start erneut durch.
    if (Object.keys(echt).length > 0) {
      store.transaktion((tx) => tx.migriere(zeile.tbl, zeile.id, echt), "migration");
      bericht.geschrieben++;
    } else store.hebeVersionAn(zeile.tbl, zeile.id);
  }
  return bericht;
}

/** Fertige Migration für Inhalts-ID-Umleitungen (`id_umleitungen.json`): ersetzt alte Übungs-IDs in Verweisfeldern. */
export function idUmleitungsMigration(nach: number, umleitungen: Readonly<Record<string, string>>, felder: readonly string[] = ["uebung_id", "ersetzt_uebung_id", "ersatz_bevorzugt"]): Migration {
  return {
    nach,
    name: `id_umleitungen_${nach}`,
    migriereZeile: (z) => {
      const aus: Record<string, Json> = {};
      for (const f of felder) {
        const w = z.data[f];
        if (typeof w === "string" && Object.hasOwn(umleitungen, w)) aus[f] = umleitungen[w]!;
      }
      return Object.keys(aus).length ? aus : undefined;
    },
  };
}
