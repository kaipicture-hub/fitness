// Aktives Training (WP10c, IA F3): Fokus-Modus mit einer Übung, Satztabelle für alle Tracking-Typen, Pausentimer,
// PR-Toast, Schmerz-Frage, Beschwerden-Hinweis. Zustand liegt im Store; Neuladen/App-Kill stellt es wieder her.
import { gruppenMarke, gruppeVon, gruppenWort } from "./gruppe.ts";
import { anzeigeSatz, anstrengungText, anzeigeZuKg, dauerText, gewichtText, kgZuAnzeige, scheibenFuerSatz, suche, zahlDe, type TrackingTyp, type PrTreffer } from "@fitness/core";
import { ladePose, muskelnVon, type Pose } from "@fitness/render";
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { sage } from "../../lib/announce.ts";
import { beschwerdenSicht, appStore, aktuellerOrt, habeVon, setzeUebungsEinst, speicherBestaetigt, uebungsEinst } from "../../lib/app.ts";
import { ladeInhalt, type Inhalt, type UiUebung } from "../../lib/inhalt.ts";
import { coachingAktiv, setzeCoaching, sprich } from "../../lib/coaching.ts";
import { button } from "../../components/button.ts";
import { banner, type BannerAktion } from "../../components/banner.ts";
import { leerZustand } from "../../components/leer.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { segment } from "../../components/segment.ts";
import { stepper } from "../../components/stepper.ts";
import { toast } from "../../components/toast.ts";
import { animationFolgt, clipKarteA } from "../../components/clipstage.ts";
import { formatZahl } from "../../lib/zahl.ts";
import { profilVon } from "../uebungen/verlauf.ts";
import { gruende } from "../uebungen/anzeige.ts";
import {
  FELDER, aendereSatz, aktivesWorkout, einstellung, feldDef, lbSchritt, fuegeUebungHinzu, legeSatzAn, oeffneSatz, prKarte, saetzeVon, scheibenKonfig,
  schliesseSatz, vorherSaetze, workoutUebungen, type Feld,
} from "./logik.ts";
import { aendereUm, beendePause, beiPause, pauseZustand, restS, starteAuto, timerAdapter } from "./pause.ts";
import { zeigeZusammenfassung } from "./zusammenfassung.ts";
import type { GewichtModus, Satz, Workout, WorkoutUebung } from "@fitness/core";

const IDX_KEY = "fit.training.idx";
const poseCache = new Map<string, Pose | null>();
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
      wurzel.replaceChildren(fehlerBlock(err));
      wurzel.setAttribute("data-bereit", "fehler");
    },
  );
  return wurzel;
}

function satzNummer(saetze: Satz[], z: Satz): string {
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

  const liste = (): WorkoutUebung[] => workoutUebungen(wid);
  const aktuelle = (): WorkoutUebung | undefined => liste()[Math.min(idx, Math.max(0, liste().length - 1))];
  const merke = (): void => { try { localStorage.setItem(IDX_KEY + wid, String(idx)); } catch { /* egal */ } };
  const ladeX = (wu: WorkoutUebung | undefined): UiUebung | undefined => (wu ? inh.byId.get(wu["uebung_id"]) : undefined);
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
    koerper.querySelector<HTMLElement>(".tr-uebung-name")?.focus({ preventScroll: true });
  };

  // ---------------------------------------------------------------- Kopf + Band
  const zeichneKopf = (): void => {
    const w = appStore().hole("workouts", wid);
    const minimieren = h("a", { class: "tr-icon", href: "#/heute", "aria-label": t("training.minimieren"), "data-aktion": "minimieren" }, icon("zurueck", 24));
    const beenden = button({ label: t("training.beenden"), art: "primaer", onClick: () => beendeDialog() });
    beenden.classList.add("tr-beenden");
    kopf.replaceChildren(minimieren, h("div", { class: "tr-titel" }, h("strong", {}, w?.["name"] || t("training.freiesTraining")), titelUhr), beenden);
    tickeUhr();
  };
  const tickeUhr = (): void => {
    const w = appStore().hole("workouts", wid);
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
  const hinweis = (x: UiUebung, wu: WorkoutUebung): HTMLElement | null => {
    const s = sicht();
    if (x.eigen) return s.aktiv ? banner({ art: "caution", text: t("eigene.ungeprueft") }) : null;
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
  const hinweisMit = (x: UiUebung, wu: WorkoutUebung, grund: string, soGehts: HTMLElement, anpId: string): HTMLElement => {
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

  const alternativen = (x: UiUebung, wu: WorkoutUebung): void => {
    const s = sicht();
    const einst = uebungsEinst(x.id);
    const ort = aktuellerOrt(null);
    // Eigene/gelöschte Übungen haben keine Ersatzregeln (Core wirft bei entfernten)
    const r: ReturnType<typeof suche.ersatzuebungen> = x.eigen || x.entfernt ? { anzahl: 0, treffer: [] } : suche.ersatzuebungen(inh.katalog, inh.equipment, x.id, { have: habeVon(inh, ort), status: s.aktiv ? s.statusKarte : undefined, n: 5, bevorzugt: einst.ersatz_bevorzugt ?? undefined });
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
  const ersetze = (alt: UiUebung, neu: UiUebung, wu: WorkoutUebung): void => {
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
  const felderFuer = (x: UiUebung, z: Satz): HTMLElement => {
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
        label, wert, leer: f !== "zusatz_kg" && typeof z[f] !== "number", einheit: lb ? "lb" : d.einheit, schritt: lb ? lbSchritt(d.schritt) : d.schritt,
        min: lb ? kgZuAnzeige(d.min, "lb") : d.min, max: lb ? kgZuAnzeige(d.max, "lb") : d.max, dezimalen: lb ? 1 : d.dez,
        onChange: (anz) => {
          const v = lb ? anzeigeZuKg(anz, "lb") : anz;
          aendereSatz(z["id"], { [f]: v });
          zeichneFuss();
          const sp = box.querySelector('[data-feld="scheiben"]');
          const frisch = appStore().hole("saetze", z["id"]);
          const pl2 = frisch && typeof frisch["gewicht_kg"] === "number" ? scheibenFuerSatz(profilVon(x), frisch["gewicht_kg"], scheibenKonfig(), { modus: (frisch["gewicht_modus"] ?? x.gewicht_eingabe) as GewichtModus | null | undefined, einstellung: uebungsEinst(x.id) }) : null;
          if (sp && pl2) sp.textContent = scheibenText(pl2);
          else if (pl2) box.append(scheibenZeile(pl2)); // war leer: Rechner erscheint mit dem ersten Gewicht
        },
      });
      const kopfZ = h("div", { class: "tr-feld-kopf" }, h("span", { class: "tr-feld-label" }, label), d.einheit === "s" ? h("span", { class: "caption", "data-dauer": f }, dauerText(kg)) : null);
      st.addEventListener("wert", (e) => { const sp = kopfZ.querySelector("[data-dauer]"); if (sp) sp.textContent = dauerText((e as CustomEvent<number>).detail); });
      gitter.append(h("div", { class: "tr-feld", "data-feld": f }, kopfZ, st));
    }
    const tm = zeitTimer(x, z, box);
    if (tm) box.append(tm);
    // Plate-Calculator: nur bei Scheiben-Übungen (Core `scheibenFuerSatz`, Einstellungen scheiben_kg/stange_kg)
    const pl = typeof z["gewicht_kg"] === "number" ? scheibenFuerSatz(profilVon(x), z["gewicht_kg"], scheibenKonfig(), { modus: (z["gewicht_modus"] ?? x.gewicht_eingabe) as GewichtModus | null | undefined, einstellung: uebungsEinst(x.id) }) : null;
    if (pl) box.append(scheibenZeile(pl));
    return box;
  };
  // Stoppuhr für Zeitübungen (UX Nr. 12): zählt hoch, meldet die Zielzeit (Ton, Vibration, Ansage), „Stopp“ übernimmt die Zeit in den Satz.
  let stopAktivTimer: (() => void) | null = null;
  const piep = (): void => {
    try {
      const C = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      const c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 880; g.gain.value = 0.2; o.connect(g); g.connect(c.destination); o.start();
      window.setTimeout(() => { o.stop(); void c.close(); }, 350);
    } catch { /* kein Ton verfügbar */ }
  };
  const zeitTimer = (x: UiUebung, z: Satz, box: HTMLElement): HTMLElement | null => {
    if (!FELDER[x.tracking as TrackingTyp].includes("zeit_s")) return null;
    const wert = h("strong", { class: "tr-timer-wert", "data-timer": "wert", role: "timer", "aria-live": "off" }, "0:00");
    let start: number | null = null, tick = 0, gemeldet = false;
    const ziel = (): number => ((appStore().hole("saetze", z["id"]))?.["zeit_s"] as number | undefined) ?? 0;
    const sekunden = (): number => (start === null ? 0 : Math.floor((Date.now() - start) / 1000));
    const knopf = button({ label: t("training.timerStart"), art: "sekundaer", icon: "play", onClick: () => (start === null ? los() : halt(true)) });
    knopf.setAttribute("data-aktion", "zeit-timer");
    const beschrifte = (txt: string): void => { const b = knopf.matches("button") ? knopf : knopf.querySelector("button"); const sp = b?.querySelector("span:not(.icon)") ?? b; if (sp) sp.textContent = txt; };
    const zeigen = (): void => { wert.textContent = ziel() > 0 ? `${mmss(sekunden())} / ${mmss(ziel())}` : mmss(sekunden()); };
    const los = (): void => {
      start = Date.now(); gemeldet = false; stopAktivTimer = () => halt(true);
      beschrifte(t("training.timerStopp"));
      tick = window.setInterval(() => {
        if (!box.isConnected) { window.clearInterval(tick); start = null; stopAktivTimer = null; return; }
        zeigen();
        if (!gemeldet && ziel() > 0 && sekunden() >= ziel()) { gemeldet = true; piep(); timerAdapter().haptik("pr"); sage(t("training.timerZiel")); }
      }, 250);
      zeigen();
    };
    const halt = (uebernehmen: boolean): void => {
      window.clearInterval(tick);
      const s = sekunden();
      start = null; stopAktivTimer = null;
      if (uebernehmen && s >= 1) { aendereSatz(z["id"], { zeit_s: Math.min(86400, s) }); zeichne(); } else beschrifte(t("training.timerStart"));
    };
    zeigen();
    return h("div", { class: "tr-timer", "data-timer": "1" }, h("span", { class: "tr-feld-label" }, t("training.timerLabel")), wert, knopf);
  };
  const scheibenText = (pl: NonNullable<ReturnType<typeof scheibenFuerSatz>>): string => {
    if (!pl.ok) return t("training.scheiben.fehler");
    // Einheit lb: Anzeige umgerechnet (gespeichert und gerechnet wird in kg)
    const lbm = einheit === "lb";
    const gw = (kg: number): string => (lbm ? `${formatZahl(kgZuAnzeige(kg, "lb"), 1)} lb` : formatZahl(kg, 2));
    const teile = pl.pro_seite.map((p) => `${p.anzahl} × ${gw(p.kg)}`).join(" + ") || t("training.scheiben.keine");
    const stange = pl.modus === "stange+scheiben" ? t("training.scheiben.stange", { kg: lbm ? `${formatZahl(kgZuAnzeige(pl.stange_kg, "lb"), 1)} lb` : `${formatZahl(pl.stange_kg, 2)} kg` }) + " · " : "";
    const ab = pl.exakt ? "" : ` · ${t("training.scheiben.naechster", { kg: lbm ? `${formatZahl(kgZuAnzeige(pl.erreicht_kg, "lb"), 1)} lb` : `${formatZahl(pl.erreicht_kg, 2)} kg` })}`;
    return `${stange}${t(pl.seiten === 2 ? "training.scheiben.jeSeite" : "training.scheiben.einseitig")}: ${teile}${ab}`;
  };

  const scheibenZeile = (pl: NonNullable<ReturnType<typeof scheibenFuerSatz>>): HTMLElement => h("p", { class: "tr-scheiben caption", "data-feld": "scheiben" }, scheibenText(pl));

  const satzTeile = (x: UiUebung, z: Satz, w: Workout | undefined): { text: string; wort: string | null } => {
    const a = anzeigeSatz(profilVon(x), z as never, { einheit, koerpergewicht_kg: w?.["koerpergewicht_kg"], gewicht_modus: z["gewicht_modus"] });
    const wort = a.hinweis ? ({ je_hand: t("training.hinweis.jeHand"), je_seite: t("training.hinweis.jeSeite"), inkl_stange: t("training.hinweis.inklStange"), scheiben_einseitig: t("training.hinweis.nurScheiben") } as Record<string, string>)[a.hinweis.art] ?? null : null;
    return { text: a.text, wort };
  };
  const satzTextZ = (x: UiUebung, z: Satz, w: Workout | undefined): string => {
    const { text, wort } = satzTeile(x, z, w);
    return wort ? `${text} (${wort})` : text;
  };
  const vorherText = (x: UiUebung, v: Satz | undefined): string => (v ? anzeigeSatz(profilVon(x), v as never, { einheit }).text : "–");

  const ZEIT_TYPEN = ["zeit", "zeit_gewicht", "zeit_cardio", "distanz_zeit"];
  const anstrengungZeile = (z: Satz): HTMLElement | null => {
    const skala = einstellung<"rir" | "rpe" | "aus">("anstrengung");
    if (skala === "aus" || ZEIT_TYPEN.includes(z["tracking"])) return null; // Zeit-/Cardio-Typen: keine Wiederholungsreserve (UX Nr. 12)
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

  const schmerzZeile = (x: UiUebung, wu: WorkoutUebung, z: Satz): HTMLElement | null => {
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
  const schmerzStopp = (x: UiUebung, wu: WorkoutUebung): void => {
    for (const z of saetzeVon(wu["id"])) if (z["erledigt"] !== true) appStore().loesche("saetze", z["id"]);
    beendePause();
    const tx = inh.beschTexte;
    const einl = h("p", {}, tx.warnzeichen_einleitung ?? t("training.warnEinleitung"));
    const ul = h("ul", { class: "warn-liste" }, ...(tx.warnzeichen_allgemein ?? []).map((z) => h("li", {}, z)));
    const physio = tx.physio_hinweis ? h("p", { class: "caption" }, tx.physio_hinweis) : null;
    let sh: ReturnType<typeof oeffneSheet> | null = null;
    sh = oeffneSheet({
      titel: t("training.schmerzStopp", { name: x.name }),
      inhalt: [h("p", { class: "caption", "data-info": "schmerz-gestrichen" }, t("training.schmerzGestrichen")), einl, ul, ...(physio ? [physio] : []), button({ label: t("hinweis.alternative"), art: "primaer", voll: true, onClick: () => { sh?.schliessen(); alternativen(x, wu); } }), button({ label: t("training.weiter"), art: "sekundaer", voll: true, onClick: () => { sh?.schliessen(); if (idx < liste().length - 1) gehe(idx + 1); } })],
      beiZu: () => zeichne(),
    });
  };

  const satzZeile = (x: UiUebung, wu: WorkoutUebung, saetze: Satz[], z: Satz, i: number, vor: Satz[], pr: Map<string, string[]>, w: Workout | undefined): HTMLElement => {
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
  // „Clip zeigen“ nur, wenn es eine Animation gibt (UX Nr. 13); sonst bleibt es bei Muskelzeile und Hinweisen
  const clipFuer = (x: UiUebung): HTMLElement => {
    const platz = h("div", { class: "tr-clip" });
    if (x.eigen) { platz.append(animationFolgt(x.id)); return platz; }
    if (clipOffen.has(x.id) && clipCache.has(x.id)) { platz.append(clipCache.get(x.id)!); return platz; }
    const knopf = button({ label: t("training.clipZeigen"), art: "sekundaer", icon: "play", onClick: () => {
      clipOffen.add(x.id);
      const pose = poseCache.get(x.id);
      if (!pose) return;
      const el = clipKarteA({ daten: { id: x.id, name: x.name, pose, muskeln: muskelnVon(inh.basis, x.id) } });
      clipCache.set(x.id, el);
      platz.replaceChildren(el);
    } });
    knopf.setAttribute("data-aktion", "clip");
    if (poseCache.has(x.id)) { if (poseCache.get(x.id)) platz.append(knopf); }
    else ladePose(x.id).then((pose) => { poseCache.set(x.id, pose ?? null); if (pose && platz.isConnected) platz.append(knopf); }, () => { poseCache.set(x.id, null); });
    return platz;
  };

  const zeichne = (): void => {
    zeichneKopf();
    zeichneBand();
    const l = liste();
    const w = appStore().hole("workouts", wid);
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
    const kopfU = h("div", { class: "tr-uebung-kopf" }, h("h2", { class: "tr-uebung-name", "data-feld": "name", tabindex: -1 }, x.name), gruppenMarke(inh, wu, l), h("p", { class: "caption" }, uebungInfo(x, wu)));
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
  const uebungInfo = (x: UiUebung, wu: WorkoutUebung): string => {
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
    stopAktivTimer?.(); // läuft die Stoppuhr, wird ihre Zeit zuerst in den Satz übernommen
    const wu = aktuelle(), x = ladeX(wu);
    if (!wu || !x || !aktivId) return;
    const z = saetzeVon(wu["id"]).find((s) => s["id"] === aktivId);
    if (!z) return;
    const r = schliesseSatz(wid, x, wu, z);
    if (!r.ok) {
      const felder = r.fehler ?? [];
      const leer = felder.every((f) => (z as unknown as Record<string, unknown>)[f] === undefined);
      toast({ text: t(leer ? "training.werteEintragen" : "training.werteFehlen", { felder: felder.map((f) => t(`training.feld.${f}` as TextKey)).join(", ") }) });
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
    const satzT = satzTextZ(x, z, undefined);
    zeichne();
    // „gespeichert“ erst melden, wenn der Speicher es bestätigt hat (UX Nr. 2); sonst klar sagen, dass es nicht gespeichert ist
    fokusAufAktion();
    void speicherBestaetigt().then((ok) => sage(ok ? t("training.satzGespeichert", { text: satzT }) : t("speicher.satzNichtGespeichert")));
    if (coachingAktiv() && nt) window.setTimeout(() => { if (!pauseZustand()) sprich(nt); }, 400);
  };
  /** Nach dem Neuzeichnen den Fokus auf die nächste Hauptaktion setzen (Tastatur/TalkBack verlieren ihn sonst auf `body`, UX Nr. 10). */
  const fokusAufAktion = (): void => {
    const ziel = fuss.querySelector<HTMLElement>('[data-aktion="satz-fertig"], [data-aktion="naechste-uebung"], [data-aktion="beenden-fuss"]');
    ziel?.focus({ preventScroll: true });
  };
  const naechstText = (x: UiUebung, wu: WorkoutUebung, z: Satz): string => {
    const nr = satzNummer(saetzeVon(wu["id"]), z);
    return t("training.naechsterSatz", { nr, text: satzTextZ(x, z, undefined) });
  };
  const prToast = (x: UiUebung, z: Satz, tr: PrTreffer[]): void => {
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
  // Beim Wechsel ins Training: Fokus auf den Übungsnamen (die Kopfzeile ist im Vollbild ausgeblendet, UX Nr. 10)
  window.setTimeout(() => koerper.querySelector<HTMLElement>(".tr-uebung-name")?.focus({ preventScroll: true }), 60);
}
