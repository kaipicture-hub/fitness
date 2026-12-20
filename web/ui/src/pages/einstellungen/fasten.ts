// Fasten-Karte (WP10f, ADF wie v0.3 + Gate). Regeln und Sperren kommen ausschließlich aus dem Core (training/fasten.ts, fastengate.ts, A6.1/A6.2);
// hier steht keine eigene Fachlogik. Texte: FACHGRUNDLAGEN.md §5/§7 (data/nutrition), über texte.de.json.
import {
  GATE_FRAGEN, addiereTage, bewerteFastenGate, bmiVon, erstelleGate, gateFreigabe, isoWochentag, pruefeAusnahme, pruefeAusnahmeEntfernen,
  pruefeFastenPlan, pruefeGateImVerlauf, tagestyp,
  type FastenAusnahmeEin, type FastenPlanEin, type GateAntwort, type GateBestaetigung, type GateEin, type GateFrage,
} from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { appStore } from "../../lib/app.ts";
import { banner } from "../../components/banner.ts";
import { button } from "../../components/button.ts";
import { oeffneSheet, type SheetHandle } from "../../components/sheet.ts";
import { toast } from "../../components/toast.ts";
import { auswahlGruppe } from "../profil/auswahl.ts";
import { antwortenOhneMarker, profilZeilen, unklarAusProfil } from "../profil/logik.ts";
import { einstellung, setzeEinstellung } from "../profil/einstellungen.ts";
import { heuteDatum } from "../training/logik.ts";
import { FASTTAG_KCAL, alsPlan, ausnahmen, aktuellerFastenPlan, entferneKonfliktAusnahme, fastenKonfliktListe, letztesGewicht, profilWerte, sperreAktuell } from "./fastenlogik.ts";

type Zeile = Record<string, any>;

const klick = <E extends HTMLElement>(el: E, f: () => void): E => { el.addEventListener("click", f); return el; };

// ------------------------------------------------------------------ Daten (fastenlogik.ts)
const fastenTage = (): { datum: string; geschafft: boolean | null }[] => (appStore().alle("fasten_tage", { sichtbar: true }) as Zeile[]).map((a) => ({ datum: a["datum"], geschafft: a["geschafft"] ?? null }));
void fastenTage;

/** Fasttage der laufenden Woche (Mo–So) laut Plan und Ausnahmen – neutrale Anzeige, kein Zähler „in Folge“. */
const wochenFasttage = (plan: FastenPlanEin, aus: FastenAusnahmeEin[], heute: string): number => {
  const montag = addiereTage(heute, -(isoWochentag(heute) - 1));
  let n = 0;
  for (let i = 0; i < 7; i++) if (tagestyp(addiereTage(montag, i), plan, aus) === "fasttag") n++;
  return n;
};

const datumLang = (d: string): string => new Date(`${d}T12:00:00`).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
const fehlerText = (f: string, konflikt?: string): string => t(`einst.fasten.fehler.${f}` as TextKey, { datum: konflikt ? datumLang(konflikt) : "" });

// ------------------------------------------------------------------ Gate-Sheet
function oeffneGate(beiFertig: () => void): void {
  const heute = heuteDatum();
  const pw = profilWerte(heute);
  const antworten: Partial<Record<GateFrage, GateAntwort>> = {};
  // D1 (Opus-Auflage Diabetes): Gate-Fragen aus der Beschwerde vorbelegen. Typ 1 → diabetes_typ1 = ja; Typ 1 oder Unterzucker-Medikamente
  // ja/unklar → diabetes_unterzucker = ja. Bei „weiß ich nicht“ zum Typ wird nichts vorbelegt (nie „nein“).
  const vorbelegt = new Set<GateFrage>();
  const diab = profilZeilen().find((z) => z.aktiv !== false && z.condition_id === "diabetes");
  if (diab) {
    const a = antwortenOhneMarker(diab.antworten), unklar = unklarAusProfil(diab.antworten);
    const typ1 = a["typ"] === "typ1" && !unklar.has("typ");
    const unter = a["unterzucker"] === "ja" || unklar.has("unterzucker");
    if (typ1) { antworten.diabetes_typ1 = "ja"; vorbelegt.add("diabetes_typ1"); }
    if (typ1 || unter) { antworten.diabetes_unterzucker = "ja"; vorbelegt.add("diabetes_unterzucker"); }
  }
  const abweichung = h("p", { class: "feld-fehler", role: "status", "data-info": "gate-abweichung" });
  const wurzel = h("div", { class: "einst-gate", "data-bereich": "fasten-gate" });
  let sheet: SheetHandle | null = null;
  const num = (id: string, label: string, wert: number | null, min: number, max: number, step = "1"): { zeile: HTMLElement; wert: () => number | null } => {
    const inp = h("input", { class: "feld-text", id, type: "number", inputmode: "decimal", min: String(min), max: String(max), step, value: wert === null ? "" : String(wert).replace(".", ",") }) as HTMLInputElement;
    inp.value = wert === null ? "" : String(wert);
    return { zeile: h("div", { class: "einst-feld" }, h("label", { class: "feld-label", for: id }, label), inp), wert: () => (inp.value.trim() === "" || !Number.isFinite(Number(inp.value)) ? null : Number(inp.value)) };
  };
  const gj = num("gate-gj", t("einst.fasten.gate.geburtsjahr"), einstellung<number | null>("geburtsjahr"), 1900, 2100);
  const gr = num("gate-gr", t("einst.fasten.gate.groesse"), einstellung<number | null>("koerpergroesse_cm"), 50, 260, "0.5");
  const gw = num("gate-gw", t("einst.fasten.gate.gewicht"), letztesGewicht(), 20, 500, "0.1");
  const fehler = h("p", { class: "feld-fehler", role: "alert" });

  const frageSicht = (): void => {
    const fragen = GATE_FRAGEN.map((f) => auswahlGruppe({
      legende: t(`einst.fasten.gate.frage.${f}` as TextKey), wert: antworten[f] ?? null, schluessel: `gate-${f}`,
      optionen: [{ id: "ja", text: t("einst.fasten.gate.ja") }, { id: "nein", text: t("einst.fasten.gate.nein") }, { id: "keine_angabe", text: t("einst.fasten.gate.keine"), unklar: true }],
      onWaehl: (id) => { antworten[f] = id as GateAntwort; abweichung.textContent = [...vorbelegt].some((q) => antworten[q] !== "ja") ? t("einst.fasten.gate.abweichung") : ""; },
    }));
    wurzel.replaceChildren(
      h("p", {}, t("einst.fasten.gate.text")),
      h("p", { class: "caption" }, t("einst.fasten.gate.nichtAngeboten")),
      h("h3", {}, t("einst.fasten.gate.angaben")), gj.zeile, gr.zeile, gw.zeile,
      ...(vorbelegt.size ? [h("p", { class: "caption", "data-info": "gate-vorbelegt" }, t("einst.fasten.gate.vorbelegt"))] : []), abweichung,
      ...fragen, fehler,
      button({ label: t("einst.fasten.gate.auswerten"), art: "primaer", voll: true, onClick: auswerten }),
    );
  };

  const auswerten = (): void => {
    const jahr = gj.wert(), groesse = gr.wert(), kg = gw.wert();
    const bmi = groesse !== null && kg !== null ? bmiVon(kg, groesse) : null;
    const alter = jahr !== null ? Number(heute.slice(0, 4)) - jahr : null;
    const b = bewerteFastenGate({ alter, bmi, antworten, beschwerden: pw.beschwerden });
    if (b.ergebnis === "unvollstaendig") { fehler.textContent = t("einst.fasten.gate.unvollstaendig"); return; }
    // Eingaben des Nutzers ins Profil übernehmen (nur wenn gesetzt/geändert).
    if (jahr !== null && jahr !== einstellung<number | null>("geburtsjahr")) setzeEinstellung("geburtsjahr", jahr);
    if (groesse !== null && groesse !== einstellung<number | null>("koerpergroesse_cm")) setzeEinstellung("koerpergroesse_cm", groesse);
    if (kg !== null && kg !== letztesGewicht()) appStore().einfuegen("koerperwerte", { datum: heute, gewicht_kg: kg });
    ergebnisSicht(b);
  };

  const ergebnisSicht = (b: ReturnType<typeof bewerteFastenGate>): void => {
    if (b.ergebnis === "gesperrt") {
      speichere(erstelleGate(b, heute, []));
      wurzel.replaceChildren(banner({ art: "info", titel: t("einst.fasten.gesperrt"), text: t("einst.fasten.gesperrtText") }), button({ label: t("einst.fasten.schliessen"), art: "sekundaer", voll: true, onClick: () => sheet?.schliessen() }));
      return;
    }
    const noetig = b.bestaetigungen;
    const haken: GateBestaetigung[] = [];
    const meld = h("p", { class: "feld-fehler", role: "alert" });
    const box = (bst: GateBestaetigung): HTMLElement => {
      const id = `gate-b-${bst}`;
      const cb = h("input", { type: "checkbox", id, class: "einst-haken" }) as HTMLInputElement;
      cb.addEventListener("change", () => { const i = haken.indexOf(bst); if (cb.checked && i < 0) haken.push(bst); if (!cb.checked && i >= 0) haken.splice(i, 1); });
      return h("label", { class: "einst-haken-zeile", for: id }, cb, h("span", {}, t(bst === "aerztlich" ? "einst.fasten.gate.bestaetigeArzt" : "einst.fasten.gate.bestaetigeDosis")));
    };
    wurzel.replaceChildren(
      banner({ art: b.ergebnis === "frei" ? "success" : "caution", text: t(b.ergebnis === "frei" ? "einst.fasten.gate.ergebnisFrei" : "einst.fasten.gate.ergebnisArzt") }),
      ...noetig.map(box), meld,
      button({
        label: t("einst.fasten.gate.aktivieren"), art: "primaer", voll: true,
        onClick: () => {
          const g = erstelleGate(b, heute, haken);
          if (!g) { meld.textContent = t("einst.fasten.gate.bestaetigungFehlt"); return; }
          speichere(g);
          sheet?.schliessen();
          toast({ text: t("einst.fasten.gespeichert") });
        },
      }),
    );
  };

  const speichere = (g: ReturnType<typeof erstelleGate>): void => {
    if (!g) return;
    const s = appStore();
    const vorhanden = aktuellerFastenPlan();
    if (vorhanden) s.aendere("fasten_plaene", vorhanden["id"], { gate: g } as never);
    else s.einfuegen("fasten_plaene", { typ: "adf", gueltig_ab: heute, adf: { start_datum: addiereTage(heute, 1), rhythmus: 2 }, gate: g } as never);
  };

  frageSicht();
  sheet = oeffneSheet({ titel: t("einst.fasten.gate.titel"), inhalt: [wurzel], beiZu: beiFertig });
}

// ------------------------------------------------------------------ Tag-Sheet
function oeffneTag(datum: string, beiFertig: () => void): void {
  const heute = heuteDatum();
  const plan = alsPlan(aktuellerFastenPlan());
  const aus = ausnahmen();
  const eigene = aus.find((a) => a.datum === datum);
  const typ = tagestyp(datum, plan, aus);
  const meld = h("p", { class: "feld-fehler", role: "alert" });
  let sheet: SheetHandle | null = null;
  const zu = (): void => { sheet?.schliessen(); };
  const setzeTyp = (neu: "plan" | "fasten" | "essen"): void => {
    const s = appStore();
    const id = `fa-${datum}`;
    if (neu === "plan") {
      const p = pruefeAusnahmeEntfernen(plan, aus, datum);
      if (!p.ok) { meld.textContent = fehlerText(p.fehler ?? "gesperrt", p.konflikt_datum); return; }
      if (eigene) s.loesche("fasten_ausnahmen", id);
    } else {
      const p = pruefeAusnahme(plan, aus, { datum, typ: neu });
      if (!p.ok) { meld.textContent = fehlerText(p.fehler ?? "gesperrt", p.konflikt_datum); return; }
      s.setze("fasten_ausnahmen", id, { datum, typ: neu });
    }
    zu();
  };
  const knopf = (label: string, wert: "plan" | "fasten" | "essen", gedrueckt: boolean): HTMLElement =>
    klick(h("button", { type: "button", class: "einst-wahl", "aria-pressed": String(gedrueckt), "data-tag": wert }, label), () => setzeTyp(wert));
  const tageEintrag = (appStore().alle("fasten_tage", { sichtbar: true }) as Zeile[]).find((x) => x["datum"] === datum);
  const geschafft = (wert: boolean): void => { appStore().setze("fasten_tage", `ft-${datum}`, { datum, geschafft: wert } as never); toast({ text: t("einst.fasten.geschafftEintrag") }); zu(); };
  const inhalt: (Node | null)[] = [
    h("p", { class: "einst-tagtyp" }, `${t("einst.fasten.tagTyp")}: `, h("b", {}, typ === "fasttag" ? t("einst.fasten.fasttag") : t("einst.fasten.esstag"))),
    typ === "fasttag" ? h("p", { class: "caption", "data-info": "fasttag-menge" }, t("einst.fasten.fasttagMenge", { kcal: FASTTAG_KCAL.standard, min: FASTTAG_KCAL.minimum })) : null,
    h("div", { class: "einst-wahlen", role: "group", "aria-label": t("einst.fasten.tagTyp") }, knopf(t("einst.fasten.tagPlan"), "plan", !eigene), knopf(t("einst.fasten.tagFasten"), "fasten", eigene?.typ === "fasten"), knopf(t("einst.fasten.tagEssen"), "essen", eigene?.typ === "essen")),
    meld,
  ];
  if (typ === "fasttag" && datum <= heute) {
    inhalt.push(h("h3", {}, t("einst.fasten.geschafft")), h("div", { class: "einst-wahlen", role: "group", "aria-label": t("einst.fasten.geschafft") },
      klick(h("button", { type: "button", class: "einst-wahl", "aria-pressed": String(tageEintrag?.["geschafft"] === true), "data-geschafft": "1" }, t("einst.fasten.geschafftJa")), () => geschafft(true)),
      klick(h("button", { type: "button", class: "einst-wahl", "aria-pressed": String(tageEintrag?.["geschafft"] === false), "data-geschafft": "0" }, t("einst.fasten.geschafftNein")), () => geschafft(false))));
  }
  sheet = oeffneSheet({ titel: datumLang(datum), inhalt: inhalt.filter((n): n is Node => n !== null), beiZu: beiFertig });
}

// ------------------------------------------------------------------ Konflikte nach Sync (A6.2)
const datumKurz = (d: string): string => new Date(`${d}T12:00:00`).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" });
/** Banner je Konflikt: zwei Fasttage in Folge (z. B. nach dem Abgleich zweier Geräte), mit „Ausnahme entfernen“. */
export function konfliktBanner(neu: () => void): HTMLElement[] {
  return fastenKonfliktListe().map((k) => {
    const b = banner({
      art: "caution", titel: t("einst.fasten.konflikt.titel"), text: t("einst.fasten.konflikt.text", { a: datumKurz(k.datum), b: datumKurz(k.folgetag) }),
      aktionen: k.ausnahme ? [{ label: t("einst.fasten.konflikt.entfernen"), onClick: () => { if (entferneKonfliktAusnahme(k)) { toast({ text: t("einst.fasten.konflikt.entfernt") }); neu(); } } }] : [],
    });
    b.setAttribute("data-konflikt", k.datum);
    return b;
  });
}

// ------------------------------------------------------------------ Karte
export function fastenKarte(): HTMLElement {
  const wurzel = h("section", { class: "karte abschnitt", "aria-labelledby": "fa-titel", "data-bereich": "einst-fasten" });
  const zeichne = (): void => {
    const heute = heuteDatum();
    const s = appStore();
    let planZ = aktuellerFastenPlan();
    const kinder: Node[] = [h("h2", { id: "fa-titel" }, t("einst.fasten.titel")), h("p", { class: "caption" }, t("einst.fasten.einleitung"))];
    if (!planZ) {
      kinder.push(h("p", {}, t("einst.fasten.startText")), button({ label: t("einst.fasten.start"), art: "primaer", onClick: () => oeffneGate(zeichne) }));
      wurzel.replaceChildren(...kinder);
      return;
    }
    // Verlaufsprüfung (A6.2) läuft zentral nach jeder Änderung (fastenlogik.ts/Wächter); hier nur Anzeige.
    const gate = planZ["gate"] as GateEin | undefined;
    const pw = profilWerte(heute);
    const verlauf = pruefeGateImVerlauf(gate, { ...pw, heute });
    const autoPausiert = !!gate?.pausiert_seit && sperreAktuell(heute);
    const plan = alsPlan(planZ)!;
    const frei = gateFreigabe(plan.gate, heute);
    const ende = button({ label: t("einst.fasten.beenden"), art: "ghost", onClick: () => { if (confirm(t("einst.fasten.beendenFrage"))) { s.loesche("fasten_plaene", planZ!["id"]); toast({ text: t("einst.fasten.beendet") }); zeichne(); } } });
    const recheck = button({ label: t("einst.fasten.checkNeu"), art: "sekundaer", onClick: () => oeffneGate(zeichne) });
    wurzel.setAttribute("data-gate", frei);
    if (frei === "gesperrt") {
      kinder.push(banner({ art: "info", titel: t("einst.fasten.gesperrt"), text: t("einst.fasten.gesperrtText") }), recheck, ende);
    } else if (frei === "pausiert") {
      kinder.push(banner({ art: "info", text: autoPausiert ? t("einst.fasten.pausiertAuto") : t("einst.fasten.pausiert", { datum: datumLang(plan.gate?.pausiert_seit ?? heute) }) }));
      if (!autoPausiert) kinder.push(button({ label: t("einst.fasten.fortsetzen"), art: "primaer", onClick: () => { const g = { ...(plan.gate as GateEin) }; delete g.pausiert_seit; s.aendere("fasten_plaene", planZ!["id"], { gate: g } as never); zeichne(); } }));
      kinder.push(recheck, ende);
    } else if (frei === "aerztlich_offen" || frei === "abgelaufen" || frei === "offen") {
      kinder.push(banner({ art: "caution", text: t(frei === "abgelaufen" ? "einst.fasten.abgelaufen" : "einst.fasten.aerztlichOffen") }), recheck, ende);
    } else {
      // Fasten ist freigegeben (frei oder ärztlich bestätigt).
      const aus = ausnahmen();
      if (verlauf.neuPruefen) kinder.push(banner({ art: "caution", text: t("einst.fasten.neuPruefen"), aktionen: [{ label: t("einst.fasten.checkNeu"), onClick: () => oeffneGate(zeichne) }] }));
      kinder.push(banner({ art: frei === "frei" ? "success" : "caution", text: t(frei === "frei" ? "einst.fasten.checkOk" : "einst.fasten.checkArzt") }));
      kinder.push(...konfliktBanner(zeichne));
      // Plan: erster Fasttag
      const inp = h("input", { class: "feld-text", id: "fa-start", type: "date", value: plan.adf?.start_datum ?? heute }) as HTMLInputElement;
      const meld = h("p", { class: "feld-fehler", role: "alert" });
      kinder.push(
        h("div", { class: "einst-feld" }, h("label", { class: "feld-label", for: "fa-start" }, t("einst.fasten.start_datum")), inp, h("p", { class: "caption" }, t("einst.fasten.startHinweis"))),
        meld,
        button({
          label: t("einst.fasten.speichern"), art: "sekundaer",
          onClick: () => {
            if (!inp.value) { meld.textContent = fehlerText("start_fehlt"); return; }
            const neu = { ...plan, adf: { start_datum: inp.value, rhythmus: plan.adf?.rhythmus ?? 2 } } as FastenPlanEin;
            const p = pruefeFastenPlan(neu, aus, heute);
            if (!p.ok) { meld.textContent = p.konflikte.length ? fehlerText("konflikt") : fehlerText(p.fehler[0] ?? "start_fehlt"); return; }
            meld.textContent = "";
            s.aendere("fasten_plaene", planZ!["id"], { adf: { start_datum: inp.value, rhythmus: plan.adf?.rhythmus ?? 2 } } as never);
            toast({ text: t("einst.fasten.gespeichert") });
            zeichne();
          },
        }),
      );
      // Heute + Serie
      const heuteTyp = tagestyp(heute, plan, aus);
      kinder.push(h("p", { class: "einst-heute", "data-info": "fasten-heute" }, `${t("einst.fasten.heute")}: `, h("b", {}, heuteTyp === "fasttag" ? t("einst.fasten.fasttag") : t("einst.fasten.esstag"))), h("p", { class: "caption", "data-info": "fasten-woche" }, t("einst.fasten.woche", { n: wochenFasttage(plan, aus, heute) })), h("p", { class: "caption", "data-info": "fasttag-menge" }, t("einst.fasten.fasttagMenge", { kcal: FASTTAG_KCAL.standard, min: FASTTAG_KCAL.minimum })));
      // 4 Wochen ab Montag der laufenden Woche
      const montag = addiereTage(heute, -(isoWochentag(heute) - 1));
      const kopf = h("div", { class: "einst-woche einst-woche-kopf", "aria-hidden": "true" }, ...[1, 2, 3, 4, 5, 6, 7].map((i) => h("span", {}, t(`einst.fasten.wd${i}` as TextKey))));
      const raster = h("div", { class: "einst-kalender", role: "group", "aria-label": t("einst.fasten.kalender") }, kopf);
      for (let w = 0; w < 4; w++) {
        const zeile = h("div", { class: "einst-woche" });
        for (let d = 0; d < 7; d++) {
          const datum = addiereTage(montag, w * 7 + d);
          const ty = tagestyp(datum, plan, aus);
          const eigen = aus.some((a) => a.datum === datum);
          zeile.append(klick(h("button", {
            type: "button", class: `einst-tag ${ty === "fasttag" ? "fast" : "ess"}${datum === heute ? " heute" : ""}${eigen ? " eigen" : ""}`, "data-datum": datum, "data-typ": ty,
            "aria-label": `${datumLang(datum)}: ${t(ty === "fasttag" ? "einst.fasten.fasttag" : "einst.fasten.esstag")}`,
          }, h("span", { class: "einst-tag-nr" }, String(Number(datum.slice(8)))), h("span", { class: "einst-tag-typ", "aria-hidden": "true" }, ty === "fasttag" ? "F" : "E")), () => oeffneTag(datum, zeichne)));
        }
        raster.append(zeile);
      }
      kinder.push(raster);
      kinder.push(h("p", { class: "caption" }, t("einst.fasten.esstage")), banner({ art: "info", text: t("einst.fasten.hinweisFasttag") }));
      kinder.push(h("div", { class: "einst-reihe" }, button({ label: t("einst.fasten.pausieren"), art: "sekundaer", onClick: () => { s.aendere("fasten_plaene", planZ!["id"], { gate: { ...(plan.gate as GateEin), pausiert_seit: heute } } as never); zeichne(); } }), recheck, ende));
    }
    wurzel.replaceChildren(...kinder);
  };
  zeichne();
  return wurzel;
}
