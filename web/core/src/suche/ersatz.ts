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

/** Status je Übungs-ID aus den Bewertungen der Beschwerden-Engine (`bewerteAlle`), bei einseitigen Übungen die schlechtere Seite
 *  (Opus A5.1-Hinweis). Ergebnis ist die Eingabe `status` von `ersatzuebungen`. */
export const statusAusBewertung = (bewertungen: readonly BewertungsQuelle[]): Map<string, Bewertungsstatus> =>
  new Map(bewertungen.map((b) => [b.id, statusVon(b)] as const));

/** Wirksamer Status: bei einseitigen Übungen die schlechtere Seite. */
export const statusVon = (b: BewertungsQuelle): Bewertungsstatus => b.status_schlechteste ?? b.status;

export type ErsatzGrund =
  | "gleiche-familie" | "andere-familie"
  | "bewegung-gleich" | "bewegung-aehnlich"
  | "hauptmuskel-gleich" | "hauptmuskel-teilweise"
  | "schwierigkeit-gleich" | "schwierigkeit-leichter" | "schwierigkeit-schwerer"
  | "belastung-ok" | "belastung-vorsicht"
  /** 6. Code, nur bei der bevorzugten Übung (A5.1) */
  | "bevorzugt";

/** Warum die bevorzugte Übung nicht an Platz 1 steht (A5.1). */
export type BevorzugtGrund =
  | "unbekannt" | "gleiche-uebung" | "nicht-verfuegbar" | "falscher-ort" | "nicht-hoteltauglich"
  | "belastung-ausgeblendet" | "belastung-unbewertet" | "belastung-schlechter";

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
  /** Bevorzugte Ersatzübung (`uebung_einstellungen.ersatz_bevorzugt`, A5.1): Platz 1, wenn verfügbar und belastungskonform;
   *  Typ, Muster, Bewegung, Hauptmuskel und Familie zählen dabei nicht. */
  bevorzugt?: string;
}

export interface BevorzugtErgebnis {
  id: string;
  verwendet: boolean;
  /** `null`, wenn verwendet */
  grund: BevorzugtGrund | null;
}

const gleich = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((v) => b.has(v));
const schneidet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => [...a].some((v) => b.has(v));

export function ersatzuebungen(
  katalog: readonly KatalogUebung[], equipment: readonly EquipmentEintrag[], uebungId: string, opt: ErsatzOptionen,
): { anzahl: number; treffer: ErsatzTreffer[]; bevorzugt?: BevorzugtErgebnis } {
  const n = opt.n ?? 5;
  const { expand, available } = equipmentLogik(equipment);
  const h = expand(opt.have);
  const x = katalog.find((k) => k.id === uebungId && !k.entfernt);
  if (!x) throw new Error(`unbekannte Übung ${uebungId}`);
  const s = opt.status;
  const st = (i: string): Bewertungsstatus => (s === undefined ? "ok" : s instanceof Map ? s.get(i) : (Object.hasOwn(s, i) ? (s as Record<string, Bewertungsstatus>)[i] : undefined)) ?? "unbewertet";
  const rangX = STATUS_RANG[st(uebungId)];
  const px = new Set(x.muscles_hint.primary), bx = new Set(x.bewegung);
  const codes = (c: KatalogUebung, stc: Bewertungsstatus): ErsatzGrund[] => {
    const bc = new Set(c.bewegung), pc = new Set(c.muscles_hint.primary), d = c.schwierigkeit - x.schwierigkeit;
    return [
      c.familie === x.familie ? "gleiche-familie" : "andere-familie",
      gleich(bc, bx) ? "bewegung-gleich" : "bewegung-aehnlich",
      gleich(pc, px) ? "hauptmuskel-gleich" : "hauptmuskel-teilweise",
      d === 0 ? "schwierigkeit-gleich" : d < 0 ? "schwierigkeit-leichter" : "schwierigkeit-schwerer",
      stc === "ok" ? "belastung-ok" : "belastung-vorsicht",
    ];
  };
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
      gruende: codes(c, stc),
    });
  }
  kand.sort((a, b) => {
    for (let i = 0; i < 6; i++) if (a.key[i] !== b.key[i]) return a.key[i]! - b.key[i]!;
    return vergleiche(a.id, b.id);
  });
  let liste: { id: string; gruende: ErsatzGrund[] }[] = kand.map((k) => ({ id: k.id, gruende: k.gruende }));
  let anzahl = liste.length;
  let bevorzugt: BevorzugtErgebnis | undefined;
  if (opt.bevorzugt !== undefined) {
    const id = opt.bevorzugt;
    const c = katalog.find((k) => k.id === id && !k.entfernt);
    const sc = c ? st(id) : undefined;
    let grund: BevorzugtGrund | null;
    if (!c) grund = "unbekannt";
    else if (c.id === x.id) grund = "gleiche-uebung";
    else if (!available(c, h)) grund = "nicht-verfuegbar";
    else if (opt.ort !== undefined && !c.orte.includes(opt.ort)) grund = "falscher-ort";
    else if (opt.hotel && !hotelTauglich(c)) grund = "nicht-hoteltauglich";
    else if (sc === "ausblenden") grund = "belastung-ausgeblendet";
    else if (sc === "unbewertet") grund = "belastung-unbewertet";
    else if (STATUS_RANG[sc!] > rangX) grund = "belastung-schlechter";
    else grund = null;
    if (grund === null && c && sc) {
      if (liste.some((k) => k.id === id)) liste = liste.filter((k) => k.id !== id);
      else anzahl += 1;
      liste.unshift({ id, gruende: [...codes(c, sc), "bevorzugt"] });
    }
    bevorzugt = { id, verwendet: grund === null, grund };
  }
  const treffer = liste.slice(0, n);
  return bevorzugt ? { anzahl, treffer, bevorzugt } : { anzahl, treffer };
}

const TEXTE: Record<ErsatzGrund, string> = {
  "gleiche-familie": "gleiche Übungsfamilie", "andere-familie": "verwandte Übung",
  "bewegung-gleich": "gleiche Bewegung", "bewegung-aehnlich": "ähnliche Bewegung",
  "hauptmuskel-gleich": "gleicher Hauptmuskel", "hauptmuskel-teilweise": "teils gleicher Hauptmuskel",
  "schwierigkeit-gleich": "gleich schwer", "schwierigkeit-leichter": "leichter", "schwierigkeit-schwerer": "schwerer",
  "belastung-ok": "Belastung unbedenklich", "belastung-vorsicht": "mit Vorsicht",
  "bevorzugt": "von dir bevorzugt",
};

/** Kurze deutsche Begründung aus den Codes (Texte später nach ui/texte.de.json). `muskeln` optional für den Muskelnamen. */
export function begruendungText(gruende: readonly ErsatzGrund[], hauptmuskeln: readonly string[] = [], namen: MuskelNamen = {}): string {
  const teile = gruende.map((g) => TEXTE[g]);
  const m = hauptmuskeln.map((i) => namen[i]?.name ?? i).join(", ");
  return teile.join(", ") + (m ? ` (${m})` : "");
}
