// WP4: 100 % Golden. Jede Abweichung wird gezählt und mit Fundstelle gemeldet; der Test schlägt bei > 0 fehl.
import { canonical } from "../src/util/json.ts";
import { describe, expect, it } from "./harness.ts";
import { ladeGolden, listeBewertungen } from "../../tests/golden-lader.ts";
import { antwortenKomplett, bewerteAlle, erkenne, grenzenBerechnen, dl, norm, normKeep } from "../src/beschwerden/index.ts";
import type { AktiveBeschwerde, SeiteWert } from "../src/beschwerden/index.ts";
import { db, uebungen } from "./beschwerden-daten.ts";

const abw: string[] = [];
const zaehler: Record<string, [number, number]> = {};
function pruefe(kat: string, name: string, ist: unknown, soll: unknown): void {
  const z = (zaehler[kat] ??= [0, 0]);
  z[0]++;
  if (canonical(ist) !== canonical(soll)) {
    z[1]++;
    abw.push(`${kat}: ${name}\n   ist:  ${canonical(ist).slice(0, 400)}\n   soll: ${canonical(soll).slice(0, 400)}`);
  }
}
const ex = new Map(uebungen.map((x) => [x.id, x]));
const nachId = (r: { id: string }[]) => r;

describe("Golden Beschwerden-Engine (exakt)", () => {
  it("Primitive norm/norm_keep/dl", () => {
    const p = ladeGolden<{ norm: { in: string; norm: string; norm_keep: string }[]; dl: { a: string; b: string; d: number; max: number }[] }>("primitive.json");
    for (const f of p.norm) {
      pruefe("norm", JSON.stringify(f.in), norm(f.in), f.norm);
      pruefe("norm_keep", JSON.stringify(f.in), normKeep(f.in), f.norm_keep);
    }
    for (const f of p.dl) pruefe("dl", `${f.a}|${f.b}|${f.max}`, dl(f.a, f.b, f.max), f.d);
  });

  it("Erkennung: alle Freitexte + Testfälle (Zähler unten)", () => {
    const e = ladeGolden<{ eingabe: string; ergebnis: unknown; quelle: string }[]>("erkennung.json");
    for (const f of e) pruefe(f.quelle === "freitext" ? "erkennung_freitext" : "erkennung_testfall", JSON.stringify(f.eingabe), erkenne(f.eingabe, db), f.ergebnis);
  });

  it("Seiten-Bewertungen (17)", () => {
    const s = ladeGolden<{ name: string; aktiv: AktiveBeschwerde[]; uebung: string; ergebnis: unknown }[]>("seiten_bewertungen.json");
    for (const f of s) pruefe("seiten_bewertung", f.name, bewerteAlle(db, f.aktiv, [ex.get(f.uebung)!])[0], f.ergebnis);
  });

  it("Grenzen/Antworten/Banner/Sperren (195)", () => {
    const g = ladeGolden<{ beschwerde: string; szenario: string; antworten_eingabe: Record<string, string>; antworten: unknown; grenzen: unknown; banner: unknown; sperren: unknown }[]>("grenzen.json");
    for (const f of g) {
      const c = db.cond.get(f.beschwerde)!;
      const r = grenzenBerechnen(c, f.antworten_eingabe);
      pruefe("grenzen", `${f.beschwerde}/${f.szenario}`, { antworten: antwortenKomplett(c, f.antworten_eingabe), grenzen: r.grenzen, banner: r.banner, sperren: r.sperren }, { antworten: f.antworten, grenzen: f.grenzen, banner: f.banner, sperren: f.sperren });
    }
  });

  it("Bewertungsdateien (Beschwerde x Szenario x Seite, 447) und Kombinationen (16)", () => {
    for (const rel of listeBewertungen()) {
      const d = ladeGolden<Record<string, unknown>>(rel);
      if (rel.includes("/kombi-")) {
        const aktiv = (d["antworten"] as [string, Record<string, string>, SeiteWert | null][]).map((a): AktiveBeschwerde => [a[0], a[1], a[2]]);
        pruefe("kombination", rel, bewerteAlle(db, aktiv, uebungen), d["ergebnisse"]);
      } else {
        pruefe("bewertung_datei", rel, bewerteAlle(db, [[d["beschwerde"] as string, d["antworten"] as Record<string, string>, d["seite"] as SeiteWert | null]], uebungen), d["ergebnisse"]);
      }
    }
  });

  it("Wächter (207 + 48)", () => {
    const w = ladeGolden<{ art: string; beschwerde: string; szenario: string; seite: SeiteWert | null; uebung: string; ausfuehrung: "links" | "rechts" | null; soll: string; ist: string }[]>("waechter.json");
    const szen = new Map<string, Record<string, string>>();
    for (const rel of listeBewertungen()) {
      if (rel.includes("/kombi-")) continue;
      const d = ladeGolden<{ beschwerde: string; szenario: string; antworten: Record<string, string> }>(rel);
      szen.set(`${d.beschwerde}__${d.szenario}`, d.antworten);
    }
    const rang: Record<string, number> = { ok: 0, vorsicht: 1, ausblenden: 2 };
    for (const f of w) {
      const ant = szen.get(`${f.beschwerde}__${f.szenario}`)!;
      const r = nachId(bewerteAlle(db, [[f.beschwerde, ant, f.seite]], [ex.get(f.uebung)!]))[0] as unknown as { status: string; seiten?: Record<string, { status: string }> };
      const ist = f.art === "seiten_waechter" && r.seiten ? r.seiten[f.ausfuehrung!]!.status : r.status;
      const [op, ziel] = f.soll.split(" ") as [string, string];
      const ok = op === ">=" ? rang[ist]! >= rang[ziel]! : op === "<=" ? rang[ist]! <= rang[ziel]! : ist === ziel;
      pruefe(f.art, `${f.beschwerde}/${f.szenario}/${f.seite}/${f.uebung}/${f.ausfuehrung}`, { ist, soll_erfuellt: ok }, { ist: f.ist, soll_erfuellt: true });
    }
  });

  it("Zähler und Gesamtergebnis", () => {
    const soll: Record<string, number> = {
      norm: 988, norm_keep: 988, dl: 9748, erkennung_freitext: 559, erkennung_testfall: 421, seiten_bewertung: 17, grenzen: 253,
      bewertung_datei: 505, kombination: 16, waechter: 252, seiten_waechter: 48,
    };
    const zeilen = Object.entries(zaehler).map(([k, [n, a]]) => `${k}: ${n} geprüft, ${a} Abweichungen`);
    console.log("BESCHWERDEN-GOLDEN\n  " + zeilen.join("\n  "));
    if (abw.length) console.log(`ABWEICHUNGEN (${abw.length}), erste 15:\n` + abw.slice(0, 15).join("\n"));
    for (const [k, n] of Object.entries(soll)) expect(`${k}=${zaehler[k]?.[0]}`).toBe(`${k}=${n}`);
    expect(abw.length).toBe(0);
  });

  it("Empfindlichkeit: ohne F1 (Stützfaktoren) weicht die Bewertung ab", () => {
    const d = ladeGolden<{ aktiv: AktiveBeschwerde[]; uebung: string; ergebnis: unknown }[]>("seiten_bewertungen.json");
    const ohne = d.filter((f) => canonical(bewerteAlle(db, f.aktiv, [ex.get(f.uebung)!], { stuetz: {} })[0]) !== canonical(f.ergebnis));
    expect(ohne.length).toBeGreaterThan(0);
  });
});
