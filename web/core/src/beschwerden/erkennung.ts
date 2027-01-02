// Freitext-Erkennung: Port von erkenne() (tools/conditions_engine.py). Die Reihenfolge der Treffer (Score absteigend, bei
// Gleichstand Fundreihenfolge) und alle Zwischenschritte sind Teil des Vertrags (Golden: erkennung.json).
import type { BeschwerdenDb } from "./db.ts";
import { norm, normKeep } from "./norm.ts";
import { type Fund, MAX_FUZZY_TOKEN, sucher } from "./treffer.ts";
import type { Beschwerde, ErkennungsErgebnis, RueckfrageRegion, SeiteWert, Sicherheit, Treffer, TrefferBezug, TrefferQuelle, Warnzeichen } from "./typen.ts";

const SEITIG = { links: /^linksseitig\w*$/, rechts: /^rechtsseitig\w*$/ };
const FUELLER = new Set(["ist", "sind", "war", "waren", "wieder", "alles", "komplett", "voellig", "ganz", "total", "sehr"]);
/** Verneinung NACH dem Treffer mit Hilfsverb dazwischen ("Bluthochdruck habe ich keinen") – wie VERB_NACH usw. in Python. */
const VERB_NACH = new Set(["habe", "hab", "hatte", "hatten", "haben", "hat"]);
const FUELLER_NACH = new Set([...FUELLER, ...VERB_NACH, "ich", "bisher", "noch", "zum", "glueck"]);
const NEG_NACH_VERB = new Set(["kein", "keine", "keinen", "keiner", "keines", "keinem", "nie", "niemals"]);

const woerter = (s: string): string[] => s.split(" ").filter((x) => x !== "");

/** Regex (Flag "g") trifft `text` an einer Stelle ohne Verneinung davor (Fenster) und ohne Fremdbezug im selben Abschnitt davor. */
export function musterTrifft(rx: RegExp, text: string, neg: Set<string>, fenster: number, fremd: RegExp[] = []): boolean {
  for (const m of text.matchAll(rx)) {
    const davor = text.slice(0, m.index);
    if (woerter(davor).slice(-fenster).some((t) => neg.has(t))) continue;
    const abschnittDavor = davor.slice(davor.lastIndexOf("|") + 1);
    if (fremd.some((f) => f.test(abschnittDavor))) continue;
    return true;
  }
  return false;
}

/** "Bluthochdruck habe ich keinen", "… hab ich nicht mehr": höchstens 3 Füllwörter (mit Hilfsverb), dann kein/nie bzw. "nicht (mehr)" am Ende. */
function negNachVerb(rest: string[]): boolean {
  let i = 0;
  while (i < rest.length && i < 3 && FUELLER_NACH.has(rest[i]!)) i++;
  if (i === rest.length || !rest.slice(0, i).some((t) => VERB_NACH.has(t))) return false;
  const t = rest[i]!;
  const danach = rest.slice(i + 1);
  return NEG_NACH_VERB.has(t) || (t === "nicht" && (danach.length === 0 || (danach.length === 1 && danach[0] === "mehr")));
}

/** 'fremd' ("Meine Mutter hat Diabetes"), 'frueher' ("früher Asthma", "… ist seit Jahren weg") oder null. */
function bezugVon(tokens: string[], s: number, e: number, folgend: string[], db: BeschwerdenDb): TrefferBezug | null {
  const vor = tokens.slice(0, s).join(" ");
  if (db.bezug.fremd.some((r) => r.test(vor))) return "fremd";
  const nach = [...tokens.slice(e), ...folgend].join(" ");
  if (db.bezug.frueher.some((r) => r.test(vor)) || db.bezug.ausgeheilt.some((r) => musterTrifft(r, nach, db.neg, db.fenster))) return "frueher"; // "nie ganz weg" zählt nicht
  return null;
}

/** Warnzeichen im Text, je Eintrag höchstens einmal, in Datenreihenfolge (wie warnzeichen() in Python). */
function warnzeichenVon(abschn: string[], db: BeschwerdenDb): Warnzeichen[] {
  const voll = abschn.join(" | ");
  const out: Warnzeichen[] = [];
  for (const w of db.warnzeichen) {
    if (w.muster.some((m) => musterTrifft(m, voll, db.neg, db.fenster, db.bezug.fremd))) out.push({ id: w.id, text: w.text, notruf: w.notruf });
  }
  return out;
}

export { MAX_FUZZY_TOKEN };

/** A4.1: Eingabe wird auf diese Zeichenzahl (Unicode-Codepoints, wie Python) abgeschnitten. */
export const MAX_EINGABE = 200;
/** Lange Sätze (WP16-F2): sichere Fundstellen = exakt oder Tippfehler in Begriffen ab dieser Länge (Region / Art). */
export const SATZ_REGION_MIN = 8;
export const SATZ_ART_MIN = 9;
interface Hit {
  score: number;
  cid: string;
  s: number;
  e: number;
  q: TrefferQuelle;
  sicher: Sicherheit;
}

/** Zerlegt den Text an Trennern (Komma, „und“, …) in normalisierte Abschnitte. */
export function abschnitte(text: string, db: BeschwerdenDb): string[] {
  let t = " " + normKeep(text) + " ";
  for (const rx of db.redewendungen) t = t.replace(rx, " ");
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
  /** Abschnitt des Treffers (Vorbelegung am Ende) */
  ai: number;
  bezug: TrefferBezug | null;
}

/** Seite eines Treffers [s, e): nächstliegendes Seitenwort (<= 3 Wörter Abstand), sonst die einzige Seite des Abschnitts. */
function seitenFuer(s: number, e: number, seitenPos: Map<string, number[]>, vorhanden: Set<string>): Set<string> {
  let best: { d: number; sd: string } | null = null;
  for (const [sd, ps] of seitenPos) {
    for (const p of ps) {
      const d = p < s ? s - p - 1 : p - e;
      if (d <= 3 && (best === null || d < best.d)) best = { d, sd };
    }
  }
  if (best) return new Set([best.sd]);
  if (vorhanden.size === 1) return new Set(vorhanden);
  if (vorhanden.size > 0) return new Set(["beide"]);
  return new Set();
}

/** Treffer übernehmen: eigener Treffer vor Fremd-/Früher-Bezug, dann höherer Score ersetzt (Seiten vereinigt), sonst nur
 *  die Seiten ergänzen. `belegung` merkt nur sichere Treffer (nicht "niedrig") je Abschnitt (Vorbelegung). */
function eintragen(
  alle: Map<string, Zwischen>, belegung: Map<number, Set<string>>, cid: string, score: number, sdHit: Set<string>,
  sicher: Sicherheit, q: TrefferQuelle, ai: number, bezug: TrefferBezug | null = null,
): void {
  if (sicher !== "niedrig") {
    const b = belegung.get(ai);
    if (b) b.add(cid);
    else belegung.set(ai, new Set([cid]));
  }
  const old = alle.get(cid);
  const neuEigen = bezug === null;
  const altEigen = old?.bezug === null;
  if (old === undefined || (neuEigen && !altEigen) || (neuEigen === altEigen && score > old.score)) {
    const seiten = new Set(old?.seiten ?? []);
    for (const x of sdHit) seiten.add(x);
    alle.set(cid, { id: cid, score, seiten, sicherheit: bezug ? "niedrig" : sicher, quelle: q, ai, bezug });
  } else {
    for (const x of sdHit) old.seiten.add(x);
  }
}

/** Antworten aus dem Text: eigener Abschnitt, dann der übrige Text ohne Abschnitte mit sicheren Treffern einer anderen
 *  Körperregion; verneinte Fundstellen zählen nicht; je Frage gilt der letzte passende Eintrag (wie _vorbelegung in Python). */
function vorbelegung(c: Beschwerde, ai: number, abschn: string[], belegung: Map<number, Set<string>>, db: BeschwerdenDb): Record<string, string> {
  const ix = db.idxById.get(c.id)!;
  const sec = abschn[ai]!;
  const teile: string[] = [];
  abschn.forEach((a, j) => {
    if (j === ai || [...(belegung.get(j) ?? [])].every((x) => [...db.idxById.get(x)!.regionen].some((r) => ix.regionen.has(r)))) teile.push(a);
  });
  const rest = teile.join(" ");
  const vor: Record<string, string> = {};
  for (const fr of c.rueckfragen) {
    for (const am of ix.frageRegex.get(fr) ?? []) {
      if (musterTrifft(am.regex, sec, db.neg, db.fenster) || musterTrifft(am.regex, rest, db.neg, db.fenster)) vor[fr.id] = am.option;
    }
  }
  return vor;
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
  const belegung = new Map<number, Set<string>>(); // Abschnitt -> Beschwerden mit sicherem Treffer dort (Vorbelegung)
  const regionOhne: RueckfrageRegion[] = [];
  let letzteArt: string | null = null;
  let letzteTreffer: string | null = null;

  const suche = sucher(db);
  const LEER: Fund[] = [];
  /** Regionen des vorigen Abschnitts ohne Beschwerdewort (Nachbarabschnitt) */
  let offen: { rid: string; sd: Set<string>; sec: string }[] = [];

  for (let ai = 0; ai < abschn.length; ai++) {
    const sec = abschn[ai]!;
    const tokens = sec.split(" ");
    const hits: Hit[] = [];
    const add = (score: number, cid: string, s: number, e: number, q: TrefferQuelle, sicher: Sicherheit): void => {
      hits.push({ score, cid, s, e, q, sicher });
    };
    const regHits = new Map<string, Fund[]>();
    const artHits = new Map<string, Fund[]>();
    // sichere Fundstellen [s, e] für lange Sätze (SATZ_REGION_MIN / SATZ_ART_MIN)
    const regStark = new Map<string, [number, number][]>();
    const artStark = new Map<string, [number, number][]>();
    const anhaengen = <T>(m: Map<string, T[]>, id: string, f: T): void => {
      const l = m.get(id);
      if (l) l.push(f);
      else m.set(id, [f]);
    };

    // Begriffe sammeln (exakt zuerst, dann Tippfehler für nicht abgedeckte Stellen)
    const gefunden = suche(tokens);
    for (const fz of [false, true]) {
      if (fz && !fuzzy) break;
      const funde = fz ? gefunden.alle : gefunden.exakt;
      if (funde.size === 0) continue; // nichts gefunden: auch Kombinationen bleiben leer
      for (const [rid, begriffe] of db.regBegriffe) {
        for (const b of begriffe) {
          for (const f of funde.get(b) ?? LEER) {
            if (f[2] && (regHits.get(rid) ?? []).some((h) => h[0] <= f[0] && f[0] < h[1])) continue;
            anhaengen(regHits, rid, f);
            if (!f[2] || b.length >= SATZ_REGION_MIN) anhaengen(regStark, rid, [f[0], f[1]] as [number, number]);
          }
        }
      }
      for (const [aid, begriffe] of db.artBegriffe) {
        for (const b of begriffe) {
          for (const f of funde.get(b) ?? LEER) {
            if (f[2] && (artHits.get(aid) ?? []).some((h) => h[0] <= f[0] && f[0] < h[1])) continue;
            anhaengen(artHits, aid, f);
            if (!f[2] || b.length >= SATZ_ART_MIN) anhaengen(artStark, aid, [f[0], f[1]] as [number, number]);
          }
        }
      }
      for (const ix of db.idx) {
        const cid = ix.c.id;
        for (const p of ix.phrasen) {
          for (const [s, e, f] of funde.get(p) ?? LEER) {
            if (f && hits.some((h) => h.q === "phrase" && h.cid === cid && h.s <= s && s < h.e)) continue;
            if (!f || !hits.some((h) => h.q === "phrase" && h.s < e && s < h.e)) {
              const sc = 10 + 2 * (p === "" ? 0 : p.split(" ").length) - (f ? 2 : 0);
              add(sc, cid, s, e, "phrase", !f ? "hoch" : "mittel");
            }
          }
        }
        if (regHits.size === 0 || artHits.size === 0) continue;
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

    // Langer Satz (WP16-F2): freie Region + freies Beschwerdewort (Art oder Hinweis) im selben Abschnitt, auch weiter
    // auseinander. Nur sichere Fundstellen; Ergebnis "niedrig". Kombination vor Auffang-Beschwerde, dann kürzester Abstand.
    const belegt = (s: number, e: number): boolean => hits.some((h) => h.s < e && s < h.e);
    const ind: [number, number, string | null][] = [];
    for (const [aid, hs] of artStark) for (const [s, e] of hs) ind.push([s, e, aid]);
    tokens.forEach((tk, i) => {
      if (db.hinweise.has(tk)) ind.push([i, i + 1, null]);
    });
    const freiInd = ind.filter((x) => !belegt(x[0], x[1]));
    if (regStark.size > 0 && freiInd.length > 0) {
      const neu: { cid: string; s: number; e: number; q: TrefferQuelle }[] = [];
      for (const [rid, hs] of regStark) {
        if (hits.some((h) => (db.cond.get(h.cid)!.region ?? []).includes(rid))) continue; // Region schon abgedeckt ("Meniskus im Knie …")
        const gen = db.reg.get(rid)?.generisch_condition;
        let best: { k0: number; k1: number; k2: number; cid: string; s: number; e: number; q: TrefferQuelle } | null = null;
        for (const [s, e] of hs) {
          if (belegt(s, e)) continue;
          for (const [a, b, aid] of freiInd) {
            const kc = aid ? db.kombi.get(rid + "|" + aid) : undefined;
            const ziel = kc ?? gen;
            if (!ziel) continue;
            const k0 = kc ? 0 : 1;
            const k1 = Math.max(s, a) - Math.min(e, b);
            const k2 = Math.min(s, a);
            if (best === null || k0 < best.k0 || (k0 === best.k0 && (k1 < best.k1 || (k1 === best.k1 && k2 < best.k2)))) {
              best = { k0, k1, k2, cid: ziel, s: Math.min(s, a), e: Math.max(e, b), q: kc ? "kombi" : "generisch" };
            }
          }
        }
        if (best) neu.push(best);
      }
      for (const x of neu) add(4, x.cid, x.s, x.e, x.q, "niedrig");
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
      let nach = tokens.slice(h.e, h.e + 3).filter((t) => !FUELLER.has(t)).slice(0, 1);
      if (h.sicher === "niedrig" && h.e === tokens.length && ai + 1 < abschn.length) {
        // unsicherer Treffer am Abschnittsende: Verneinung im nächsten Abschnitt ("Knie war mal verletzt, ist aber gesund")
        nach = abschn.slice(ai + 1).flatMap((x) => x.split(" ")).filter((t) => !FUELLER.has(t)).slice(0, 1);
      }
      const innen = h.sicher !== "hoch" ? tokens.slice(h.s, h.e) : [];
      const wederNoch = vor.includes("noch") && tokens.slice(0, h.s).includes("weder"); // "weder Rückenprobleme noch Knieprobleme"
      if (vor.some((t) => neg.has(t)) || wederNoch || nach.some((t) => negNach.has(t)) || innen.some((t) => neg.has(t)) || negNachVerb(tokens.slice(h.e))) continue;
      final.push(h);
    }

    // Nachbarabschnitt (WP16-F2): "… mein linkes Knie, es sticht dann innen" – der vorige Abschnitt nennt nur die Region,
    // dieser nur das Beschwerdewort (ohne Region, ohne eigenen Treffer, ohne Verneinung).
    let nachbar = false;
    if (offen.length > 0 && hits.length === 0 && regHits.size === 0 && ind.length > 0 && !tokens.some((t) => neg.has(t) || negNach.has(t))) {
      const sortiert = [...ind].sort((a, b) => a[0] - b[0]);
      for (const o of offen) {
        let kc: string | undefined;
        for (const x of sortiert) {
          const k = x[2] ? db.kombi.get(o.rid + "|" + x[2]) : undefined;
          if (k) {
            kc = k;
            break;
          }
        }
        const ziel = kc ?? db.reg.get(o.rid)?.generisch_condition;
        if (!ziel) continue;
        eintragen(alle, belegung, ziel, 4, o.sd, "niedrig", kc ? "kombi" : "generisch", ai - 1);
        letzteTreffer = ziel;
        nachbar = true;
      }
    }

    // Art ohne Region (Frage "Wo?")
    if (final.length === 0 && !nachbar) {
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
      const seitig = sd === "links" || sd === "rechts" ? SEITIG[sd] : null;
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
    const folgend = abschn.slice(ai + 1).flatMap((x) => x.split(" ")).slice(0, 8); // "…, der ist aber komplett ausgeheilt"
    for (const h of final) {
      const bezug = bezugVon(tokens, h.s, h.e, folgend, db);
      eintragen(alle, belegung, h.cid, h.score, seitenFuer(h.s, h.e, seitenPos, vorhanden), h.sicher, h.q, ai, bezug);
      letzteTreffer = h.cid;
    }
    final = [];
    // Für den nächsten Abschnitt: Regionen ohne Treffer und ohne Beschwerdewort merken (Nachbarabschnitt)
    offen = [];
    if (hits.length === 0 && ind.length === 0) {
      for (const [rid, hs] of regStark) {
        if (db.reg.get(rid)?.generisch_condition) offen.push({ rid, sd: seitenFuer(hs[0]![0], hs[0]![1], seitenPos, vorhanden), sec });
      }
    }
  }

  const treffer: Treffer[] = [];
  for (const z of alle.values()) {
    const c = db.cond.get(z.id)!;
    const sf = seiteFinal(!!c.seitenbezogen, z.seiten);
    const t: Treffer = {
      id: z.id,
      score: z.score,
      seite: sf.seite,
      rueckfrage_seite: sf.rueckfrage,
      sicherheit: z.sicherheit,
      quelle: z.quelle,
      vorbelegung: vorbelegung(c, z.ai, abschn, belegung, db),
    };
    if (z.bezug) t.bezug = z.bezug;
    treffer.push(t);
  }
  // eigene Treffer vor Fremd-/Früher-Bezug, dann Score absteigend; stabil: Gleichstand = Fundreihenfolge
  treffer.sort((a, b) => (a.bezug ? 1 : 0) - (b.bezug ? 1 : 0) || b.score - a.score);
  // Mehrdeutigkeit
  for (const t of treffer) {
    const c = db.cond.get(t.id)!;
    const amb = (c.erkennung.nicht_verwechseln_mit ?? []).filter((o) => alle.has(o) && alle.get(o)!.score >= t.score - 1);
    if (amb.length) t.meinst_du = amb;
  }
  return { treffer, rueckfragen_region: regionOhne, abschnitte: abschn, warnzeichen: warnzeichenVon(abschn, db) };
}
