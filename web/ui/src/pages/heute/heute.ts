// Tab „Heute“ (WP10c, IA F2): Karte A „Heute dran“ (nächste Einheit des aktiven Plans), Wochen-Streak, Start.
// Ohne Plan: Leerzustand mit Link auf Übungen (Pläne kommt mit WP10d) und „Freies Training“.
import { addiereTage, dauerText, gewichtText, wochenStart } from "@fitness/core";
import { ladePose, muskelnVon } from "@fitness/render";
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { appStore, beschwerdenSicht } from "../../lib/app.ts";
import { ladeInhalt, type Inhalt } from "../../lib/inhalt.ts";
import { button } from "../../components/button.ts";
import { leerZustand } from "../../components/leer.ts";
import { clipKarteA } from "../../components/clipstage.ts";
import { aktivesWorkout, waermeHistorieVor, einstellung, fuegeUebungHinzu, heuteDatum, starteWorkout, streakDaten, workoutUebungen, saetzeVon, type PlanSatz } from "../training/logik.ts";
import { uhr } from "../training/aktiv.ts";
import { erholungKlein } from "../../components/erholung.ts";
import { banner } from "../../components/banner.ts";
import { konfliktBanner } from "../einstellungen/fasten.ts";
import { fastenHeuteKarte } from "./fastenkarte.ts";
import { mitStoppPruefung, stoppBanner } from "./stopp.ts";

type Zeile = Record<string, any>;
// App-Start ohne Adresse (Launcher/Neustart nach Kill) → laufendes Training direkt wieder öffnen; ausdrückliches Öffnen von „Heute“ bleibt unberührt.
let wiederhergestellt = !(location.hash === "" || location.hash === "#" || location.hash === "#/");

interface Naechste { plan: Zeile; einheit: Zeile; eintraege: Zeile[] }

export function naechsteEinheit(): Naechste | null {
  const s = appStore();
  const plan = (s.alle("plaene", { sichtbar: true }) as Zeile[]).filter((p) => p["aktiv"] !== false && p["archiviert"] !== true).sort((a, b) => String(a["position"] ?? "").localeCompare(String(b["position"] ?? "")))[0];
  if (!plan) return null;
  const einheiten = s.nachPosition("plan_einheiten", (z) => (z as Zeile)["plan_id"] === plan["id"], { sichtbar: true }) as Zeile[];
  if (einheiten.length === 0) return null;
  const letzte = (s.alle("workouts", { sichtbar: true }) as Zeile[]).filter((w) => w["status"] === "beendet" && w["plan_id"] === plan["id"]).sort((a, b) => b["gestartet_am"] - a["gestartet_am"])[0];
  const i = letzte ? einheiten.findIndex((e) => e["id"] === letzte["einheit_id"]) : -1;
  const einheit = einheiten[(i + 1) % einheiten.length]!;
  const eintraege = s.nachPosition("plan_eintraege", (z) => (z as Zeile)["einheit_id"] === einheit["id"], { sichtbar: true }) as Zeile[];
  return { plan, einheit, eintraege };
}

export function starteAusPlan(inh: Inhalt, n: Naechste | null): void {
  const wid = starteWorkout(n ? { name: n.einheit["name"], plan_id: n.plan["id"], einheit_id: n.einheit["id"] } : {});
  if (n) for (const e of n.eintraege) fuegeUebungHinzu(inh, wid, e["uebung_id"], { eintragId: e["id"], saetze: e["saetze"] as PlanSatz[], pause_s: e["pause_s"], block: e["block"] });
  localStorage.removeItem("fit.pause.v1");
  navigiere("/training");
}

/** Trainingsstart mit Stopp-Bestätigung (UX Nr. 1): bei aktiven Stopp-Hinweisen erst ein Sheet, danach `starteAusPlan`. `danach`: Zielroute (freies Training). */
export function startMitPruefung(inh: Inhalt, n: Naechste | null, danach?: string): void {
  mitStoppPruefung(inh, () => { starteAusPlan(inh, n); if (danach) navigiere(danach); });
}

export function seiteHeute(): HTMLElement {
  const wurzel = h("div", { class: "seite seite-heute", "data-seite": "heute" });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  // Wiederherstellung nach App-Kill: läuft ein Training, direkt dorthin (nur beim ersten Öffnen nach dem Laden)
  if (!wiederhergestellt) {
    wiederhergestellt = true;
    if (aktivesWorkout()) {
      window.setTimeout(() => navigiere("/training", true), 0);
    }
  }
  ladeInhalt().then(
    (inh) => baue(wurzel, inh),
    (err: unknown) => wurzel.replaceChildren(fehlerBlock(err)),
  );
  return wurzel;
}

const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
const datumLang = (): string => new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

function baue(wurzel: HTMLElement, inh: Inhalt): void {
  const lauf = aktivesWorkout();
  const n = naechsteEinheit();
  const teile: HTMLElement[] = [h("p", { class: "caption heute-datum" }, datumLang())];
  // Sicherheit zuerst: Stopp-Hinweise bleiben sichtbar (Nr. 1), unbekannte Beschwerde (A4.3, Nr. 22)
  teile.push(...stoppBanner(inh));
  if (beschwerdenSicht(inh).unbekannte.length > 0) {
    const b = banner({ art: "caution", text: t("liste.unbekannteBeschwerde"), aktionen: [{ label: t("heute.beschwerdenPruefen"), onClick: () => navigiere("/profil/beschwerden") }] });
    b.setAttribute("data-karte", "unbekannt-hinweis");
    teile.push(b);
  }

  if (lauf) {
    const uebungen = workoutUebungen(lauf["id"]);
    const fertig = uebungen.reduce((a, u) => a + saetzeVon(u["id"]).filter((z) => z["erledigt"] === true).length, 0);
    const start = button({ label: t("heute.fortsetzen"), art: "akzent", icon: "play", voll: true, onClick: () => navigiere("/training") });
    start.setAttribute("data-aktion", "fortsetzen");
    const uhrEl = h("span", { class: "heute-lauf-uhr" }, uhr(Date.now() - lauf["gestartet_am"]));
    teile.push(h("section", { class: "karte heute-karte heute-lauf", "data-karte": "lauf" }, h("span", { class: "heute-marke" }, t("heute.laeuft")), h("h2", {}, lauf["name"] || t("training.freiesTraining")), h("p", { class: "caption" }, t("heute.laufInfo", { n: uebungen.length, f: fertig }), " · ", uhrEl), start));
  } else if (n) {
    const sicht = beschwerdenSicht(inh);
    const saetzeGes = n.eintraege.reduce((a, e) => a + ((e["saetze"] as unknown[] | undefined)?.length ?? 0), 0);
    const minuten = Math.max(5, Math.round((saetzeGes * (45 + 90)) / 60 / 5) * 5);
    const erste = n.eintraege[0];
    const x0 = erste ? inh.byId.get(erste["uebung_id"]) : undefined;
    const ps = (erste?.["saetze"] as PlanSatz[] | undefined)?.find((s) => s.typ === "arbeit");
    const info = x0 ? [x0.kurzname || x0.name, `${(erste!["saetze"] as unknown[]).filter((s) => (s as PlanSatz).typ !== "aufwaerm").length} × ${ps?.ziel.wdh_max ?? ps?.ziel.wdh_min ?? "–"}`, ps?.ziel.gewicht_kg ? gewichtText(ps.ziel.gewicht_kg, einstellung<"kg" | "lb">("einheit")) : ""].filter(Boolean).join(" · ") : "";
    const stat = (e: Zeile): string => sicht.status(e["uebung_id"]);
    const zAus = sicht.aktiv ? n.eintraege.filter((e) => stat(e) === "ausblenden").length : 0;
    const zVor = sicht.aktiv ? n.eintraege.filter((e) => stat(e) === "vorsicht").length : 0;
    const zUn = sicht.aktiv ? n.eintraege.filter((e) => stat(e) === "unbewertet").length : 0;
    const start = button({ label: t("heute.starten"), art: "akzent", icon: "play", voll: true, onClick: () => startMitPruefung(inh, n) });
    start.setAttribute("data-aktion", "training-starten");
    const karte = h("section", { class: "karte heute-karte", "data-karte": "heute-dran" },
      h("span", { class: "heute-marke" }, t("heute.dran")),
      h("h2", {}, n.einheit["name"]),
      h("p", { class: "caption" }, t("heute.einheitInfo", { n: n.eintraege.length, min: minuten })),
      info ? h("p", { class: "heute-naechstes" }, h("strong", {}, t("heute.alsNaechstes")), " ", info) : null);
    const clipPlatz = h("div", { class: "heute-clip" });
    karte.append(clipPlatz);
    if (x0) ladePose(x0.id).then((pose) => { if (pose) clipPlatz.append(clipKarteA({ daten: { id: x0.id, name: x0.name, pose, muskeln: muskelnVon(inh.basis, x0.id) } })); }, () => undefined);
    if (zAus + zVor + zUn > 0) {
      const teileText = [zAus ? t("heute.nichtEmpfohlen", { n: zAus }) : "", zVor ? t("heute.mitVorsicht", { n: zVor }) : "", zUn ? t("heute.ungeprueft", { n: zUn }) : ""].filter(Boolean).join(" · ");
      const tausch = h("a", { class: "heute-tauschen", href: `#/plaene/${encodeURIComponent(n.plan["id"])}/${encodeURIComponent(n.einheit["id"])}`, "data-aktion": "im-plan-tauschen" }, t("heute.imPlanTauschen"));
      const hin = h("p", { class: "heute-hinweis", role: "note", "data-feld": "angepasst", "data-aus": String(zAus), "data-vorsicht": String(zVor) }, icon(zAus ? "verboten" : "vorsicht", 20), h("span", {}, teileText, " "), tausch);
      karte.append(hin);
    }
    karte.append(start);
    teile.push(karte);
  } else {
    teile.push(leerZustand({ icon: "heute", text: t("heute.keinPlan"), aktion: t("heute.zuUebungen"), onAktion: () => navigiere("/plaene") }));
  }

  if (!lauf) {
    const frei = button({ label: t("heute.frei"), art: "sekundaer", icon: "plus", voll: true, onClick: () => startMitPruefung(inh, null, "/uebungen") });
    frei.setAttribute("data-aktion", "freies-training");
    teile.push(frei);
  }

  const fk = fastenHeuteKarte();
  if (fk) teile.push(...konfliktBanner(() => baue(wurzel, inh)), fk);

  // Wochen-Streak (Core `wochenStreak`): beendete Trainings, Ziel aus Einstellung
  const { streak, tage } = streakDaten();
  const start = wochenStart(heuteDatum());
  const punkte = WOCHENTAGE.map((tag, i) => {
    const d = addiereTage(start, i);
    const an = tage.has(d);
    return h("li", { class: `streak-tag${an ? " streak-an" : ""}${d === heuteDatum() ? " streak-heute" : ""}`, "aria-label": `${tag}${an ? ": " + t("heute.trainiert") : ""}` }, h("span", { class: "caption" }, tag), h("span", { class: "streak-punkt" }, an ? icon("haken", 18) : null));
  });
  teile.push(h("section", { class: "karte heute-streak", "data-karte": "streak" },
    h("div", { class: "streak-kopf" }, h("strong", { class: "streak-zahl" }, t("heute.wochenInFolge", { n: streak.aktuell })), h("p", { class: "caption" }, t("heute.streakInfo", { ziel: streak.diese_woche.ziel, n: streak.diese_woche.anzahl }))),
    h("ul", { class: "streak-woche" }, ...punkte)));

  teile.push(erholungKlein(inh));
  wurzel.replaceChildren(...teile);
  wurzel.setAttribute("data-bereit", "1");
  if (!wurzel.hasAttribute("data-abo")) {
    wurzel.setAttribute("data-abo", "1");
    // Nach Sync/Import neu zeichnen (Fasten-Konflikte, Stopp-Hinweise, Beschwerden)
    const ab = appStore().abonniere((e) => { if (!wurzel.isConnected) { ab(); return; } if (e.quelle !== "lokal") baue(wurzel, inh); });
  }
  waermeHistorieVor();
  void dauerText;
}
