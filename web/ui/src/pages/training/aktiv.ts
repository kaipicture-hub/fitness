// Aktives Training (WP10c, IA F3): Fokus-Modus mit einer Übung, Satztabelle für alle Tracking-Typen, Pausentimer,
// PR-Toast, Schmerz-Frage, Beschwerden-Hinweis. Zustand liegt im Store; Neuladen/App-Kill stellt es wieder her.
import { gruppenMarke, gruppeVon, gruppenWort } from "./gruppe.ts";
import { anzeigeSatz, anstrengungText, anzeigeZuKg, dauerText, gewichtText, kgZuAnzeige, scheibenFuerSatz, suche, zahlDe, type TrackingTyp, type PrTreffer } from "@fitness/core";
import { inhaltsBasis, ladePose, muskelnVon } from "@fitness/render";
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { sage } from "../../lib/announce.ts";
import { beschwerdenSicht, appStore, aktuellerOrt, habeVon, setzeUebungsEinst, uebungsEinst } from "../../lib/app.ts";
import { ladeInhalt, type Inhalt, type UiUebung } from "../../lib/inhalt.ts";
import { coachingAktiv, setzeCoaching, sprich } from "../../lib/coaching.ts";
import { button } from "../../components/button.ts";
import { banner, type BannerAktion } from "../../components/banner.ts";
import { leerZustand } from "../../components/leer.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { segment } from "../../components/segment.ts";
import { stepper } from "../../components/stepper.ts";
import { toast } from "../../components/toast.ts";
import { clipKarteA } from "../../components/clipstage.ts";
import { formatZahl } from "../../lib/zahl.ts";
import { profilVon } from "../uebungen/verlauf.ts";
import { gruende, statusWort } from "../uebungen/anzeige.ts";
import {
  FELDER, aendereSatz, aktivesWorkout, einstellung, feldDef, lbSchritt, fuegeUebungHinzu, legeSatzAn, oeffneSatz, prKarte, saetzeVon, scheibenKonfig,
  schliesseSatz, vorherSaetze, workoutUebungen, type Feld,
} from "./logik.ts";
import { aendereUm, beendePause, beiPause, pauseZustand, restS, starteAuto, timerAdapter } from "./pause.ts";
import { zeigeZusammenfassung } from "./zusammenfassung.ts";

type Zeile = Record<string, any>;
const IDX_KEY = "fit.training.idx";
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export const uhr = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(s / 3600);
  return hh > 0 ? `${hh}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : mmss(s);
};

export function seiteTraining(): HTMLElement {
  const wurzel = h("div", { class: "seite seite-training", "data-seite": "training" });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  ladeInhalt().then(
    (inh) => baue(wurzel, inh),
    (err: unknown) => {
      wurzel.replaceChildren(h("p", { role: "alert" }, t("liste.fehler", { fehler: String(err) })));
      wurzel.setAttribute("data-bereit", "fehler");
    },
  );
  return wurzel;
}

function satzNummer(saetze: Zeile[], z: Zeile): string {
  if (z["satz_typ"] === "aufwaerm") return "W";
  if (z["satz_typ"] === "drop") return "D";
  if (z["satz_typ"] === "failure") return "F";
  return String(saetze.filter((s) => s["satz_typ"] === "arbeit" && s["position"] <= z["position"]).length || 1);
}

function baue(wurzel: HTMLElement, inh: Inhalt): void {
  const w0 = aktivesWorkout();
  if (!w0) {
    wurzel.replaceChildren(leerZustand({ icon: "heute", text: t("training.keins"), aktion: t("training.zuHeute"), onAktion: () => navigiere("/heute") }));
    wurzel.setAttribute("data-bereit", "1");
    return;
  }
  const wid: string = w0["id"];
  const einheit = einstellung<"kg" | "lb">("einheit");
  let idx = Number(sessionStorage.getItem(IDX_KEY + wid) ?? localStorage.getItem(IDX_KEY + wid) ?? 0) || 0;
  let aktivId: string | null = null;
  let zuletztFertig: string | null = null;
  let scrolleAktiv = false;
  const clipCache = new Map<string, HTMLElement>();
  const clipOffen = new Set<string>();
  const sicht = (): ReturnType<typeof beschwerdenSicht> => beschwerdenSicht(inh);

  const titelUhr = h("span", { class: "tr-uhr", "data-feld": "uhr", role: "timer", "aria-label": t("training.dauer") });
  const kopf = h("header", { class: "tr-kopf" });
  const band = h("div", { class: "tr-band", role: "group", "aria-label": t("training.fortschritt") });
  const koerper = h("div", { class: "tr-koerper" });
  const fuss = h("footer", { class: "tr-fuss" });
  wurzel.replaceChildren(kopf, band, koerper, fuss);

  const liste = (): Zeile[] => workoutUebungen(wid);
  const aktuelle = (): Zeile | undefined => liste()[Math.min(idx, Math.max(0, liste().length - 1))];
  const merke = (): void => { try { localStorage.setItem(IDX_KEY + wid, String(idx)); } catch { /* egal */ } };
  const ladeX = (wu: Zeile | undefined): UiUebung | undefined => (wu ? inh.byId.get(wu["uebung_id"]) : undefined);
  const gehe = (i: number): void => {
    const n = liste().length;
    if (n === 0) return;
    idx = Math.min(n - 1, Math.max(0, i));
    aktivId = null;
    merke();
    zeichne();
    const wu = aktuelle(), x = ladeX(wu);
    if (x) sage(t("training.uebungAnsage", { n: idx + 1, von: n, name: x.name }));
    if (x) sprich(x.name);
    document.querySelector<HTMLElement>("main.inhalt")?.scrollTo({ top: 0 });
  };

  // ---------------------------------------------------------------- Kopf + Band
  const zeichneKopf = (): void => {
    const w = appStore().hole("workouts", wid) as Zeile | undefined;
    const minimieren = h("a", { class: "tr-icon", href: "#/heute", "aria-label": t("training.minimieren"), "data-aktion": "minimieren" }, icon("zurueck", 24));
    const beenden = button({ label: t("training.beenden"), art: "primaer", onClick: () => beendeDialog() });
    beenden.classList.add("tr-beenden");
    kopf.replaceChildren(minimieren, h("div", { class: "tr-titel" }, h("strong", {}, w?.["name"] || t("training.freiesTraining")), titelUhr), beenden);
    tickeUhr();
  };
  const tickeUhr = (): void => {
    const w = appStore().hole("workouts", wid) as Zeile | undefined;
    if (w) titelUhr.textContent = uhr(Date.now() - (w["gestartet_am"] as number));
  };
  const zeichneBand = (): void => {
    const l = liste();
    band.replaceChildren(...l.map((wu, i) => {
      const sz = saetzeVon(wu["id"]);
      const fertig = sz.length > 0 && sz.every((z) => z["erledigt"] === true);
      const teil = sz.some((z) => z["erledigt"] === true);
      const x = ladeX(wu);
      const b = h("button", { type: "button", class: `tr-seg${i === idx ? " tr-seg-aktiv" : ""}${fertig ? " tr-seg-fertig" : teil ? " tr-seg-teil" : ""}`, "aria-label": t("training.segment", { n: i + 1, name: x?.name ?? "", fertig: fertig ? t("training.fertig") : teil ? t("training.begonnen") : t("training.offen") }), "aria-current": i === idx ? "true" : null });
      b.addEventListener("click", () => gehe(i));
      return b;
    }));
  };

  // ---------------------------------------------------------------- Beenden
  const beendeDialog = (): void => {
    void zeigeZusammenfassung(inh, wid, () => { try { localStorage.removeItem(IDX_KEY + wid); } catch { /* egal */ } beendePause(); navigiere("/heute"); });
  };

  // ---------------------------------------------------------------- Banner (Beschwerden)
  const hinweis = (x: UiUebung, wu: Zeile): HTMLElement | null => {
    const s = sicht();
    if (inh.db === null) return banner({ art: "caution", text: t("hinweis.engineFehlt") });
    if (!s.aktiv) return null;
    const st = s.status(x.id);
    if (st === "ok") return null;
    const b = s.bewertung(x.id);
    const gr = gruende(inh, s, b);
    const wegen = s.betroffen(x);
    const grund = gr.length ? t("hinweis.grund", { gruende: gr.join("; ") }) : wegen.length ? t("hinweis.wegen", { liste: wegen.join(", ") }) : "";
    const alt: BannerAktion = { label: t("hinweis.alternative"), onClick: () => alternativen(x, wu) };
    if (st === "ausblenden") return banner({ art: "danger", text: [t("hinweis.nichtEmpfohlen"), grund].filter(Boolean).join(" "), aktionen: [alt] });
    if (st === "unbewertet" && !b) return banner({ art: "caution", text: t("hinweis.ungeprueft"), aktionen: [alt] });
    const anp = b?.anpassung ? x.anpassungen.find((a) => a.id === b.anpassung) : undefined;
    if (anp) return hinweisMit(x, wu, grund, h("p", { class: "so-gehts", hidden: true }, anp.text), anp.id);
    return banner({ art: "caution", text: grund || t("hinweis.vorsichtAllgemein"), aktionen: [alt] });
  };
  const hinweisMit = (x: UiUebung, wu: Zeile, grund: string, soGehts: HTMLElement, anpId: string): HTMLElement => {
    const nutzt = uebungsEinst(x.id).anpassung_nutzen === anpId;
    const aktionen: BannerAktion[] = [
      { label: t("hinweis.soGehts"), onClick: () => { soGehts.hidden = !soGehts.hidden; } },
      {
        label: nutzt ? t("hinweis.anpassungAktiv") : t("hinweis.anpassungNutzen"),
        onClick: () => {
          setzeUebungsEinst(x.id, { anpassung_nutzen: nutzt ? null : anpId });
          appStore().aendere("workout_uebungen", wu["id"], (nutzt ? { anpassung_id: undefined } : { anpassung_id: anpId }) as never);
          zeichne();
        },
      },
      { label: t("hinweis.alternative"), onClick: () => alternativen(x, wu) },
    ];
    const el = banner({ art: "caution", text: grund || t("hinweis.vorsichtAllgemein"), aktionen });
    el.querySelector(".banner-text")?.insertBefore(soGehts, el.querySelector(".banner-aktionen"));
    return el;
  };

  const alternativen = (x: UiUebung, wu: Zeile): void => {
    const s = sicht();
    const einst = uebungsEinst(x.id);
    const ort = aktuellerOrt(null);
    const r = suche.ersatzuebungen(inh.katalog, inh.equipment, x.id, { have: habeVon(inh, ort), status: s.aktiv ? s.statusKarte : undefined, n: 5, bevorzugt: einst.ersatz_bevorzugt ?? undefined });
    const ul = h("ul", { class: "ersatz-liste" });
    let sh: ReturnType<typeof oeffneSheet> | null = null;
    for (const tr of r.treffer) {
      const y = inh.byId.get(tr.id);
      if (!y) continue;
      const waehle = button({ label: t("training.ersetzen"), art: "sekundaer", onClick: () => {
        ersetze(x, y, wu);
        sh?.schliessen();
      } });
      ul.append(h("li", { class: "ersatz-eintrag" }, h("strong", {}, y.kurzname || y.name), h("p", { class: "ersatz-warum" }, suche.begruendungText(tr.gruende, inh.basis.muskeln[y.id]?.primary ?? y.muscles_hint.primary, inh.basis.muskelNamen)), waehle));
    }
    sh = oeffneSheet({ titel: t("training.alternativen"), inhalt: [r.treffer.length ? ul : h("p", {}, t("ersatz.keine"))] });
  };
  const ersetze = (alt: UiUebung, neu: UiUebung, wu: Zeile): void => {
    const st = appStore();
    const sz = saetzeVon(wu["id"]);
    if (sz.every((z) => z["erledigt"] !== true)) {
      for (const z of sz) st.loesche("saetze", z["id"]);
      st.aendere("workout_uebungen", wu["id"], { uebung_id: neu.id, ersetzt_uebung_id: alt.id } as never);
      for (let i = 0; i < Math.max(1, sz.length); i++) legeSatzAn(wid, wu["id"], neu, "arbeit");
    } else {
      for (const z of sz) if (z["erledigt"] !== true) st.loesche("saetze", z["id"]);
      fuegeUebungHinzu(inh, wid, neu.id);
      idx = liste().length - 1;
    }
    merke();
    toast({ text: t("training.ersetztToast", { alt: alt.kurzname || alt.name, neu: neu.kurzname || neu.name }) });
    zeichne();
  };

  // ---------------------------------------------------------------- Satz-Zeile
  const felderFuer = (x: UiUebung, z: Zeile): HTMLElement => {
    const tr = x.tracking as TrackingTyp;
    const box = h("div", { class: "tr-felder" });
    const gitter = h("div", { class: "tr-gitter" });
    box.append(gitter);
    for (const f of FELDER[tr]) {
      const d = feldDef(x, tr, f as Feld);
      const label = t(`training.feld.${f}` as TextKey);
      const kg = typeof z[f] === "number" ? (z[f] as number) : 0;
      // kg ↔ lb: gespeichert wird immer kg; der Stepper rechnet nur die Anzeige um (nur Gewichtsfelder).
      const lb = einheit === "lb" && d.einheit === "kg";
      const wert = lb ? kgZuAnzeige(kg, "lb") : kg;
      const st = stepper({
        label, wert, einheit: lb ? "lb" : d.einheit, schritt: lb ? lbSchritt(d.schritt) : d.schritt,
        min: lb ? kgZuAnzeige(d.min, "lb") : d.min, max: lb ? kgZuAnzeige(d.max, "lb") : d.max, dezimalen: lb ? 1 : d.dez,
        onChange: (anz) => {
          const v = lb ? anzeigeZuKg(anz, "lb") : anz;
          aendereSatz(z["id"], { [f]: v });
          zeichneFuss();
          const sp = box.querySelector('[data-feld="scheiben"]');
          const frisch = appStore().hole("saetze", z["id"]) as Zeile | undefined;
          const pl2 = sp && frisch && typeof frisch["gewicht_kg"] === "number" ? scheibenFuerSatz(profilVon(x), frisch["gewicht_kg"], scheibenKonfig(), { modus: frisch["gewicht_modus"] ?? x.gewicht_eingabe, einstellung: uebungsEinst(x.id) }) : null;
          if (sp && pl2) sp.textContent = scheibenText(pl2);
        },
      });
      const kopfZ = h("div", { class: "tr-feld-kopf" }, h("span", { class: "tr-feld-label" }, label), d.einheit === "s" ? h("span", { class: "caption", "data-dauer": f }, dauerText(kg)) : null);
      st.addEventListener("wert", (e) => { const sp = kopfZ.querySelector("[data-dauer]"); if (sp) sp.textContent = dauerText((e as CustomEvent<number>).detail); });
      gitter.append(h("div", { class: "tr-feld", "data-feld": f }, kopfZ, st));
    }
    // Plate-Calculator: nur bei Scheiben-Übungen (Core `scheibenFuerSatz`, Einstellungen scheiben_kg/stange_kg)
    const pl = typeof z["gewicht_kg"] === "number" ? scheibenFuerSatz(profilVon(x), z["gewicht_kg"], scheibenKonfig(), { modus: z["gewicht_modus"] ?? x.gewicht_eingabe, einstellung: uebungsEinst(x.id) }) : null;
    if (pl) box.append(h("p", { class: "tr-scheiben caption", "data-feld": "scheiben" }, scheibenText(pl)));
    return box;
  };
  const scheibenText = (pl: NonNullable<ReturnType<typeof scheibenFuerSatz>>): string => {
    if (!pl.ok) return t("training.scheiben.fehler");
    const teile = pl.pro_seite.map((p) => `${p.anzahl} × ${formatZahl(p.kg, 2)}`).join(" + ") || t("training.scheiben.keine");
    const stange = pl.modus === "stange+scheiben" ? t("training.scheiben.stange", { kg: formatZahl(pl.stange_kg, 2) }) + " · " : "";
    const ab = pl.exakt ? "" : ` · ${t("training.scheiben.naechster", { kg: formatZahl(pl.erreicht_kg, 2) })}`;
    return `${stange}${t(pl.seiten === 2 ? "training.scheiben.jeSeite" : "training.scheiben.einseitig")}: ${teile}${ab}`;
  };

  const satzTeile = (x: UiUebung, z: Zeile, w: Zeile | undefined): { text: string; wort: string | null } => {
    const a = anzeigeSatz(profilVon(x), z as never, { einheit, koerpergewicht_kg: w?.["koerpergewicht_kg"], gewicht_modus: z["gewicht_modus"] });
    const wort = a.hinweis ? ({ je_hand: t("training.hinweis.jeHand"), je_seite: t("training.hinweis.jeSeite"), inkl_stange: t("training.hinweis.inklStange"), scheiben_einseitig: t("training.hinweis.nurScheiben") } as Record<string, string>)[a.hinweis.art] ?? null : null;
    return { text: a.text, wort };
  };
  const satzTextZ = (x: UiUebung, z: Zeile, w: Zeile | undefined): string => {
    const { text, wort } = satzTeile(x, z, w);
    return wort ? `${text} (${wort})` : text;
  };
  const vorherText = (x: UiUebung, v: Zeile | undefined): string => (v ? anzeigeSatz(profilVon(x), v as never, { einheit }).text : "–");

  const anstrengungZeile = (z: Zeile): HTMLElement | null => {
    const skala = einstellung<"rir" | "rpe" | "aus">("anstrengung");
    if (skala === "aus") return null;
    const opts = skala === "rir" ? [0, 1, 2, 3] : [6, 7, 8, 9, 10];
    const feld = skala === "rir" ? "rir" : "rpe";
    const cur = z[feld] as number | undefined;
    const zeile = h("div", { class: "tr-anstrengung", role: "group", "aria-label": t(skala === "rir" ? "training.reserve" : "training.rpe") });
    zeile.append(h("span", { class: "caption" }, t(skala === "rir" ? "training.reserve" : "training.rpe")));
    for (const o of opts) {
      const b = h("button", { type: "button", class: "tr-chip", "aria-pressed": cur === o ? "true" : "false", "data-wert": o }, skala === "rir" && o === 3 ? "3+" : String(o));
      b.addEventListener("click", () => {
        aendereSatz(z["id"], { [feld]: cur === o ? null : o });
        if (cur === o) appStore().aendere("saetze", z["id"], { [feld]: undefined } as never);
        zeichne();
      });
      zeile.append(b);
    }
    return zeile;
  };

  const schmerzZeile = (x: UiUebung, wu: Zeile, z: Zeile): HTMLElement | null => {
    if (!sicht().aktiv || z["satz_typ"] === "aufwaerm") return null;
    const box = h("div", { class: "tr-schmerz", "data-feld": "schmerz" }, h("span", { class: "caption" }, t("training.schmerzFrage")));
    box.append(segment({
      label: t("training.schmerzFrage"), wert: (z["schmerz"] as "kein" | "leicht" | "deutlich" | undefined) ?? ("" as "kein"),
      optionen: [{ wert: "kein", label: t("training.schmerz.kein") }, { wert: "leicht", label: t("training.schmerz.leicht") }, { wert: "deutlich", label: t("training.schmerz.deutlich") }],
      onChange: (v) => {
        aendereSatz(z["id"], { schmerz: v });
        if (v === "deutlich") schmerzStopp(x, wu);
        else if (v === "leicht") toast({ text: t("training.schmerzLeicht") });
      },
    }));
    return box;
  };
  const schmerzStopp = (x: UiUebung, wu: Zeile): void => {
    for (const z of saetzeVon(wu["id"])) if (z["erledigt"] !== true) appStore().loesche("saetze", z["id"]);
    beendePause();
    const einl = h("p", {}, t("training.warnEinleitung"));
    const ul = h("ul", { class: "warn-liste" });
    fetch(`${inhaltsBasis()}beschwerden.json`).then((r) => r.json() as Promise<{ texte?: { warnzeichen_einleitung?: string; warnzeichen_allgemein?: string[]; physio_hinweis?: string } }>).then((j) => {
      if (j.texte?.warnzeichen_einleitung) einl.textContent = j.texte.warnzeichen_einleitung;
      for (const z of j.texte?.warnzeichen_allgemein ?? []) ul.append(h("li", {}, z));
      if (j.texte?.physio_hinweis) ul.after(h("p", { class: "caption" }, j.texte.physio_hinweis));
    }, () => undefined);
    let sh: ReturnType<typeof oeffneSheet> | null = null;
    sh = oeffneSheet({
      titel: t("training.schmerzStopp", { name: x.name }),
      inhalt: [einl, ul, button({ label: t("hinweis.alternative"), art: "primaer", voll: true, onClick: () => { sh?.schliessen(); alternativen(x, wu); } }), button({ label: t("training.weiter"), art: "sekundaer", voll: true, onClick: () => sh?.schliessen() })],
      beiZu: () => zeichne(),
    });
  };

  const satzZeile = (x: UiUebung, wu: Zeile, saetze: Zeile[], z: Zeile, i: number, vor: Zeile[], pr: Map<string, string[]>, w: Zeile | undefined): HTMLElement => {
    const fertig = z["erledigt"] === true;
    const aktiv = z["id"] === aktivId;
    const nr = satzNummer(saetze, z);
    const status = aktiv ? "aktiv" : fertig ? "fertig" : "offen";
    const li = h("li", { class: `tr-satz tr-satz-${status}`, "data-satz": z["id"], "data-status": status, "data-typ": z["satz_typ"] });
    const arbeitIdx = saetze.filter((s, j) => j < i && s["satz_typ"] !== "aufwaerm").length;
    const v = z["satz_typ"] === "aufwaerm" ? undefined : vor[arbeitIdx];
    const wertT = satzTextZ(x, z, w);
    const check = h("button", { type: "button", class: `tr-check${fertig ? " tr-check-an" : ""}`, "aria-pressed": fertig ? "true" : "false", "aria-label": t(fertig ? "training.satzOeffnen" : "training.satzFertigNr", { nr }), "data-aktion": "check" }, fertig ? icon("haken", 24) : null);
    check.addEventListener("click", (e) => {
      e.stopPropagation();
      if (fertig) { oeffneSatz(z["id"]); aktivId = z["id"]; zeichne(); } else if (aktiv) fertigSatz(); else { aktivId = z["id"]; zeichne(); }
    });
    const zeile = h("div", { class: "tr-satz-zeile" }, h("span", { class: "tr-nr" }, nr), h("span", { class: "tr-vorher caption", "data-feld": "vorher" }, vorherText(x, v)), h("span", { class: "tr-wert", "data-feld": "wert" }, satzTeile(x, z, w).text, satzTeile(x, z, w).wort ? h("small", { class: "tr-wert-hinweis" }, satzTeile(x, z, w).wort) : null), check);
    if (!aktiv) {
      zeile.setAttribute("role", "button");
      zeile.tabIndex = 0;
      zeile.setAttribute("aria-label", t("training.satzWaehlen", { nr, text: wertT }));
      const waehle = (): void => { if (fertig) return; aktivId = z["id"]; zeichne(); };
      zeile.addEventListener("click", waehle);
      zeile.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); waehle(); } });
    }
    li.append(zeile);
    if (aktiv) li.append(felderFuer(x, z), h("p", { class: "caption tr-vorher-ziel" }, v ? t("training.vorherZeile", { vorher: vorherText(x, v) }) : t("training.keinVorher")));
    if (fertig) {
      const arten = pr.get(z["id"]);
      const e = anstrengungText(z as never, einstellung<"rir" | "rpe" | "aus">("anstrengung"));
      const chips = h("div", { class: "tr-extra" });
      if (arten?.length) chips.append(h("span", { class: "pr-chip", "data-feld": "pr" }, icon("pokal", 14), t("training.prChip")));
      if (e && z["id"] !== zuletztFertig) chips.append(h("span", { class: "tr-anstr-text caption" }, e));
      if (chips.childElementCount) li.append(chips);
      if (z["id"] === zuletztFertig) {
        const a = anstrengungZeile(z), s = schmerzZeile(x, wu, z);
        if (a) li.append(a);
        if (s) li.append(s);
      }
    }
    return li;
  };

  // ---------------------------------------------------------------- Übung
  const clipFuer = (x: UiUebung): HTMLElement => {
    const platz = h("div", { class: "tr-clip" });
    if (clipOffen.has(x.id) && clipCache.has(x.id)) { platz.append(clipCache.get(x.id)!); return platz; }
    const knopf = button({ label: t("training.clipZeigen"), art: "sekundaer", icon: "play", onClick: () => {
      clipOffen.add(x.id);
      knopf.setAttribute("aria-busy", "true");
      ladePose(x.id).then((pose) => {
        const el = pose ? clipKarteA({ daten: { id: x.id, name: x.name, pose, muskeln: muskelnVon(inh.basis, x.id) } }) : h("p", { class: "caption" }, t("clip.folgt"));
        clipCache.set(x.id, el);
        platz.replaceChildren(el);
      }, () => platz.replaceChildren(h("p", { class: "caption" }, t("clip.folgt"))));
    } });
    knopf.setAttribute("data-aktion", "clip");
    platz.append(knopf);
    return platz;
  };

  const zeichne = (): void => {
    zeichneKopf();
    zeichneBand();
    const l = liste();
    const w = appStore().hole("workouts", wid) as Zeile | undefined;
    if (l.length === 0) {
      koerper.replaceChildren(leerZustand({ icon: "uebungen", text: t("training.leer"), aktion: t("training.uebungWaehlen"), onAktion: () => navigiere("/uebungen") }));
      zeichneFuss();
      wurzel.setAttribute("data-bereit", "1");
      return;
    }
    idx = Math.min(idx, l.length - 1);
    const wu = l[idx]!;
    const x = ladeX(wu);
    if (!x) {
      koerper.replaceChildren(h("p", {}, t("detail.unbekannt")));
      return;
    }
    const saetze = saetzeVon(wu["id"]);
    if (!aktivId || !saetze.some((z) => z["id"] === aktivId && z["erledigt"] !== true)) aktivId = saetze.find((z) => z["erledigt"] !== true)?.["id"] ?? null;
    const vor = vorherSaetze(x.id, wid);
    const pr = prKarte(x);
    const nav = h("div", { class: "tr-nav" },
      navKnopf("zurueck", t("training.vorige"), idx === 0, () => gehe(idx - 1)),
      h("p", { class: "caption tr-zaehler" }, t("training.uebungVon", { n: idx + 1, von: l.length })),
      navKnopf("vor", t("training.naechste"), idx >= l.length - 1, () => gehe(idx + 1)),
      navKnopf("filter", t("training.uebersicht"), false, uebersicht, "uebersicht"));
    const kopfU = h("div", { class: "tr-uebung-kopf" }, h("h2", { class: "tr-uebung-name", "data-feld": "name" }, x.name), gruppenMarke(inh, wu, l), h("p", { class: "caption" }, uebungInfo(x, wu)));
    const tab = h("ul", { class: "tr-tabelle", "aria-label": t("training.saetze") });
    saetze.forEach((z, i) => tab.append(satzZeile(x, wu, saetze, z, i, vor, pr, w)));
    const kopfZeile = h("div", { class: "tr-tab-kopf caption", "aria-hidden": "true" }, h("span", {}, t("training.spalteSatz")), h("span", {}, t("training.spalteVorher")), h("span", {}, t("training.spalteWert")), h("span", {}));
    const plus = h("div", { class: "tr-plus reihe" },
      button({ label: t("training.satzPlus"), art: "sekundaer", icon: "plus", onClick: () => { const id = legeSatzAn(wid, wu["id"], x, "arbeit"); aktivId = id; zeichne(); } }),
      button({ label: t("training.aufwaermsatz"), art: "sekundaer", onClick: () => { const id = legeSatzAn(wid, wu["id"], x, "aufwaerm"); aktivId = id; zeichne(); } }),
      button({ label: t("training.dropsatz"), art: "sekundaer", onClick: () => { const id = legeSatzAn(wid, wu["id"], x, "drop"); aktivId = id; zeichne(); } }));
    const hin = hinweis(x, wu);
    koerper.replaceChildren(nav, kopfU, clipFuer(x), ...(hin ? [hin] : []), h("section", { class: "karte tr-tafel" }, kopfZeile, tab, plus));
    zeichneFuss();
    wurzel.setAttribute("data-bereit", "1");
    if (scrolleAktiv) {
      scrolleAktiv = false;
      window.requestAnimationFrame(() => koerper.querySelector<HTMLElement>(".tr-satz-aktiv")?.scrollIntoView({ block: "start", behavior: "auto" }));
    }
  };
  const navKnopf = (ik: "zurueck" | "vor" | "filter", label: string, aus: boolean, f: () => void, aktion?: string): HTMLElement => {
    const b = button({ label: "", art: "sekundaer", icon: ik, ariaLabel: label, onClick: f });
    b.classList.add("btn-nur-icon");
    if (aktion) b.setAttribute("data-aktion", aktion);
    if (aus) b.setAttribute("aria-disabled", "true");
    return b;
  };
  const uebungInfo = (x: UiUebung, wu: Zeile): string => {
    const m = inh.basis.muskeln[x.id]?.primary ?? x.muscles_hint.primary;
    const namen = m.slice(0, 2).map((k) => inh.basis.muskelNamen[k]?.name ?? k).join(", ");
    return [namen, wu["ersetzt_uebung_id"] ? t("training.ersetztInfo", { name: inh.byId.get(wu["ersetzt_uebung_id"])?.kurzname ?? wu["ersetzt_uebung_id"] }) : ""].filter(Boolean).join(" · ");
  };

  const uebersicht = (): void => {
    const ul = h("ol", { class: "tr-uebersicht" });
    let sh: ReturnType<typeof oeffneSheet> | null = null;
    liste().forEach((wu, i) => {
      const x = ladeX(wu);
      const sz = saetzeVon(wu["id"]);
      const f = sz.filter((z) => z["erledigt"] === true).length;
      const b = h("button", { type: "button", class: `tr-uebersicht-knopf${i === idx ? " aktiv" : ""}`, "aria-current": i === idx ? "true" : null }, h("strong", {}, x?.name ?? "?"), gruppeVon(wu) ? h("span", { class: "gruppe-marke" }, gruppenWort(gruppeVon(wu)!)) : null, h("span", { class: "caption" }, t("training.satzZaehler", { f, n: sz.length })));
      b.addEventListener("click", () => { sh?.schliessen(); gehe(i); });
      ul.append(h("li", {}, b));
    });
    const an = coachingAktiv();
    const coach = h("button", { type: "button", class: "chip", "aria-pressed": String(an), "data-aktion": "coaching" }, icon("lautsprecher", 18), t("training.coaching"));
    coach.addEventListener("click", () => { const neu = coach.getAttribute("aria-pressed") !== "true"; setzeCoaching(neu); coach.setAttribute("aria-pressed", String(neu)); if (neu) sprich(t("training.coachingAn")); });
    sh = oeffneSheet({
      titel: t("training.uebersicht"),
      inhalt: [ul, button({ label: t("training.uebungHinzu"), art: "sekundaer", icon: "plus", voll: true, onClick: () => { sh?.schliessen(); navigiere("/uebungen"); } }), h("p", { class: "caption" }, t("training.coachingHinweis")), coach,
        button({ label: t("training.verwerfen"), art: "ghost", voll: true, onClick: () => { sh?.schliessen(); verwerfen(); } })],
    });
  };
  const verwerfen = (): void => {
    let sh: ReturnType<typeof oeffneSheet> | null = null;
    sh = oeffneSheet({ titel: t("training.verwerfenTitel"), inhalt: [h("p", {}, t("training.verwerfenText")), button({ label: t("training.verwerfenJa"), art: "primaer", voll: true, onClick: () => {
      appStore().aendere("workouts", wid, { status: "verworfen", beendet_am: appStore().jetzt() } as never);
      beendePause();
      sh?.schliessen();
      navigiere("/heute");
    } }), button({ label: t("aktion.abbrechen"), art: "sekundaer", voll: true, onClick: () => sh?.schliessen() })] });
  };

  // ---------------------------------------------------------------- Satz fertig + Fuß
  const fertigSatz = (): void => {
    const wu = aktuelle(), x = ladeX(wu);
    if (!wu || !x || !aktivId) return;
    const z = saetzeVon(wu["id"]).find((s) => s["id"] === aktivId);
    if (!z) return;
    const r = schliesseSatz(wid, x, wu, z);
    if (!r.ok) {
      toast({ text: t("training.werteFehlen", { felder: (r.fehler ?? []).map((f) => t(`training.feld.${f}` as TextKey)).join(", ") }) });
      return;
    }
    zuletztFertig = z["id"];
    scrolleAktiv = true;
    const platform = timerAdapter();
    platform.haptik(r.treffer.length ? "pr" : "satz");
    if (r.treffer.length) prToast(x, z, r.treffer);
    const rest = saetzeVon(wu["id"]).filter((s) => s["erledigt"] !== true);
    const naechst = rest[0];
    aktivId = naechst?.["id"] ?? null;
    const nt = naechst ? naechstText(x, wu, naechst) : undefined;
    if (r.pauseS && r.pauseS > 0) starteAuto(r.pauseS, wu["id"], x.name, nt);
    else beendePause();
    sage(t("training.satzGespeichert", { text: satzTextZ(x, z, undefined) }));
    zeichne();
    if (coachingAktiv() && nt) window.setTimeout(() => { if (!pauseZustand()) sprich(nt); }, 400);
  };
  const naechstText = (x: UiUebung, wu: Zeile, z: Zeile): string => {
    const nr = satzNummer(saetzeVon(wu["id"]), z);
    return t("training.naechsterSatz", { nr, text: satzTextZ(x, z, undefined) });
  };
  const prToast = (x: UiUebung, z: Zeile, tr: PrTreffer[]): void => {
    const wahl = tr.find((a) => a.art === "max_gewicht") ?? tr[0]!;
    const e1 = tr.find((a) => a.art === "max_e1rm");
    let text = t("training.prToast", { satz: satzTextZ(x, z, undefined) });
    if (e1) text += " · " + t("training.prE1rm", { wert: gewichtText(e1.wert, einheit), plus: e1.vorher !== undefined ? ` (+${zahlDe(Math.round((e1.wert - e1.vorher) * 10) / 10, 1)})` : "" });
    else text += " · " + t(`training.prArt.${wahl.art}` as TextKey);
    toast({ text, art: "pr", dauer: 6000 });
    sprich(t("training.prAnsage"));
  };

  const zeichneFuss = (): void => {
    const wu = aktuelle(), x = ladeX(wu);
    const p = pauseZustand();
    fuss.replaceChildren();
    if (!wu || !x) { fuss.hidden = true; return; }
    fuss.hidden = false;
    const saetze = saetzeVon(wu["id"]);
    const aktuell = saetze.find((s) => s["id"] === aktivId);
    const l = liste();
    if (p && Date.now() - p.endeMs < 60_000) {
      const rest = restS(p);
      const vorbei = rest <= 0;
      fuss.append(h("div", { class: `tr-pause${vorbei ? " tr-pause-vorbei" : ""}`, "data-feld": "pause", role: "group", "aria-label": t("training.pause") },
        h("div", { class: "tr-pause-zeit" }, icon("pause", 20), h("strong", { class: "tr-pause-wert", "data-feld": "pause-rest" }, vorbei ? t("training.pauseVorbei") : mmss(rest))),
        h("div", { class: "tr-pause-knoepfe" },
          button({ label: "−15", art: "sekundaer", ariaLabel: t("training.pauseMinus"), onClick: () => aendereUm(-15) }),
          button({ label: "+15", art: "sekundaer", ariaLabel: t("training.pausePlus"), onClick: () => aendereUm(15) }),
          button({ label: t("training.weiterKurz"), art: "sekundaer", ariaLabel: t("training.ueberspringen"), onClick: () => beendePause() }))));
    }
    if (aktuell) {
      const nr = satzNummer(saetze, aktuell);
      const k = h("div", { class: "tr-aktuell" }, h("span", { class: "caption" }, t("training.aktuellerSatz", { n: saetze.indexOf(aktuell) + 1, von: saetze.length }), ""), h("strong", { "data-feld": "aktuell" }, `${nr === "W" ? t("training.aufwaerm") + " · " : ""}${satzTextZ(x, aktuell, undefined)}`));
      const fertig = button({ label: t("training.satzFertig"), art: "akzent", icon: "haken", voll: true, onClick: fertigSatz });
      fertig.setAttribute("data-aktion", "satz-fertig");
      fuss.append(k, fertig);
    } else {
      const weiter = idx < l.length - 1;
      const b = button({ label: weiter ? t("training.naechsteUebung") : t("training.trainingBeenden"), art: weiter ? "akzent" : "primaer", voll: true, onClick: () => (weiter ? gehe(idx + 1) : beendeDialog()) });
      b.setAttribute("data-aktion", weiter ? "naechste-uebung" : "beenden-fuss");
      fuss.append(h("span", { class: "caption" }, t("training.alleFertig")), b);
    }
  };

  // Pausen-Tick: nur Fuß aktualisieren, nie die Eingabefelder (Fokus bleibt)
  const abmelden = beiPause(() => {
    if (!wurzel.isConnected) { abmelden(); return; }
    const rest = fuss.querySelector<HTMLElement>('[data-feld="pause-rest"]');
    const p = pauseZustand();
    if (!p || (restS(p) <= 0) !== (rest?.textContent === t("training.pauseVorbei")) || !rest) { zeichneFuss(); return; }
    rest.textContent = mmss(restS(p));
  });
  const uhrTimer = window.setInterval(() => {
    if (!wurzel.isConnected) { window.clearInterval(uhrTimer); return; }
    tickeUhr();
  }, 1000);

  zeichne();
}
