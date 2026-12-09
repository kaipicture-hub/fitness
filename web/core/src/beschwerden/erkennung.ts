// Freitext-Erkennung: Port von erkenne() (tools/conditions_engine.py). Die Reihenfolge der Treffer (Score absteigend, bei
// Gleichstand Fundreihenfolge) und alle Zwischenschritte sind Teil des Vertrags (Golden: erkennung.json).
import type { BeschwerdenDb } from "./db.ts";
import { dl, drittelFehlt, innerhalb1, norm, normKeep } from "./norm.ts";
import type { ErkennungsErgebnis, Lexikon, RueckfrageRegion, SeiteWert, Sicherheit, Treffer, TrefferQuelle } from "./typen.ts";

const SUFFIX_OK = new Set([
  "schmerz", "schmerzen", "gelenk", "gelenks", "probleme", "problem", "verletzung", "beschwerden", "arthrose",
  "op", "bruch", "riss", "prothese", "tep", "schaden", "weh", "ziehen", "stechen", "entzuendung", "instabil",
]);
const FUELLER = new Set(["ist", "sind", "war", "waren", "wieder", "alles", "komplett", "voellig", "ganz", "total", "sehr"]);

/** A4.1: Eingabe wird auf diese Zeichenzahl (Unicode-Codepoints, wie Python) abgeschnitten. */
export const MAX_EINGABE = 200;
/** A4.1: Tippfehler-Suche nur für Wörter bis zu dieser Länge. */
export const MAX_FUZZY_TOKEN = 40;

type Fund = readonly [start: number, ende: number, fuzzy: boolean];
interface Hit {
  score: number;
  cid: string;
  s: number;
  e: number;
  q: TrefferQuelle;
  sicher: Sicherheit;
}

function fehler(n: number): number {
  return n >= 9 ? 2 : n >= 5 ? 1 : 0;
}

function termTreffer(tokens: string[], term: string, fuzzy: boolean, lex: Lexikon): Fund[] {
  const tt = term === "" ? [] : term.split(" ");
  const n = tt.length;
  const out: Fund[] = [];
  const fz = lex.fuzzy;
  if (n === 1) {
    const t = tt[0]!;
    const ausn = fz.kompositum_ausnahmen ?? [];
    const rel = ausn.filter((x) => x.includes(t)); // nur Ausnahmen, die den Begriff enthalten
    const fzAusn = fz.ausnahmen ?? [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (tok !== t && rel.some((x) => tok.includes(x))) continue; // z. B. "bankdruecken" enthält nicht "ruecken"
      if (tok === t) {
        out.push([i, i + 1, false]);
      } else if (t.length >= fz.kompositum_min_laenge + 2 && tok.includes(t) && t.length >= 6 && !rel.some((x) => tok.includes(x))) {
        out.push([i, i + 1, false]); // Kompositum: Teilstring
      } else if (t.length >= 4 && tok.endsWith(t) && tok.length > t.length && !rel.some((x) => tok.endsWith(x))) {
        out.push([i, i + 1, false]); // Grundwort hinten (kreuzbandriss, knoechelbruch)
      } else if (t.length >= 4 && tok.startsWith(t) && SUFFIX_OK.has(tok.slice(t.length))) {
        out.push([i, i + 1, false]); // knieschmerzen, kniegelenk
      } else if (fuzzy && t.length >= fz.min_laenge_1_fehler && tok.length >= 4 && tok.length <= MAX_FUZZY_TOKEN && !fzAusn.includes(t)) {
        const k = fehler(t.length);
        if (dl(tok, t, k) <= k) {
          out.push([i, i + 1, true]);
        } else if (tok.length > t.length + 2 && t.length >= 6) {
          // Tippfehler im Kompositum: Teilstring-Fenster gleicher Länge ± 1
          let gefunden = false;
          for (const L of drittelFehlt(tok, t) ? [] : [t.length - 1, t.length, t.length + 1]) {
            for (let s = 0; s <= tok.length - L; s++) {
              if (innerhalb1(tok.slice(s, s + L), t)) {
                out.push([i, i + 1, true]);
                gefunden = true;
                break;
              }
            }
            if (gefunden) break;
          }
        }
      }
    }
  } else {
    const b = term;
    const k = fehler(b.length);
    for (let i = 0; i <= tokens.length - n; i++) {
      const win = tokens.slice(i, i + n);
      if (win.length === tt.length && win.every((w, j) => w === tt[j])) {
        out.push([i, i + n, false]);
      } else if (fuzzy) {
        const a = win.join(" ");
        if (k && dl(a, b, k) <= k) out.push([i, i + n, true]);
      }
    }
  }
  return out;
}

/** Zerlegt den Text an Trennern (Komma, „und“, …) in normalisierte Abschnitte. */
export function abschnitte(text: string, db: BeschwerdenDb): string[] {
  let t = " " + normKeep(text) + " ";
  for (const x of db.trenner) {
    if (x.alpha) t = t.replace(new RegExp("\\s" + x.k + "\\s", "g"), " | ");
    else if (x.k) t = t.replaceAll(x.k, "|");
    else if (x.nl) t = t.replaceAll("\n", "|");
  }
  const res: string[] = [];
  for (const p of t.split("|")) {
    const n = norm(p);
    if (n) res.push(n);
  }
  return res;
}

function seiteFinal(seitenbezogen: boolean, sd: Set<string>): { seite: SeiteWert | null; rueckfrage: boolean } {
  let w: SeiteWert;
  if ((sd.has("links") && sd.has("rechts")) || sd.has("beide")) w = "beide";
  else if (sd.size) w = sd.values().next().value as SeiteWert;
  else w = "unklar";
  if (!seitenbezogen) return { seite: w !== "unklar" ? w : null, rueckfrage: false };
  return { seite: w, rueckfrage: w === "unklar" };
}

interface Zwischen {
  id: string;
  score: number;
  seiten: Set<string>;
  sicherheit: Sicherheit;
  quelle: TrefferQuelle;
  vorbelegung: Record<string, string>;
}

/** Freitext -> Beschwerden (Fachbegriffe, Umgangssprache, Tippfehler, Verneinung, Seite, Vorbelegung). */
export function erkenne(text: string, db: BeschwerdenDb, fuzzy = true): ErkennungsErgebnis {
  const lex = db.quelle.lexikon;
  const eingabe = text.length > MAX_EINGABE ? Array.from(text).slice(0, MAX_EINGABE).join("") : text; // A4.1
  const abschn = abschnitte(eingabe, db);
  const neg = db.neg;
  const negNach = db.negNach;
  const fenster = db.fenster;
  const alle = new Map<string, Zwischen>();
  const regionOhne: RueckfrageRegion[] = [];
  let letzteArt: string | null = null;
  let letzteTreffer: string | null = null;
  const alleAbschnitte = abschn.join(" ");

  for (const sec of abschn) {
    const tokens = sec.split(" ");
    const hits: Hit[] = [];
    const add = (score: number, cid: string, s: number, e: number, q: TrefferQuelle, sicher: Sicherheit): void => {
      hits.push({ score, cid, s, e, q, sicher });
    };
    const regHits = new Map<string, Fund[]>();
    const artHits = new Map<string, Fund[]>();
    const eintragen = (m: Map<string, Fund[]>, id: string, f: Fund): void => {
      const l = m.get(id);
      if (l) l.push(f);
      else m.set(id, [f]);
    };

    // Begriffe sammeln (exakt zuerst, dann Tippfehler für nicht abgedeckte Stellen)
    for (const fz of [false, true]) {
      if (fz && !fuzzy) break;
      for (const [rid, begriffe] of db.regBegriffe) {
        for (const b of begriffe) {
          for (const f of termTreffer(tokens, b, fz, lex)) {
            if (f[2] && (regHits.get(rid) ?? []).some((h) => h[0] <= f[0] && f[0] < h[1])) continue;
            eintragen(regHits, rid, f);
          }
        }
      }
      for (const [aid, begriffe] of db.artBegriffe) {
        for (const b of begriffe) {
          for (const f of termTreffer(tokens, b, fz, lex)) {
            if (f[2] && (artHits.get(aid) ?? []).some((h) => h[0] <= f[0] && f[0] < h[1])) continue;
            eintragen(artHits, aid, f);
          }
        }
      }
      for (const ix of db.idx) {
        const cid = ix.c.id;
        for (const p of ix.phrasen) {
          for (const [s, e, f] of termTreffer(tokens, p, fz, lex)) {
            if (f && hits.some((h) => h.q === "phrase" && h.cid === cid && h.s <= s && s < h.e)) continue;
            if (!f || !hits.some((h) => h.q === "phrase" && h.s < e && s < h.e)) {
              const sc = 10 + 2 * (p === "" ? 0 : p.split(" ").length) - (f ? 2 : 0);
              add(sc, cid, s, e, "phrase", !f ? "hoch" : "mittel");
            }
          }
        }
        for (const k of ix.kombinationen) {
          const R = regHits.get(k.region) ?? [];
          const A = artHits.get(k.art) ?? [];
          let best: { d: number; a: number; b: number; f: boolean } | null = null;
          for (const [rs, re, rf] of R) {
            for (const [as, ae, af] of A) {
              const d = Math.max(rs, as) - Math.min(re, ae);
              if (d <= 3) {
                if (best === null || d < best.d) best = { d, a: Math.min(rs, as), b: Math.max(re, ae), f: rf || af };
              }
            }
          }
          if (best) add(6 - (best.f ? 1 : 0), cid, best.a, best.b, "kombi", "mittel");
        }
      }
    }

    // Region + Schmerz -> Auffang-Beschwerde; reine Region -> Auffang (niedrig)
    const schmerz = artHits.get("schmerz") ?? [];
    for (const [rid, hs] of regHits) {
      const gen = db.reg.get(rid)?.generisch_condition;
      if (!gen) continue;
      for (const [s, e] of hs) {
        const near = schmerz.filter((a) => Math.max(s, a[0]) - Math.min(e, a[1]) <= 4);
        if (near.length) {
          add(5, gen, Math.min(s, near[0]![0]), Math.max(e, near[0]![1]), "generisch", "mittel");
        } else if (tokens.length <= 4 && ![...artHits].some(([a, l]) => l.length > 0 && a !== "schmerz")) {
          add(3, gen, s, e, "region", "niedrig");
        }
      }
    }

    // Überlappung: niedrigerer Score fällt weg, wenn höherer Score denselben Bereich belegt (anderes Condition-ID)
    hits.sort((a, b) => b.score - a.score);
    const keep: Hit[] = [];
    for (const h of hits) {
      let drop = false;
      for (const k of keep) {
        if (k.cid !== h.cid && k.s < h.e && h.s < k.e && k.score > h.score) {
          drop = true;
          break;
        }
        if (k.cid === h.cid) {
          drop = true; // eine Beschwerde nur einmal je Abschnitt
          break;
        }
      }
      if (!drop) keep.push(h);
    }

    // Verneinung
    let final: Hit[] = [];
    for (const h of keep) {
      const vor = tokens.slice(Math.max(0, h.s - fenster), h.s);
      const nach = tokens.slice(h.e, h.e + 3).filter((t) => !FUELLER.has(t)).slice(0, 1);
      const innen = h.sicher !== "hoch" ? tokens.slice(h.s, h.e) : [];
      if (vor.some((t) => neg.has(t)) || nach.some((t) => negNach.has(t)) || innen.some((t) => neg.has(t))) continue;
      final.push(h);
    }

    // Art ohne Region (Frage "Wo?")
    if (final.length === 0) {
      for (const [aid, hs] of artHits) {
        if (aid === "schmerz" || hs.length === 0) continue;
        const art = lex.arten[aid]!;
        if (regHits.size === 0 && art.ohne_region_optionen && art.ohne_region_optionen.length > 0) {
          const s = hs[0]![0];
          const vor = tokens.slice(Math.max(0, s - fenster), s);
          if (!vor.some((t) => neg.has(t))) {
            regionOhne.push({ art: aid, frage: art.ohne_region_fragen ?? null, optionen: art.ohne_region_optionen });
          }
        }
      }
    }
    // Übernahme der Art aus dem vorigen Abschnitt, wenn nur die Region genannt wird ("Arthrose Knie und Hüfte")
    if (letzteArt && final.length === 0 && regHits.size > 0 && ![...artHits.values()].some((l) => l.length > 0)) {
      for (const [rid, hs] of regHits) {
        for (const ix of db.idx) {
          for (const k of ix.kombinationen) {
            if (k.region === rid && k.art === letzteArt) {
              final.push({ score: 4, cid: ix.c.id, s: hs[0]![0], e: hs[0]![1], q: "uebernahme", sicher: "niedrig" });
            }
          }
        }
      }
    }
    for (const a of ["arthrose", "bruch", "riss", "op"]) {
      if ((artHits.get(a) ?? []).length > 0) letzteArt = a;
    }

    // Seite: je Treffer das nächstliegende Seitenwort (<= 3 Wörter Abstand); sonst die einzige Seite des Abschnitts;
    // Abschnitt nur aus Seitenwörtern ("... rechts und links") ergänzt den letzten Treffer davor.
    const seitenPos = new Map<string, number[]>();
    for (const [sd, wset] of db.seitenWoerter) {
      const seitig = sd === "links" || sd === "rechts" ? new RegExp("^" + sd + "seitig\\w*$") : null;
      const ps: number[] = [];
      tokens.forEach((t, i) => {
        if (wset.has(t) || (seitig && seitig.test(t))) ps.push(i);
      });
      seitenPos.set(sd, ps);
    }
    const vorhanden = new Set<string>();
    for (const [sd, ps] of seitenPos) if (ps.length) vorhanden.add(sd);
    if (final.length === 0 && vorhanden.size > 0 && letzteTreffer !== null && tokens.every((t) => FUELLER.has(t) || db.seitenAlle.has(t))) {
      const z = alle.get(letzteTreffer)!;
      for (const sd of vorhanden) z.seiten.add(sd);
    }
    for (const h of final) {
      const ix = db.idxById.get(h.cid)!;
      let best: { d: number; sd: string } | null = null;
      for (const [sd, ps] of seitenPos) {
        for (const p of ps) {
          const d = p < h.s ? h.s - p - 1 : p - h.e;
          if (d <= 3 && (best === null || d < best.d)) best = { d, sd };
        }
      }
      let sdHit: Set<string>;
      if (best) sdHit = new Set([best.sd]);
      else if (vorhanden.size === 1) sdHit = new Set(vorhanden);
      else if (vorhanden.size > 0) sdHit = new Set(["beide"]);
      else sdHit = new Set();
      const vor: Record<string, string> = {};
      for (const fr of ix.c.rueckfragen) {
        for (const am of ix.frageRegex.get(fr) ?? []) {
          if (am.regex.test(sec) || am.regex.test(alleAbschnitte)) vor[fr.id] = am.option;
        }
      }
      const old = alle.get(h.cid);
      if (old === undefined || h.score > old.score) {
        const seiten = new Set(old?.seiten ?? []);
        for (const s of sdHit) seiten.add(s);
        alle.set(h.cid, { id: h.cid, score: h.score, seiten, sicherheit: h.sicher, quelle: h.q, vorbelegung: vor });
      } else {
        for (const s of sdHit) old.seiten.add(s);
      }
      letzteTreffer = h.cid;
    }
    final = [];
  }

  const treffer: Treffer[] = [];
  for (const z of alle.values()) {
    const sf = seiteFinal(!!db.cond.get(z.id)!.seitenbezogen, z.seiten);
    treffer.push({
      id: z.id,
      score: z.score,
      seite: sf.seite,
      rueckfrage_seite: sf.rueckfrage,
      sicherheit: z.sicherheit,
      quelle: z.quelle,
      vorbelegung: z.vorbelegung,
    });
  }
  treffer.sort((a, b) => b.score - a.score); // stabil: Gleichstand = Fundreihenfolge
  // Mehrdeutigkeit
  for (const t of treffer) {
    const c = db.cond.get(t.id)!;
    const amb = (c.erkennung.nicht_verwechseln_mit ?? []).filter((o) => alle.has(o) && alle.get(o)!.score >= t.score - 1);
    if (amb.length) t.meinst_du = amb;
  }
  return { treffer, rueckfragen_region: regionOhne, abschnitte: abschn };
}
