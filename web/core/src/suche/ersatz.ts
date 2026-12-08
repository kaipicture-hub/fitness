// Ersatzübungen. Port von tools/ersatz_referenz.py (Regel dort dokumentiert). Golden: ersatz.json.
// Belastung: Schnittstelle zur Beschwerden-Engine (WP4) – nur ein Status je Übung wird gebraucht.
import { equipmentLogik, hotelTauglich } from "./equipment.ts";
import type { EquipmentEintrag, KatalogUebung, MuskelNamen } from "./typen.ts";
import { vergleiche } from "./normalisierung.ts";

export type Bewertungsstatus = "ok" | "vorsicht" | "ausblenden" | "unbewertet";
export const STATUS_RANG: Readonly<Record<Bewertungsstatus, number>> = { ok: 0, vorsicht: 1, unbewertet: 2, ausblenden: 3 };

/** Was die Beschwerden-Engine je Übung liefert (Teilmenge von `bewerteAlle`; passt zu den Golden-Bewertungsdateien). */
export interface BewertungsQuelle {
  id: string;
  status: Bewertungsstatus;
  /** nur bei einseitigen Übungen: schlechtere der beiden Seiten */
  status_schlechteste?: Bewertungsstatus;
}

/** Wirksamer Status: bei einseitigen Übungen die schlechtere Seite. */
export const statusVon = (b: BewertungsQuelle): Bewertungsstatus => b.status_schlechteste ?? b.status;

export type ErsatzGrund =
  | "gleiche-familie" | "andere-familie"
  | "bewegung-gleich" | "bewegung-aehnlich"
  | "hauptmuskel-gleich" | "hauptmuskel-teilweise"
  | "schwierigkeit-gleich" | "schwierigkeit-leichter" | "schwierigkeit-schwerer"
  | "belastung-ok" | "belastung-vorsicht";

export interface ErsatzTreffer {
  id: string;
  gruende: ErsatzGrund[];
}

export interface ErsatzOptionen {
  /** Equipment-IDs, unerweitert („ersetzt“-Abschluss geschieht hier). */
  have: Iterable<string>;
  /** Status je Übungs-ID; undefined = keine Beschwerden (alles ok). Fehlt bei vorhandener Bewertung eine Übung
   *  (eigene Übung, neuer Inhalt), zählt sie als „unbewertet“ – nie als ok. */
  status?: ReadonlyMap<string, Bewertungsstatus> | Readonly<Record<string, Bewertungsstatus>>;
  ort?: string;
  /** Hotelmodus des Orts (`orte.hotelmodus`): nur hoteltaugliche Kandidaten. */
  hotel?: boolean;
  n?: number;
}

const gleich = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((v) => b.has(v));
const schneidet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => [...a].some((v) => b.has(v));

export function ersatzuebungen(
  katalog: readonly KatalogUebung[], equipment: readonly EquipmentEintrag[], uebungId: string, opt: ErsatzOptionen,
): { anzahl: number; treffer: ErsatzTreffer[] } {
  const n = opt.n ?? 5;
  const { expand, available } = equipmentLogik(equipment);
  const h = expand(opt.have);
  const x = katalog.find((k) => k.id === uebungId && !k.entfernt);
  if (!x) throw new Error(`unbekannte Übung ${uebungId}`);
  const s = opt.status;
  const st = (i: string): Bewertungsstatus => (s === undefined ? "ok" : s instanceof Map ? s.get(i) : (Object.hasOwn(s, i) ? (s as Record<string, Bewertungsstatus>)[i] : undefined)) ?? "unbewertet";
  const rangX = STATUS_RANG[st(uebungId)];
  const px = new Set(x.muscles_hint.primary), bx = new Set(x.bewegung);
  type Kand = { key: [number, number, number, number, number, number]; id: string; gruende: ErsatzGrund[] };
  const kand: Kand[] = [];
  for (const c of katalog) {
    if (c.entfernt || c.id === x.id || c.typ !== x.typ || c.muskel_rolle !== x.muskel_rolle || c.muster !== x.muster) continue;
    const bc = new Set(c.bewegung), pc = new Set(c.muscles_hint.primary);
    if (!schneidet(bc, bx) || !schneidet(pc, px)) continue;
    if (!available(c, h) || (opt.ort !== undefined && !c.orte.includes(opt.ort)) || (opt.hotel && !hotelTauglich(c))) continue;
    const stc = st(c.id);
    if ((stc !== "ok" && stc !== "vorsicht") || STATUS_RANG[stc] > rangX) continue;
    const fam = c.familie === x.familie, bgl = gleich(bc, bx), pgl = gleich(pc, px), d = c.schwierigkeit - x.schwierigkeit;
    kand.push({
      // Statusrang vor Familie: beim Ersetzen wegen Beschwerden zuerst unbedenkliche Übungen (Opus-Abnahme 08.12.2026).
      key: [STATUS_RANG[stc], fam ? 0 : 1, bgl ? 0 : 1, pgl ? 0 : 1, Math.abs(d), c.prioritaet],
      id: c.id,
      gruende: [
        fam ? "gleiche-familie" : "andere-familie",
        bgl ? "bewegung-gleich" : "bewegung-aehnlich",
        pgl ? "hauptmuskel-gleich" : "hauptmuskel-teilweise",
        d === 0 ? "schwierigkeit-gleich" : d < 0 ? "schwierigkeit-leichter" : "schwierigkeit-schwerer",
        stc === "ok" ? "belastung-ok" : "belastung-vorsicht",
      ],
    });
  }
  kand.sort((a, b) => {
    for (let i = 0; i < 6; i++) if (a.key[i] !== b.key[i]) return a.key[i]! - b.key[i]!;
    return vergleiche(a.id, b.id);
  });
  return { anzahl: kand.length, treffer: kand.slice(0, n).map((k) => ({ id: k.id, gruende: k.gruende })) };
}

const TEXTE: Record<ErsatzGrund, string> = {
  "gleiche-familie": "gleiche Übungsfamilie", "andere-familie": "verwandte Übung",
  "bewegung-gleich": "gleiche Bewegung", "bewegung-aehnlich": "ähnliche Bewegung",
  "hauptmuskel-gleich": "gleicher Hauptmuskel", "hauptmuskel-teilweise": "teils gleicher Hauptmuskel",
  "schwierigkeit-gleich": "gleich schwer", "schwierigkeit-leichter": "leichter", "schwierigkeit-schwerer": "schwerer",
  "belastung-ok": "Belastung unbedenklich", "belastung-vorsicht": "mit Vorsicht",
};

/** Kurze deutsche Begründung aus den Codes (Texte später nach ui/texte.de.json). `muskeln` optional für den Muskelnamen. */
export function begruendungText(gruende: readonly ErsatzGrund[], hauptmuskeln: readonly string[] = [], namen: MuskelNamen = {}): string {
  const teile = gruende.map((g) => TEXTE[g]);
  const m = hauptmuskeln.map((i) => namen[i]?.name ?? i).join(", ");
  return teile.join(", ") + (m ? ` (${m})` : "");
}
