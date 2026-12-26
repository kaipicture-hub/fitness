// Eigene Übungen (`eigene_uebungen`, datenmodell.md): als Katalogeinträge in das geladene Inhaltspaket einhängen, damit Liste,
// Suche, Detail, Picker, Training und Verlauf sie wie jede Übung kennen. Gelöschte bleiben als `entfernt` über die ID auffindbar
// (Name in Plänen/Verlauf), tauchen aber in keiner Liste auf. Belastungsdaten gibt es nicht → Bewertung immer „nicht geprüft“.
import { suche, type EigeneUebung } from "@fitness/core";
import { appStore, beiEigenen } from "./app.ts";
import type { Inhalt, UiUebung } from "./inhalt.ts";

type Zeile = Partial<EigeneUebung> & { id: string; geloescht?: boolean };

const texte = (v: unknown): string[] => (Array.isArray(v) ? v.filter((q): q is string => typeof q === "string") : []);
/** UND-über-ODER wie im Inhalt; alles andere (Altdaten, fremde Geräte) wird tolerant gelesen. */
const equipmentVon = (v: unknown): string[][] =>
  Array.isArray(v) ? v.map((g) => (typeof g === "string" ? [g] : texte(g))).filter((g) => g.length > 0) : [];

/** Ohne gespeicherte Kategorie (z. B. aus v0.3): die häufigste Kategorie der Katalogübungen mit demselben Hauptmuskel. */
function kategorieAus(katalog: readonly UiUebung[], muskel: string | undefined, typ: string): string {
  if (typ === "cardio") return "cardio";
  const n = new Map<string, number>();
  if (muskel) for (const x of katalog) if (!x.eigen && x.typ === "kraft" && x.muscles_hint.primary[0] === muskel) n.set(x.category, (n.get(x.category) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "ganzkoerper";
}

function alsUebung(katalog: readonly UiUebung[], z: Zeile): UiUebung {
  const name = z.name?.trim() || z.id;
  const typ = z.typ ?? "kraft";
  const primary = texte(z.muscles?.primary), secondary = texte(z.muscles?.secondary);
  const orte = texte(z.orte);
  return {
    id: z.id, eigen: true, name, kurzname: z.kurzname?.trim() || name, name_en: "", aliases: [],
    category: z.kategorie ?? kategorieAus(katalog, primary[0], typ), typ, tracking: z.tracking ?? "wdh", prioritaet: 1, familie: "eigene",
    schwierigkeit: 0, level: "", equipment: equipmentVon(z.equipment), equipment_optional: [], umgebung: { draussen: false },
    muster: "", bewegung: [], muscles_hint: { primary, secondary }, muskel_rolle: "training",
    orte: orte.length ? orte : ["zuhause", "gym", "unterwegs"], unilateral: z.unilateral === true, progression: { vorher: [], nachher: [] },
    belastung: {}, anpassungen: [], gewicht_eingabe: z.gewicht_eingabe ?? null, koerpergewicht_anteil: z.koerpergewicht_anteil ?? null,
    notiz: z.notiz ?? "", ...(z.geloescht ? { entfernt: true } : {}),
  };
}

/** Hängt die eigenen Übungen an `inh` und führt sie bei jeder Änderung (auch durch Sync) nach. */
export function bindeEigene(inh: Inhalt, suchDaten: suche.SuchDaten): void {
  const anzahlKatalog = inh.katalog.length;
  // Unveränderte Zeilen behalten ihr Objekt (Seiten erkennen Änderungen an der Identität)
  const cache = new Map<string, { sig: string; x: UiUebung }>();
  const uebernimm = (): void => {
    const zeilen = appStore().alle("eigene_uebungen", { mitGeloeschten: true }) as unknown as Zeile[];
    const sig = zeilen.map((z) => JSON.stringify(z));
    if (zeilen.length === 0 && inh.katalog.length === anzahlKatalog) return;
    const basis = inh.katalog.slice(0, anzahlKatalog);
    const eigene = zeilen.map((z, i) => {
      let e = cache.get(z.id);
      if (!e || e.sig !== sig[i]) cache.set(z.id, (e = { sig: sig[i]!, x: alsUebung(basis, z) }));
      return e.x;
    });
    inh.katalog.length = anzahlKatalog;
    inh.katalog.push(...eigene);
    for (const x of eigene) {
      inh.byId.set(x.id, x);
      inh.basis.muskeln[x.id] = { ...x.muscles_hint, art: x.typ === "dehnen" ? "dehnung" : "kraft" };
    }
    inh.such = suche.baueSuche(inh.katalog, suchDaten, inh.basis.muskelNamen);
    inh.stand++;
  };
  beiEigenen(uebernimm);
  uebernimm();
}
