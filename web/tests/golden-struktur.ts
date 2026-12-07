// Strukturprüfung der Golden-Dateien (unabhängig von den TS-Ports): Vollständigkeit laut meta.json und Selbstkonsistenz.
import { ladeGolden, listeBewertungen } from "./golden-lader.ts";

interface Meta {
  golden_format: number;
  zaehlung: Record<string, number | Record<string, number>>;
  dateien: string[];
}
interface Waechter {
  art: string;
  soll: string;
  ist: string;
}
interface Erkennung {
  quelle: string;
  eingabe: string;
  ergebnis: { treffer: { id: string }[] };
  erwartung: { pflicht?: string[]; verboten?: string[]; beschwerde?: string; erwartet?: boolean; optionen?: { genau?: boolean } };
}
interface Bewertung {
  ergebnisse: { id: string; status: string }[];
}
interface Equipment {
  profile: { id: string; anzahl: number; uebungen: string[] }[];
  orte: Record<string, string[]>;
}
const RANG: Record<string, number> = { ok: 0, vorsicht: 1, ausblenden: 2 };

export function pruefeStruktur(): string[] {
  const p: string[] = [];
  const meta = ladeGolden<Meta>("meta.json");
  const z = meta.zaehlung;
  if (meta.golden_format !== 1) p.push("golden_format");
  for (const d of meta.dateien) {
    try {
      ladeGolden(d);
    } catch {
      p.push(`Datei fehlt/defekt: ${d}`);
    }
  }
  const bew = listeBewertungen();
  const erwartetBew = Number(z["bewertung_dateien"]) + Number(z["kombinationen"]);
  if (bew.length !== erwartetBew) p.push(`Bewertungsdateien: ${bew.length} statt ${erwartetBew}`);
  let ergebnisse = 0;
  for (const f of bew) ergebnisse += ladeGolden<Bewertung>(f).ergebnisse.length;
  if (ergebnisse !== z["bewertung_ergebnisse"]) p.push(`Bewertungsergebnisse: ${ergebnisse} statt ${String(z["bewertung_ergebnisse"])}`);

  const w = ladeGolden<Waechter[]>("waechter.json");
  const zaehl = (art: string): number => w.filter((x) => x.art === art).length;
  if (zaehl("waechter") !== 207 || zaehl("seiten_waechter") !== 48) p.push(`Wächter ${zaehl("waechter")}/${zaehl("seiten_waechter")} statt 207/48`);
  for (const x of w) {
    const [op, ziel] = x.soll.split(" ") as [string, string];
    const a = RANG[x.ist] ?? -1;
    const b = RANG[ziel] ?? -1;
    const ok = op === ">=" ? a >= b : op === "<=" ? a <= b : a === b;
    if (!ok) p.push(`Wächter nicht erfüllt: ${JSON.stringify(x)}`);
  }

  const e = ladeGolden<Erkennung[]>("erkennung.json");
  if (e.filter((x) => x.quelle === "freitext").length !== 184) p.push("Freitexte != 184");
  if (e.filter((x) => x.quelle === "testfall").length !== 312) p.push("Testfälle != 312");
  for (const x of e) {
    const ids = new Set(x.ergebnis.treffer.map((t) => t.id));
    const ex = x.erwartung;
    if (x.quelle === "testfall" && ex.beschwerde !== undefined && ids.has(ex.beschwerde) !== ex.erwartet) p.push(`Testfall: ${x.eingabe}`);
    for (const id of ex.pflicht ?? []) if (!ids.has(id)) p.push(`Pflicht ${id} fehlt: ${x.eingabe}`);
    for (const id of ex.verboten ?? []) if (ids.has(id)) p.push(`verboten ${id}: ${x.eingabe}`);
  }

  const s = ladeGolden<{ tests: unknown[]; erweitert: unknown[] }>("suche.json");
  if (s.tests.length !== 42) p.push(`Suchtests ${s.tests.length} statt 42`);

  const q = ladeGolden<Equipment>("equipment.json");
  const soll: Record<string, number> = { "ohne-geraete": 238, "kurzhanteln-bank": 321, "homegym-beispiel": 423, alles: 702 };
  for (const pr of q.profile) if (soll[pr.id] !== pr.anzahl || pr.uebungen.length !== pr.anzahl) p.push(`Profil ${pr.id}: ${pr.anzahl}`);
  if (Object.keys(q.orte).length !== 702) p.push("orte != 702 Übungen");
  return p;
}
