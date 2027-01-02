// Beschwerde erfassen (F1 Schritt 4, Profil → Beschwerden): Freitext oder Körperkarte → „Meinst du …?“ → Seite + Rückfragen
// (nie überspringbar, „Weiß ich nicht“ wertet streng) → Ergebnis mit Stopp-Bestätigung (F2) → speichern.
// Alle medizinischen Texte stammen aus dem Inhaltspaket (conditions.json); hier steht nur die Bedienung.
import { beschwerden } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { sage } from "../../lib/announce.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { banner, type BannerArt } from "../../components/banner.ts";
import { button } from "../../components/button.ts";
import { ersetzeKinder, auswahlGruppe, type AuswahlOption } from "./auswahl.ts";
import { koerperkarte, regionenZuMuskel, waehlbareRegionen } from "./koerperkarte.ts";
import {
  UNKLAR, MAX_FREITEXT, aufgeloest, auswirkung, beschwerdenFuerRegion, entwurfAusTreffer, entwurfAusZeile, fortschritt, hinweiseFuer,
  neuerEntwurf, setzeAntwort, speichere, type Cond, type Entwurf, type ProfilZeile, type Stufe,
} from "./logik.ts";

type Zustand =
  | { s: "eingabe"; text: string }
  | { s: "treffer"; text: string; erg: beschwerden.ErkennungsErgebnis }
  | { s: "nichts"; text: string; warn: beschwerden.Warnzeichen[] }
  | { s: "karte" }
  | { s: "regionen"; ids: string[] }
  | { s: "bereich"; id: string; seite: Entwurf["seite"] }
  | { s: "fragen"; e: Entwurf; vorher: Record<string, string> }
  | { s: "ergebnis"; e: Entwurf; vorher: Record<string, string> };

export interface ErfassenOptionen {
  inh: Inhalt;
  /** Vorhandene Beschwerde ändern bzw. neu bewerten (springt zu den Fragen) */
  zeile?: ProfilZeile;
  modus?: "aendern" | "neu-bewerten";
  /** Eingabe-Schritt vorbelegen (Onboarding) */
  beiFertig: (zeilenId: string) => void;
  beiAbbruch: () => void;
}

const ART: Record<Stufe, BannerArt> = { stopp: "danger", warnung: "caution", info: "info" };
const texteQuelle = (inh: Inhalt): Record<string, unknown> => ((inh.db?.quelle as unknown as { texte?: Record<string, unknown> } | undefined)?.texte ?? {}) as Record<string, unknown>;
const textAus = (inh: Inhalt, k: string): string => (typeof texteQuelle(inh)[k] === "string" ? (texteQuelle(inh)[k] as string) : "");

export function beschwerdeErfassen(o: ErfassenOptionen): HTMLElement {
  const { inh } = o;
  const db = inh.db;
  const wurzel = h("div", { class: "erfassen", "data-bereich": "erfassen" });
  if (!db) {
    wurzel.append(banner({ art: "caution", text: t("hinweis.engineFehlt") }), button({ label: t("beschw.abbrechen"), art: "sekundaer", onClick: o.beiAbbruch }));
    return wurzel;
  }
  const verlauf: Zustand[] = [];
  let z: Zustand = { s: "eingabe", text: "" };
  if (o.zeile && db.cond.has(o.zeile.condition_id)) {
    const e = entwurfAusZeile(o.zeile);
    const vorher: Record<string, string> = {};
    if (o.modus === "neu-bewerten") {
      Object.assign(vorher, aufgeloest(inh, db.cond.get(e.condId)!, e));
      e.antworten = {};
      e.unklar = new Set();
    }
    z = { s: "fragen", e, vorher };
  }

  const gehe = (neu: Zustand, merke = true): void => {
    if (merke) verlauf.push(z);
    z = neu;
    zeige();
    document.querySelector<HTMLElement>("main.inhalt")?.scrollTo({ top: 0 });
    wurzel.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  };
  const zurueck = (): void => {
    const v = verlauf.pop();
    if (!v) return o.beiAbbruch();
    z = v;
    zeige();
    wurzel.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  };
  const titel = (text: string): HTMLElement => h("h2", { class: "erf-titel", tabindex: -1 }, text);
  const nav = (...k: HTMLElement[]): HTMLElement => h("div", { class: "erf-nav" }, ...k);
  const zurueckKnopf = (): HTMLElement => button({ label: t("beschw.zurueck"), art: "sekundaer", onClick: zurueck });
  const hinweisTrainingsDoku = (): HTMLElement | null => {
    const x = textAus(inh, "physio_hinweis");
    return x ? h("p", { class: "caption erf-haftung" }, x) : null;
  };

  const waehleBeschwerde = (c: Cond, tr: beschwerden.Treffer | null, quelle: Entwurf["quelle"], seite: Entwurf["seite"] = null): void => {
    const e = tr ? entwurfAusTreffer(c, tr, quelle) : neuerEntwurf(c.id, quelle);
    if (!tr && seite && c.seitenbezogen) e.seite = seite;
    gehe({ s: "fragen", e, vorher: {} });
  };

  // ------------------------------------------------------------------ Schritte
  const eingabe = (zz: Extract<Zustand, { s: "eingabe" }>): void => {
    const feld = h("input", { type: "text", class: "feld-text", id: "erf-text", maxlength: MAX_FREITEXT, autocomplete: "off", enterkeyhint: "search", spellcheck: "false", placeholder: t("beschw.eingabe.platzhalter"), "aria-describedby": "erf-text-h" });
    feld.value = zz.text;
    const absenden = (): void => {
      const text = feld.value.trim().slice(0, MAX_FREITEXT);
      if (!text) {
        feld.focus();
        return;
      }
      const erg = beschwerden.erkenne(text, db); // nur beim Absenden (Auflage A4.1), nie je Tastendruck
      if (erg.treffer.length === 0) gehe({ s: "nichts", text, warn: erg.warnzeichen });
      else gehe({ s: "treffer", text, erg });
    };
    const form = h("form", { class: "erf-form", novalidate: true }, h("label", { for: "erf-text", class: "erf-label" }, t("beschw.eingabe.label")), feld, h("p", { class: "caption", id: "erf-text-h" }, t("beschw.eingabe.hilfe", { max: MAX_FREITEXT })), button({ label: t("beschw.eingabe.erkennen"), art: "primaer", voll: true }));
    form.querySelector(".btn")?.setAttribute("type", "submit");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      absenden();
    });
    const haeufig = ["knie", "wirbelsaeule", "schulter", "huefte", "nacken", "sprunggelenk"]
      .map((id) => waehlbareRegionen(db).find((r) => r.id === id))
      .filter((r): r is { id: string; name: string } => !!r);
    const chips = h("div", { class: "reihe erf-chips", role: "group", "aria-label": t("beschw.eingabe.haeufig") });
    for (const r of haeufig) {
      const b = h("button", { type: "button", class: "chip", "data-region": r.id }, r.name);
      b.addEventListener("click", () => gehe({ s: "bereich", id: r.id, seite: null }));
      chips.append(b);
    }
    ersetzeKinder(wurzel, 
      titel(t("beschw.eingabe.titel")),
      form,
      h("h3", {}, t("beschw.eingabe.oder")),
      chips,
      button({ label: t("beschw.eingabe.karte"), art: "sekundaer", voll: true, onClick: () => gehe({ s: "karte" }) }),
      hinweisTrainingsDoku(),
      nav(button({ label: t("beschw.abbrechen"), art: "ghost", onClick: o.beiAbbruch })),
    );
  };

  /** Warnzeichen aus dem Freitext (Brustschmerz, Lähmung …): Notruf-Fälle als „Stopp“, sonst „Vorsicht“. Text aus dem Inhaltspaket. */
  const warnBanner = (ws: beschwerden.Warnzeichen[]): HTMLElement[] =>
    ws.map((w) => banner(w.notruf ? { art: "danger", titel: t("beschw.stopp.wort"), text: w.text } : { art: "caution", text: w.text }));
  const bezugHinweis = (tr: beschwerden.Treffer): string =>
    tr.bezug === "fremd" ? t("beschw.treffer.fremd") : tr.bezug === "frueher" ? t("beschw.treffer.frueher") : tr.sicherheit === "niedrig" ? t("beschw.treffer.unsicher") : "";

  const treffer = (zz: Extract<Zustand, { s: "treffer" }>): void => {
    const liste = h("ul", { class: "erf-treffer" });
    const gesehen = new Set<string>();
    const kandidat = (c: Cond, tr: beschwerden.Treffer | null, seite: Entwurf["seite"], hinweis: string): HTMLElement => {
      const seiteText = c.seitenbezogen && seite && ["links", "rechts", "beide"].includes(seite) ? ` · ${t(`beschw.seite.${seite}` as never)}` : "";
      const b = h("button", { type: "button", class: "erf-kandidat", "data-cond": c.id }, h("span", { class: "erf-kandidat-name" }, c.name + seiteText), hinweis ? h("span", { class: "caption" }, hinweis) : null);
      b.addEventListener("click", () => waehleBeschwerde(c, tr, "freitext", seite));
      return h("li", {}, b);
    };
    const erste = zz.erg.treffer[0]!;
    for (const tr of zz.erg.treffer.slice(0, 3)) {
      const c = db.cond.get(tr.id);
      if (!c || gesehen.has(c.id)) continue;
      gesehen.add(c.id);
      liste.append(kandidat(c, tr, tr.rueckfrage_seite ? null : tr.seite, bezugHinweis(tr)));
      for (const alt of tr.meinst_du ?? []) {
        const ca = db.cond.get(alt);
        if (ca && !gesehen.has(ca.id)) {
          gesehen.add(ca.id);
          liste.append(kandidat(ca, null, tr.rueckfrage_seite ? null : tr.seite, t("beschw.treffer.oderMeinst")));
        }
      }
    }
    ersetzeKinder(wurzel, titel(t("beschw.treffer.titel")), ...warnBanner(zz.erg.warnzeichen), h("p", { class: "caption" }, t("beschw.treffer.eingabe", { text: zz.text })), liste);
    // grobe Treffer (nur Bereich erkannt): genauere Beschwerden des Bereichs anbieten
    const c0 = db.cond.get(erste.id);
    const reg = c0?.region?.[0];
    if (c0 && reg && (erste.quelle === "region" || erste.quelle === "generisch")) {
      const { liste: spez } = beschwerdenFuerRegion(db, reg);
      const l2 = h("ul", { class: "erf-treffer" });
      for (const c of spez) if (!gesehen.has(c.id)) l2.append(kandidat(c, null, erste.rueckfrage_seite ? null : erste.seite, ""));
      if (l2.children.length) wurzel.append(h("h3", {}, t("beschw.treffer.genauer")), l2);
    }
    wurzel.append(
      button({ label: t("beschw.treffer.nichts"), art: "sekundaer", voll: true, onClick: () => gehe({ s: "karte" }) }),
      nav(zurueckKnopf()),
    );
  };

  const kartenSeite = (kopf: Node[], zeigeZurueck = true): void => {
    ersetzeKinder(wurzel, 
      ...kopf,
      koerperkarte({
        inh,
        onMuskel: (m) => {
          const rs = regionenZuMuskel(db, m);
          if (rs.length === 1) gehe({ s: "bereich", id: rs[0]!.id, seite: null });
          else if (rs.length > 1) gehe({ s: "regionen", ids: rs.map((r) => r.id) });
        },
        onRegion: (id) => gehe({ s: "bereich", id, seite: null }),
      }),
      zeigeZurueck ? nav(zurueckKnopf()) : null,
    );
  };
  const nichts = (zz: Extract<Zustand, { s: "nichts" }>): void => {
    kartenSeite([titel(t("beschw.nichts.titel")), ...warnBanner(zz.warn), banner({ art: "info", text: t("beschw.nichts.text", { text: zz.text }) })]);
  };
  const karte = (): void => kartenSeite([titel(t("beschw.karte.seitenTitel"))]);

  const regionen = (zz: Extract<Zustand, { s: "regionen" }>): void => {
    const liste = h("ul", { class: "kk-liste" });
    for (const id of zz.ids) {
      const r = db.reg.get(id);
      if (!r) continue;
      const b = h("button", { type: "button", class: "kk-bereich", "data-region": id }, r.name);
      b.addEventListener("click", () => gehe({ s: "bereich", id, seite: null }));
      liste.append(h("li", {}, b));
    }
    ersetzeKinder(wurzel, titel(t("beschw.regionen.titel")), liste, nav(zurueckKnopf()));
  };

  const bereich = (zz: Extract<Zustand, { s: "bereich" }>): void => {
    const r = db.reg.get(zz.id);
    const { liste, allgemein } = beschwerdenFuerRegion(db, zz.id);
    const ul = h("ul", { class: "erf-treffer" });
    for (const c of liste) {
      const b = h("button", { type: "button", class: "erf-kandidat", "data-cond": c.id }, h("span", { class: "erf-kandidat-name" }, c.name));
      b.addEventListener("click", () => waehleBeschwerde(c, null, "koerperkarte"));
      ul.append(h("li", {}, b));
    }
    if (allgemein) {
      const b = h("button", { type: "button", class: "erf-kandidat erf-allgemein", "data-cond": allgemein.id }, h("span", { class: "erf-kandidat-name" }, t("beschw.bereich.nichtsDavon")), h("span", { class: "caption" }, allgemein.name));
      b.addEventListener("click", () => waehleBeschwerde(allgemein, null, "koerperkarte"));
      ul.append(h("li", {}, b));
    }
    ersetzeKinder(wurzel, titel(t("beschw.bereich.titel", { bereich: r?.name ?? zz.id })), h("p", { class: "caption" }, t("beschw.bereich.hilfe")), ul, nav(zurueckKnopf()));
  };

  const fragen = (zz: Extract<Zustand, { s: "fragen" }>): void => {
    const { e, vorher } = zz;
    const c = db.cond.get(e.condId)!;
    const fp = fortschritt(inh, c, e);
    const sm = (db.quelle as unknown as { seitenmodell?: { frage?: string; hilfe?: string; optionen?: { id: string; text: string }[] } }).seitenmodell;
    const bloecke: HTMLElement[] = [];
    const neuZeichnen = (fokus: string): void => {
      const y = document.querySelector<HTMLElement>("main.inhalt")?.scrollTop ?? 0;
      zeige();
      const m = document.querySelector<HTMLElement>("main.inhalt");
      if (m) m.scrollTop = y;
      wurzel.querySelector<HTMLElement>(`[data-fokus="${fokus}"]`)?.focus({ preventScroll: true });
    };
    if (c.seitenbezogen) {
      const opts: AuswahlOption[] = (sm?.optionen ?? [{ id: "links", text: "Links" }, { id: "rechts", text: "Rechts" }, { id: "beide", text: "Beide Seiten" }, { id: "unklar", text: "Weiß ich nicht" }]).map((x) => ({ id: x.id, text: x.text, unklar: x.id === "unklar" }));
      bloecke.push(
        auswahlGruppe({
          legende: sm?.frage ?? t("beschw.seite.frage"),
          hilfe: sm?.hilfe,
          optionen: opts,
          wert: e.seite,
          spalten: 2,
          schluessel: "seite",
          onWaehl: (id) => {
            e.seite = id as Entwurf["seite"];
            neuZeichnen(`seite:${id}`);
          },
        }),
      );
    }
    for (const f of fp.sichtbar) {
      const hatEigene = f.optionen.some((x) => x.unklar === true);
      const opts: AuswahlOption[] = f.optionen.map((x) => ({ id: x.id, text: x.text, unklar: x.unklar === true }));
      if (!hatEigene) opts.push({ id: UNKLAR, text: t("beschw.unklar"), unklar: true });
      const wert = e.unklar.has(f.id) ? UNKLAR : (e.antworten[f.id] ?? null);
      const vorherText = vorher[f.id] ? f.optionen.find((x) => x.id === vorher[f.id])?.text : undefined;
      const grp = auswahlGruppe({
        legende: f.frage,
        hilfe: f.hilfe,
        optionen: opts,
        wert,
        schluessel: f.id,
        onWaehl: (id) => {
          setzeAntwort(inh, c, e, f.id, id);
          sage(t("beschw.aktualisiert"));
          neuZeichnen(`${f.id}:${id}`);
        },
      });
      if (e.vorbelegt.has(f.id)) grp.append(h("p", { class: "caption erf-vorbelegt" }, t("beschw.vorbelegt")));
      if (vorherText) grp.append(h("p", { class: "caption erf-vorbelegt" }, t("beschw.vorher", { text: vorherText })));
      bloecke.push(grp);
    }
    const offen = fp.offen.length + (c.seitenbezogen && !e.seite ? 1 : 0);
    const weiter = button({
      label: t("beschw.weiter"),
      art: "primaer",
      voll: true,
      deaktiviert: offen > 0,
      hinweis: offen > 0 ? t("beschw.offen", { n: offen }) : undefined,
      onClick: () => gehe({ s: "ergebnis", e, vorher }),
    });
    const hatUnklar = e.unklar.size > 0 || e.seite === "unklar" || fp.sichtbar.some((f) => f.optionen.some((o) => o.unklar === true && e.antworten[f.id] === o.id));
    ersetzeKinder(wurzel, 
      titel(c.name),
      h("p", { class: "caption" }, t("beschw.fragen.hilfe")),
      ...bloecke,
      hatUnklar ? banner({ art: "info", text: textAus(inh, "unklar_hinweis") || t("beschw.unklarHinweis") }) : null,
      h("div", { class: "erf-weiter" }, weiter),
      nav(zurueckKnopf()),
    );
  };

  const ergebnis = (zz: Extract<Zustand, { s: "ergebnis" }>): void => {
    const { e } = zz;
    const c = db.cond.get(e.condId)!;
    const voll = aufgeloest(inh, c, e);
    const hin = hinweiseFuer(c, voll);
    const wirk = auswirkung(inh, c.id, voll, e.seite);
    const stopp = hin.filter((x) => x.stufe === "stopp");
    const bestaetigt = (id: string): boolean => !!e.stoppBestaetigt[id];
    const offenStopp = stopp.filter((x) => !bestaetigt(x.id)).length;
    const el: (Node | null)[] = [titel(t("beschw.ergebnis.titel")), h("p", { class: "erf-name" }, c.name + (c.seitenbezogen && e.seite && e.seite !== "unklar" ? ` · ${t(`beschw.seite.${e.seite}` as never)}` : c.seitenbezogen ? ` · ${t("beschw.seite.beide")}` : ""))];
    for (const x of hin) {
      const b = banner({ art: ART[x.stufe], text: x.text, titel: x.stufe === "stopp" ? t("beschw.stopp.wort") : undefined });
      b.dataset["stufe"] = x.stufe;
      if (x.stufe === "stopp") {
        const an = bestaetigt(x.id);
        const k = h("button", { type: "button", class: "chip erf-bestaetigen", "aria-pressed": String(an), "data-stopp": x.id }, an ? t("beschw.stopp.bestaetigt") : t("beschw.stopp.bestaetigen"));
        k.addEventListener("click", () => {
          if (bestaetigt(x.id)) delete e.stoppBestaetigt[x.id];
          else e.stoppBestaetigt[x.id] = Date.now();
          zeige();
          wurzel.querySelector<HTMLElement>(`[data-stopp="${CSS.escape(x.id)}"]`)?.focus({ preventScroll: true });
        });
        b.querySelector(".banner-text")?.append(h("div", { class: "banner-aktionen" }, k));
      }
      el.push(b);
    }
    // Sichtbare Einschränkung der Übungsliste (F2)
    const aus = wirk.ausblenden;
    const zusammenfassung = h("section", { class: "karte erf-wirkung", "aria-labelledby": "erf-wirkung-t" }, h("h3", { id: "erf-wirkung-t" }, t("beschw.ergebnis.liste")), h("p", { "data-info": "wirkung" }, t("beschw.ergebnis.wirkung", { vorsicht: wirk.vorsicht.length, aus: aus.length, gesamt: wirk.gesamt })));
    if (aus.length) {
      const namen = aus.map((id) => inh.byId.get(id)?.kurzname ?? inh.byId.get(id)?.name ?? id);
      const det = h("details", { class: "erf-details" }, h("summary", {}, t("beschw.ergebnis.zeigeAus", { n: aus.length })), h("p", { class: "caption erf-namen" }, namen.join(", ")));
      zusammenfassung.append(det, h("p", { class: "caption" }, textAus(inh, "ausblenden_hinweis")));
    }
    el.push(zusammenfassung);
    const wz = ((texteQuelle(inh)["warnzeichen_allgemein"] as string[] | undefined) ?? []).filter((x) => typeof x === "string");
    if (wz.length) {
      el.push(h("details", { class: "erf-details karte" }, h("summary", {}, textAus(inh, "warnzeichen_einleitung") || t("beschw.ergebnis.warnzeichen")), h("ul", { class: "erf-warn" }, ...wz.map((x) => h("li", {}, x)))));
    }
    el.push(hinweisTrainingsDoku());
    const speichern = button({
      label: o.zeile && o.modus ? t("beschw.speichern.aendern") : t("beschw.speichern.neu"),
      art: "akzent",
      voll: true,
      deaktiviert: offenStopp > 0,
      hinweis: offenStopp > 0 ? t("beschw.stopp.offen", { n: offenStopp }) : undefined,
      onClick: () => {
        const id = speichere(inh, e, o.zeile?.id);
        o.beiFertig(id);
      },
    });
    el.push(h("div", { class: "erf-weiter" }, speichern), nav(zurueckKnopf()));
    ersetzeKinder(wurzel, ...(el.filter(Boolean) as Node[]));
  };

  function zeige(): void {
    switch (z.s) {
      case "eingabe": return eingabe(z);
      case "treffer": return treffer(z);
      case "nichts": return nichts(z);
      case "karte": return karte();
      case "regionen": return regionen(z);
      case "bereich": return bereich(z);
      case "fragen": return fragen(z);
      case "ergebnis": return ergebnis(z);
    }
  }
  zeige();
  return wurzel;
}
