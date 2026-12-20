// Onboarding (F1): Ziel → Ort → „Was ich habe“ → Level → Beschwerden (optional) → „Heute“. Jeder Schritt überspringbar; alles später
// unter Profil änderbar. Gespeichert wird schrittweise (Abbruch verliert nichts), `onboarding_fertig` erst am Ende oder beim Überspringen.
import { suche } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { sage } from "../../lib/announce.ts";
import { ladeInhalt, type Inhalt } from "../../lib/inhalt.ts";
import { habeVon, type OrtArt } from "../../lib/app.ts";
import { chip } from "../../components/chip.ts";
import { segment } from "../../components/segment.ts";
import { button } from "../../components/button.ts";
import { ersetzeKinder, auswahlGruppe } from "./auswahl.ts";
import { beschwerdeErfassen } from "./erfassen.ts";
import { profilZeilen } from "./logik.ts";
import { aktiverPlanId, aktiviere, bewerte, ladeVorlagen, uebernehmeVorlage, type Vorlage as PlanVorlage } from "../plaene/logik.ts";
import { badgesVon, zaehle } from "../plaene/anzeige.ts";
import { alleEintraege } from "../plaene/vorlagen.ts";
import { beschwerdenSicht } from "../../lib/app.ts";
import { banner } from "../../components/banner.ts";
import {
  LEVEL, ORT_ARTEN, ZIELE, einrichtungFertig, einstellung, ortDerArt, setzeEinstellung, setzeStandardort, speichereOrt, vorlage, type Level, type Vorlage, type Ziel,
} from "./einstellungen.ts";

const SCHRITTE = 6;
const GRUPPEN_REIHENFOLGE = ["basis", "haushalt", "komfort", "freihantel", "bank", "stange", "band", "aufhaengung", "kleingeraet", "kabel", "maschine", "cardio", "outdoor"];

interface Zustand {
  schritt: number;
  ziele: Set<Ziel>;
  orte: Set<OrtArt>;
  standard: OrtArt | null;
  haben: Record<string, Set<string>>;
  ortTab: OrtArt;
  level: Level;
  beschwerdeFlow: boolean;
  /** gewählte Plan-Vorlage (optionaler Schritt 6) */
  vorlageId: string | null;
}

export function seiteOnboarding(): HTMLElement {
  const wurzel = h("div", { class: "seite seite-start", "data-seite": "start" });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  ladeInhalt().then(
    (inh) => {
      baue(wurzel, inh);
      wurzel.setAttribute("data-bereit", "1");
    },
    (err: unknown) => {
      ersetzeKinder(wurzel, fehlerBlock(err));
      wurzel.setAttribute("data-bereit", "fehler");
    },
  );
  return wurzel;
}

function startZustand(inh: Inhalt): Zustand {
  const orte = new Set<OrtArt>();
  const haben: Record<string, Set<string>> = {};
  for (const art of ORT_ARTEN) {
    const o = ortDerArt(art);
    if (o) {
      orte.add(art);
      haben[art] = habeVon(inh, o);
    }
  }
  const std = ORT_ARTEN.find((a) => ortDerArt(a)?.ist_standard) ?? null;
  return {
    schritt: 1,
    ziele: new Set(einstellung<Ziel[]>("ziele")),
    orte: orte.size ? orte : new Set<OrtArt>(),
    standard: std,
    haben,
    ortTab: [...orte][0] ?? "zuhause",
    level: einstellung<Level>("level"),
    beschwerdeFlow: false,
    vorlageId: null,
  };
}

function baue(wurzel: HTMLElement, inh: Inhalt): void {
  const bereitsFertig = einrichtungFertig();
  const z = startZustand(inh);
  const ende = (): void => {
    setzeEinstellung("onboarding_fertig", true);
    try { sessionStorage.removeItem("fit.start.schritt"); } catch { /* egal */ }
    sage(t("start.fertig"));
    navigiere(bereitsFertig ? "/profil" : "/heute");
  };
  const gehe = (n: number, ausVerlauf = false): void => {
    z.schritt = n;
    // Systemzurück geht einen Schritt zurück statt die App zu verlassen (UX Nr. 20)
    if (!ausVerlauf) history.pushState({ start: n }, "");
    try { sessionStorage.setItem("fit.start.schritt", String(n)); } catch { /* egal */ }
    zeige();
    document.querySelector<HTMLElement>("main.inhalt")?.scrollTo({ top: 0 });
    wurzel.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  };
  const weiter = (speichern?: () => void): void => {
    speichern?.();
    if (z.schritt >= SCHRITTE) ende();
    else gehe(z.schritt + 1);
  };

  const rahmen = (titel: string, hilfe: string, inhalt: Node[], speichern?: () => void, weiterLabel = t("start.weiter")): void => {
    const fortschritt = h("progress", { class: "start-fortschritt", max: SCHRITTE, value: z.schritt, "aria-label": t("start.fortschritt", { n: z.schritt, von: SCHRITTE }) });
    ersetzeKinder(wurzel, 
      h("div", { class: "start-kopf" }, h("p", { class: "caption start-schritt" }, t("start.fortschritt", { n: z.schritt, von: SCHRITTE })), fortschritt),
      h("h2", { class: "erf-titel", tabindex: -1 }, titel),
      h("p", { class: "start-hilfe" }, hilfe),
      ...inhalt,
      h(
        "div",
        { class: "erf-nav start-nav" },
        button({ label: weiterLabel, art: "primaer", voll: true, onClick: () => weiter(speichern) }),
        h(
          "div",
          { class: "reihe start-zweit" },
          z.schritt > 1 ? button({ label: t("beschw.zurueck"), art: "sekundaer", onClick: () => gehe(z.schritt - 1) }) : null,
          z.schritt < SCHRITTE ? button({ label: t("start.ueberspringen"), art: "ghost", onClick: () => gehe(z.schritt + 1) }) : null,
        ),
        h("p", { class: "caption" }, t("start.spaeter")),
        button({ label: bereitsFertig ? t("start.abbrechen") : t("start.spaeterKnopf"), art: "ghost", onClick: () => (bereitsFertig ? navigiere("/profil") : ende()) }),
      ),
    );
  };

  // ---- 1 Ziele
  const schrittZiele = (): void => {
    const reihe = h("div", { class: "reihe", role: "group", "aria-label": t("start.ziele.titel") });
    for (const id of ZIELE) {
      reihe.append(chip({ label: t(`start.ziele.${id}` as never), ausgewaehlt: z.ziele.has(id), onChange: (an) => (an ? z.ziele.add(id) : z.ziele.delete(id)) }));
    }
    rahmen(t("start.ziele.titel"), t("start.ziele.hilfe"), [reihe], () => setzeEinstellung("ziele", ZIELE.filter((x) => z.ziele.has(x))));
  };

  // ---- 2 Orte
  const schrittOrte = (): void => {
    const reihe = h("div", { class: "reihe", role: "group", "aria-label": t("start.orte.titel") });
    for (const art of ORT_ARTEN) {
      reihe.append(
        chip({
          label: t(`ort.${art}` as never),
          ausgewaehlt: z.orte.has(art),
          onChange: (an) => {
            if (an) z.orte.add(art);
            else z.orte.delete(art);
            if (z.standard && !z.orte.has(z.standard)) z.standard = null;
            std.hidden = z.orte.size < 2;
          },
        }),
      );
    }
    const std = h("div", { class: "start-std" }, h("p", { class: "start-label" }, t("start.orte.standard")), segment<OrtArt>({ label: t("start.orte.standard"), wert: z.standard && z.orte.has(z.standard) ? z.standard : "zuhause", optionen: ORT_ARTEN.map((a) => ({ wert: a, label: t(`ort.${a}` as never) })), onChange: (a) => (z.standard = a) }));
    std.hidden = z.orte.size < 2;
    rahmen(t("start.orte.titel"), t("start.orte.hilfe"), [reihe, std], () => {
      // Orte anlegen/behalten; Ausstattung erst im nächsten Schritt. Ohne Auswahl bleibt alles beim Alten.
      if (z.orte.size === 0) return;
      for (const art of ORT_ARTEN) if (z.orte.has(art) && !ortDerArt(art)) speichereOrt(inh, art, z.haben[art] ?? vorlage(inh, "koerper", art), false);
      const ersterOrt = [...z.orte][0]!;
      const sd = z.standard && z.orte.has(z.standard) ? z.standard : z.orte.size === 1 ? ersterOrt : (z.standard ?? "zuhause");
      z.standard = sd;
      setzeStandardort(sd);
      z.ortTab = z.orte.has(z.ortTab) ? z.ortTab : ersterOrt;
    });
  };

  // ---- 3 Equipment „Was ich habe“
  const schrittEquipment = (): void => {
    if (z.orte.size === 0) {
      // ohne Ortwahl: Zuhause mit Körpergewicht + Haushalt als Voreinstellung
      z.orte.add("zuhause");
      z.standard = "zuhause";
    }
    if (!z.orte.has(z.ortTab)) z.ortTab = [...z.orte][0]!;
    const art = z.ortTab;
    z.haben[art] ??= vorlage(inh, "koerper", art);
    const have = z.haben[art]!;
    const zaehler = h("p", { class: "start-zaehler", role: "status", "aria-live": "polite", "data-info": "zaehler" });
    const aktualisiere = (): void => {
      const r = suche.zaehleMoeglich(inh.katalog, inh.equipment, have);
      zaehler.textContent = t("start.equip.zaehler", { n: r.moeglich, gesamt: r.gesamt });
    };
    const vorlagen: Vorlage[] = art === "gym" ? ["koerper", "studio"] : ["koerper", "homegym"];
    const vorlagenReihe = h("div", { class: "reihe", role: "group", "aria-label": t("start.equip.vorlagen") });
    for (const v of vorlagen) {
      vorlagenReihe.append(
        button({
          label: t(`start.equip.vorlage.${v}` as never),
          art: "sekundaer",
          onClick: () => {
            z.haben[art] = vorlage(inh, v, art);
            schrittEquipment();
            sage(zaehler.textContent ?? "");
          },
        }),
      );
    }
    const gruppen = h("div", { class: "start-gruppen" });
    const eintraege = inh.equipment.filter((e) => e.ort.includes(art));
    for (const g of GRUPPEN_REIHENFOLGE) {
      const liste = eintraege.filter((e) => e.gruppe === g);
      if (!liste.length) continue;
      const summary = h("summary", {}, h("span", {}, t(`start.equip.gruppe.${g}` as never)), h("span", { class: "caption start-anzahl" }, `${liste.filter((e) => have.has(e.id)).length}/${liste.length}`));
      const chips = h("div", { class: "reihe start-chips" });
      for (const e of liste) {
        chips.append(
          chip({
            label: e.kurzname ?? e.name,
            ausgewaehlt: have.has(e.id),
            onChange: (an) => {
              if (an) have.add(e.id);
              else have.delete(e.id);
              summary.querySelector(".start-anzahl")!.textContent = `${liste.filter((x) => have.has(x.id)).length}/${liste.length}`;
              aktualisiere();
            },
          }),
        );
      }
      const det = h("details", { class: "erf-details karte start-gruppe", "data-gruppe": g }, summary, chips);
      det.setAttribute("open", ""); // alle Gruppen gleich behandeln (UX Nr. 32)
      gruppen.append(det);
    }
    const inhalt: Node[] = [];
    if (z.orte.size > 1) {
      inhalt.push(segment<OrtArt>({ label: t("start.equip.ort"), wert: art, optionen: [...z.orte].map((a) => ({ wert: a, label: t(`ort.${a}` as never) })), onChange: (a) => { z.ortTab = a; schrittEquipment(); } }));
    }
    inhalt.push(h("p", { class: "start-label" }, t("start.equip.vorlagen")), vorlagenReihe, zaehler, gruppen);
    rahmen(t("start.equip.titel"), t("start.equip.hilfe"), inhalt, () => {
      for (const a of z.orte) speichereOrt(inh, a, z.haben[a] ?? vorlage(inh, "koerper", a), z.standard === a);
      if (z.standard) setzeStandardort(z.standard);
    });
    aktualisiere();
  };

  // ---- 4 Level
  const schrittLevel = (): void => {
    const g = auswahlGruppe({
      legende: t("start.level.titel"), legendeVersteckt: true,
      optionen: LEVEL.map((l) => ({ id: l, text: t(`start.level.${l}` as never), hinweis: t(`start.level.${l}Hilfe` as never) })),
      wert: z.level,
      schluessel: "level",
      onWaehl: (id) => {
        z.level = id as Level;
        schrittLevel();
        wurzel.querySelector<HTMLElement>(`[data-fokus="level:${id}"]`)?.focus({ preventScroll: true });
      },
    });
    rahmen(t("start.level.titel"), t("start.level.hilfe"), [g], () => setzeEinstellung("level", z.level));
  };

  // ---- 5 Beschwerden
  const schrittBeschwerden = (): void => {
    if (z.beschwerdeFlow) {
      ersetzeKinder(wurzel, 
        h("p", { class: "caption start-schritt" }, t("start.fortschritt", { n: 5, von: SCHRITTE })),
        beschwerdeErfassen({
          inh,
          beiFertig: () => {
            z.beschwerdeFlow = false;
            zeige();
            wurzel.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
          },
          beiAbbruch: () => {
            z.beschwerdeFlow = false;
            zeige();
          },
        }),
      );
      return;
    }
    const zeilen = profilZeilen().filter((x) => x.aktiv !== false);
    const liste = zeilen.length
      ? h("ul", { class: "start-liste", "data-info": "erfasst" }, ...zeilen.map((x) => h("li", {}, inh.db?.cond.get(x.condition_id)?.name_kurz ?? x.condition_id, x.seite === "links" || x.seite === "rechts" ? ` · ${t(`beschw.seite.${x.seite}` as never)}` : "")))
      : null;
    const haftung = (inh.db?.quelle as unknown as { texte?: { physio_hinweis?: string } } | undefined)?.texte?.physio_hinweis;
    ersetzeKinder(wurzel, 
      h("div", { class: "start-kopf" }, h("p", { class: "caption start-schritt" }, t("start.fortschritt", { n: 5, von: SCHRITTE })), h("progress", { class: "start-fortschritt", max: SCHRITTE, value: 5, "aria-label": t("start.fortschritt", { n: 5, von: SCHRITTE }) })),
      h("h2", { class: "erf-titel", tabindex: -1 }, t("start.beschw.titel")),
      h("p", { class: "start-hilfe" }, t("start.beschw.hilfe")),
      liste,
      button({ label: zeilen.length ? t("start.beschw.weitere") : t("start.beschw.erfassen"), art: "sekundaer", voll: true, onClick: () => { z.beschwerdeFlow = true; zeige(); wurzel.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true }); } }),
      haftung ? h("p", { class: "caption erf-haftung" }, haftung) : null,
      h(
        "div",
        { class: "erf-nav start-nav" },
        button({ label: zeilen.length ? t("start.beschw.fertig") : t("start.beschw.keine"), art: "primaer", voll: true, onClick: () => weiter() }),
        h("div", { class: "reihe start-zweit" }, button({ label: t("beschw.zurueck"), art: "sekundaer", onClick: () => gehe(z.schritt - 1) })),
      ),
    );
  }

    // ---- 6 Vorlage (optional)
  let vorlagen: PlanVorlage[] | null = null;
  const schrittVorlage = (): void => {
    const ort = z.standard ?? [...z.orte][0] ?? null;
    const punkte = (v: PlanVorlage): number => (ort && v.ort === ort ? 2 : 0) + (v.level === z.level ? 1 : 0);
    const liste = (vorlagen ?? []).slice().sort((a, b) => punkte(b) - punkte(a)).slice(0, 5);
    const sicht = beschwerdenSicht(inh);
    const gewaehlt = liste.find((v) => v.id === z.vorlageId);
    const nicht = gewaehlt && sicht.aktiv ? zaehle(bewerte(inh, sicht, alleEintraege(gewaehlt), false)).nicht : 0;
    // UX Nr. 6: Warnung, bevor eine Vorlage mit „nicht empfohlenen“ Übungen übernommen wird
    const warnung = nicht > 0 ? banner({ art: "danger", text: t("plaene.vorlageNichtEmpfohlen", { n: nicht }) }) : null;
    warnung?.setAttribute("data-info", "vorlage-warnung");
    const inhalt: Node[] = vorlagen === null
      ? [h("p", { class: "caption", role: "status" }, t("liste.laedt"))]
      : [auswahlGruppe({
        legende: t("start.vorlage.titel"),
        legendeVersteckt: true,
        optionen: [...liste.map((v) => ({ id: v.id, text: v.name, hinweis: v.kurz, extra: badgesVon(zaehle(bewerte(inh, sicht, alleEintraege(v), false)), sicht.aktiv) })), { id: "", text: t("start.vorlage.keineWahl"), unklar: true }],
        wert: z.vorlageId ?? "", schluessel: "vorlage",
        onWaehl: (id) => { z.vorlageId = id || null; schrittVorlage(); wurzel.querySelector<HTMLElement>(`[data-fokus="vorlage:${id}"]`)?.focus({ preventScroll: true }); },
      }), ...(warnung ? [warnung] : []), h("p", { class: "caption" }, t("start.vorlage.mehr"))];
    rahmen(t("start.vorlage.titel"), t("start.vorlage.hilfe"), inhalt, () => {
      const v = vorlagen?.find((q) => q.id === z.vorlageId);
      if (!v) return;
      const id = uebernehmeVorlage(v, inh, false);
      if (aktiverPlanId() === null) aktiviere(id);
    }, z.vorlageId ? t("start.vorlage.uebernehmen") : t("start.vorlage.ohne"));
    if (vorlagen === null) ladeVorlagen().then((v) => { vorlagen = v; if (z.schritt === 6) schrittVorlage(); }, () => { vorlagen = []; if (z.schritt === 6) schrittVorlage(); });
  };

function zeige(): void {
    if (z.schritt === 1) schrittZiele();
    else if (z.schritt === 2) schrittOrte();
    else if (z.schritt === 3) schrittEquipment();
    else if (z.schritt === 4) schrittLevel();
    else if (z.schritt === 5) schrittBeschwerden();
    else schrittVorlage();
  }
  // Schritt nach Neuladen wiederherstellen (nur diese Sitzung) und Systemzurück je Schritt (UX Nr. 20)
  const gemerkt = Number(sessionStorage.getItem("fit.start.schritt") ?? 1);
  if (!bereitsFertig && gemerkt >= 1 && gemerkt <= SCHRITTE) z.schritt = gemerkt;
  history.replaceState({ start: z.schritt }, "");
  const beiPop = (e: PopStateEvent): void => {
    if (!wurzel.isConnected) { window.removeEventListener("popstate", beiPop); return; }
    const n = (e.state as { start?: number } | null)?.start;
    if (typeof n === "number" && n >= 1 && n <= SCHRITTE) gehe(n, true);
    else if (location.hash === "#/start") gehe(1, true);
  };
  window.addEventListener("popstate", beiPop);
  zeige();
}
