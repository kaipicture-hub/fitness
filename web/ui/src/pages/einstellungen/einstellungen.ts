// Einstellungen (WP10f): Einheiten, Scheiben/Stange, Pausen, Coaching, Design, Orte, Sync-Status, Export/Import, Fasten.
// Erreichbar über den Profil-Knopf oben rechts → Profil → „Einstellungen“ (Route /einstellungen).
import { settingStandard, sync } from "@fitness/core";
type SyncStatus = sync.SyncStatus;
import { h } from "../../lib/dom.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { appStore, aktuellerOrt, habeVon, orte } from "../../lib/app.ts";
import { ladeInhalt, type Inhalt } from "../../lib/inhalt.ts";
import { darstellung, setzeDarstellung, type Darstellung } from "../../lib/theme.ts";
import { coachingAn, setzeCoaching } from "../../lib/coaching.ts";
import { beiSyncKlient, syncKlient } from "../../lib/sync.ts";
import { imAddon } from "../../lib/websync.ts";
import { segment } from "../../components/segment.ts";
import { stepper } from "../../components/stepper.ts";
import { chip } from "../../components/chip.ts";
import { button } from "../../components/button.ts";
import { banner } from "../../components/banner.ts";
import { toast } from "../../components/toast.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { einstellung, setzeEinstellung } from "../profil/einstellungen.ts";
import { oeffneGeraete } from "../uebungen/filter.ts";
import { fastenKarte } from "./fasten.ts";
import { ladeExportHerunter } from "../../lib/exportdatei.ts";
import { detectPlatform } from "@fitness/platform";
import { speicherSchaetzung } from "../../lib/speicherstatus.ts";
import { huellenKarte } from "./haZugang.ts";
import { geraetKarte } from "./geraet.ts";
import { pruefeImport, wendeImportAn, type ImportVorschau } from "./logik.ts";

const klick = <E extends HTMLElement>(el: E, f: () => void): E => { el.addEventListener("click", f); return el; };
const karte = (id: string, titel: string, ...kinder: (Node | null)[]): HTMLElement =>
  h("section", { class: "karte abschnitt", "aria-labelledby": `${id}-t`, "data-bereich": `einst-${id}` }, h("h2", { id: `${id}-t` }, titel), ...kinder.filter((k): k is Node => k !== null));

function schalter(id: string, label: string, hinweis: string | null, an: boolean, onChange: (an: boolean) => void): HTMLElement {
  const sw = h("button", { type: "button", class: "schalter", role: "switch", "aria-checked": String(an), "aria-labelledby": `${id}-l`, "aria-describedby": hinweis ? `${id}-h` : null, "data-schalter": id });
  sw.addEventListener("click", () => { const neu = sw.getAttribute("aria-checked") !== "true"; sw.setAttribute("aria-checked", String(neu)); onChange(neu); });
  return h("div", { class: "schalter-zeile" }, h("div", {}, h("h3", { id: `${id}-l` }, label), hinweis ? h("p", { class: "caption", id: `${id}-h` }, hinweis) : null), sw);
}

// ------------------------------------------------------------------ Training: Einheit, Scheiben, Pausen
const SCHEIBEN_AUSWAHL = [50, 25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5, 0.25];
const zahlText = (n: number): string => String(n).replace(".", ",");

function einheitKarte(): HTMLElement {
  return karte("einheit", t("einst.einheit.titel"),
    segment<"kg" | "lb">({ label: t("einst.einheit.label"), wert: einstellung<"kg" | "lb">("einheit"), optionen: [{ wert: "kg", label: t("einst.einheit.kg") }, { wert: "lb", label: t("einst.einheit.lb") }], onChange: (w) => setzeEinstellung("einheit", w) }),
    h("p", { class: "caption" }, t("einst.einheit.hinweis")));
}

/** Training: Anstrengungsskala (Entscheidung 5B) und Wochenziel (Streak). */
function trainingKarte(): HTMLElement {
  return karte("training", t("einst.training.titel"),
    segment<"rir" | "rpe" | "aus">({ label: t("einst.training.anstrengung"), wert: einstellung<"rir" | "rpe" | "aus">("anstrengung"), optionen: [{ wert: "rir", label: t("einst.training.rir") }, { wert: "rpe", label: t("einst.training.rpe") }, { wert: "aus", label: t("einst.training.aus") }], onChange: (w) => setzeEinstellung("anstrengung", w) }),
    h("p", { class: "caption" }, t("einst.training.anstrengungHinweis")),
    stepper({ label: t("einst.training.wochenziel"), wert: einstellung<number>("wochenziel"), einheit: t("einst.training.proWoche"), einheitEinzahl: t("einst.training.proWocheEins"), schritt: 1, min: 1, max: 7, dezimalen: 0, onChange: (v) => setzeEinstellung("wochenziel", v) }));
}

/** Hilfe & Beratung (FACHGRUNDLAGEN §7): immer erreichbar, nicht nur bei gesperrtem Fasten-Gate. */
function hilfeKarte(): HTMLElement {
  return karte("hilfe", t("einst.hilfe.titel"), h("p", {}, t("einst.hilfe.text")));
}

function scheibenKarte(): HTMLElement {
  const aktuell = (): number[] => einstellung<number[]>("scheiben_kg");
  const meld = h("p", { class: "feld-fehler", role: "alert" });
  const chips = h("div", { class: "reihe", role: "group", "aria-label": t("einst.scheiben.gruppe") });
  const zeichne = (): void => {
    chips.replaceChildren(...SCHEIBEN_AUSWAHL.map((kg) => chip({
      label: `${zahlText(kg)} kg`, ausgewaehlt: aktuell().includes(kg),
      onChange: (an) => {
        const set = new Set(aktuell());
        if (an) set.add(kg); else set.delete(kg);
        if (set.size === 0) { meld.textContent = t("einst.scheiben.mindestens"); zeichne(); return; }
        meld.textContent = "";
        setzeEinstellung("scheiben_kg", [...set].sort((a, b) => b - a));
      },
    })));
  };
  zeichne();
  const stange = stepper({ label: t("einst.scheiben.stange"), wert: einstellung<number>("stange_kg"), einheit: "kg", schritt: 0.5, min: 1, max: 50, dezimalen: 1, onChange: (v) => setzeEinstellung("stange_kg", v) });
  const standard = button({ label: t("einst.scheiben.zurueck"), art: "ghost", onClick: () => { setzeEinstellung("scheiben_kg", settingStandard("scheiben_kg")); setzeEinstellung("stange_kg", settingStandard("stange_kg")); stange.replaceWith(stepper({ label: t("einst.scheiben.stange"), wert: 20, einheit: "kg", schritt: 0.5, min: 1, max: 50, dezimalen: 1, onChange: (v) => setzeEinstellung("stange_kg", v) })); zeichne(); } });
  return karte("scheiben", t("einst.scheiben.titel"), h("p", { class: "caption" }, t("einst.scheiben.hinweis")), chips, meld, stange, standard);
}

const PAUSEN_TYPEN = ["gewicht_wdh", "wdh", "koerpergewicht_plus", "assistiert", "zeit", "zeit_gewicht", "distanz_zeit", "distanz_gewicht", "zeit_cardio"] as const;
function pausenKarte(): HTMLElement {
  const map = (): Record<string, number> => ({ ...(settingStandard("pause_standard_s") as Record<string, number>), ...einstellung<Record<string, number>>("pause_standard_s") });
  const liste = h("div", { class: "einst-pausen" }, ...PAUSEN_TYPEN.map((typ) => stepper({
    label: t(`einst.pause.typ.${typ}` as TextKey), wert: map()[typ] ?? 60, einheit: t("einst.pause.einheit"), schritt: 15, min: 0, max: 3600, dezimalen: 0,
    onChange: (v) => setzeEinstellung("pause_standard_s", { ...map(), [typ]: v }),
  })));
  return karte("pause", t("einst.pause.titel"),
    schalter("pause-auto", t("einst.pause.auto"), null, einstellung<boolean>("pause_auto"), (an) => setzeEinstellung("pause_auto", an)),
    h("details", { class: "einst-details" }, h("summary", {}, t("einst.pause.standard")), h("p", { class: "caption" }, t("einst.pause.hinweis")), liste));
}

function coachingKarte(): HTMLElement {
  return karte("coaching", t("einst.coaching.titel"), schalter("coaching", t("einst.coaching.label"), t("einst.coaching.hinweis"), coachingAn(), (an) => { setzeCoaching(an); setzeEinstellung("sprachcoaching", an); }));
}

function designKarte(): HTMLElement {
  return karte("design", t("einst.design.titel"), segment<Darstellung>({
    label: t("einst.design.label"), wert: darstellung(),
    optionen: [{ wert: "system", label: t("seite.profil.darstellungSystem") }, { wert: "hell", label: t("seite.profil.darstellungHell") }, { wert: "dunkel", label: t("seite.profil.darstellungDunkel") }],
    onChange: (d) => { setzeDarstellung(d); setzeEinstellung("theme", d); },
  }));
}

// ------------------------------------------------------------------ Orte
const ORT_NAME: Record<string, string> = { zuhause: "Zuhause", gym: "Gym", unterwegs: "Unterwegs", hotel: "Hotel" };
function orteKarte(): HTMLElement {
  const liste = h("ul", { class: "einst-liste" });
  let inh: Inhalt | null = null;
  const zeichne = (): void => {
    const alle = orte();
    if (alle.length === 0) { liste.replaceChildren(h("li", {}, h("p", {}, t("einst.orte.leer")))); return; }
    liste.replaceChildren(...alle.map((o) => {
      const art = (o.art ?? "zuhause") as "zuhause" | "gym" | "unterwegs";
      const name = o.name || ORT_NAME[art] || art;
      const n = inh ? habeVon(inh, aktuellerOrt(art) && aktuellerOrt(art)!.id === o.id ? aktuellerOrt(art) : o).size : null;
      return h("li", { class: "einst-zeile", "data-ort": art },
        h("div", {}, h("b", {}, name), o.ist_standard ? h("span", { class: "caption" }, ` · ${t("einst.orte.standard")}`) : null, n !== null ? h("p", { class: "caption" }, t("einst.orte.anzahl", { n })) : null),
        button({ label: t("einst.orte.geraete"), art: "sekundaer", ariaLabel: t("einst.orte.geraeteFuer", { ort: name }), onClick: () => { if (inh) oeffneGeraete(inh, zeichne, art); } }));
    }));
  };
  zeichne();
  ladeInhalt().then((i) => { inh = i; zeichne(); }, () => undefined);
  return karte("orte", t("einst.orte.titel"), h("p", { class: "caption" }, t("einst.orte.hinweis")), liste,
    button({ label: t("einst.orte.einrichtung"), art: "sekundaer", onClick: () => navigiere("/start") }), h("p", { class: "caption" }, t("einst.orte.einrichtungHinweis")));
}

// ------------------------------------------------------------------ Sync
type SyncSicht = { art: "info" | "caution" | "danger" | "success"; titel: string; text: string; schluessel: string };
function syncSicht(s: SyncStatus): SyncSicht {
  const f = s.fehler;
  if (s.phase === "laeuft") return { art: "info", titel: t("einst.sync.laeuft"), text: "", schluessel: "laeuft" };
  if (f?.art === "netz") return { art: "caution", titel: t("einst.sync.offline"), text: t("einst.sync.offlineText"), schluessel: "offline" };
  if (f?.art === "auth") return { art: "danger", titel: t("einst.sync.auth"), text: t("einst.sync.authText"), schluessel: "auth" };
  if (f?.art === "update") return { art: "caution", titel: t("einst.sync.update"), text: t("einst.sync.updateText"), schluessel: "update" };
  if (f) return { art: "danger", titel: t("einst.sync.fehler"), text: t("einst.sync.fehlerText"), schluessel: "fehler" };
  if (s.phase === "pausiert") return { art: "info", titel: t("einst.sync.pausiert"), text: "", schluessel: "pausiert" };
  if (s.letzterErfolgMs === null) return { art: "info", titel: t("einst.sync.nieErfolg"), text: "", schluessel: "bereit" };
  return { art: "success", titel: t("einst.sync.verbunden"), text: "", schluessel: "verbunden" };
}

function syncKarte(): HTMLElement {
  const wurzel = karte("sync", t("einst.sync.titel"));
  const koerper = h("div", { class: "einst-sync", "aria-live": "polite" });
  wurzel.append(koerper);
  let abbestellen: (() => void) | null = null;
  let lauf = 0;
  const zeichne = async (): Promise<void> => {
    const mein = ++lauf;
    abbestellen?.(); abbestellen = null;
    const k = syncKlient();
    if (!k) {
      koerper.setAttribute("data-sync", "nicht");
      // In der Android-App steht die Anmeldung in der Karte „Verbindung und Gerät“, nicht „in der Android-App“.
      const text = detectPlatform().huelle ? t("einst.sync.nichtTextApp") : t("einst.sync.nichtText");
      koerper.replaceChildren(banner({ art: "info", titel: t("einst.sync.nicht"), text }));
      return;
    }
    // Vor dem ersten `await` abonnieren, sonst geht eine Statusänderung während des Ladens verloren.
    abbestellen = k.abonniereStatus(() => {
      if (!wurzel.isConnected) { abbestellen?.(); abbestellen = null; return; }
      void zeichne();
    });
    const s = k.getStatus();
    const sicht = syncSicht(s);
    // Im Add-on hilft kein Verweis auf die Android-App
    if (sicht.schluessel === "auth" && imAddon()) sicht.text = t("einst.sync.authTextWeb");
    koerper.setAttribute("data-sync", sicht.schluessel);
    const abgelehnte = s.abgelehnt > 0 ? await k.abgelehnte() : [];
    if (mein !== lauf) return; // ein neuerer Zeichenlauf hat übernommen
    const teile: Node[] = [banner({ art: sicht.art, titel: sicht.titel, text: sicht.text || (s.letzterErfolgMs !== null ? t("einst.sync.zuletzt", { zeit: new Date(s.letzterErfolgMs).toLocaleString("de-DE") }) : t("einst.sync.nieErfolg")) })];
    teile.push(h("p", { class: "caption", "data-info": "sync-ausstehend" }, s.ausstehend > 0 ? t("einst.sync.ausstehend", { n: s.ausstehend }) : t("einst.sync.ausstehendKeine")));
    if (s.abgelehnt > 0) {
      teile.push(banner({ art: "caution", titel: t("einst.sync.abgelehnt"), text: `${t("einst.sync.abgelehntText", { n: s.abgelehnt })} ${t("einst.sync.abgelehntErklaerung")}`, aktionen: [{ label: t("einst.sync.verwerfen"), onClick: () => { void k.verwerfeAbgelehnte().then(zeichne); } }] }));
      teile.push(h("ul", { class: "einst-liste", "data-info": "sync-abgelehnt" }, ...abgelehnte.map((a) => h("li", { class: "caption" }, t("einst.sync.abgelehntEintrag", { tabelle: tabellenName(a.tbl), grund: (["schema", "ungueltig", "zu_gross", "hlc_zukunft"].includes(a.code) ? t(`einst.sync.code.${a.code}` as TextKey) + " " : "") + a.grund })))));
    }
    const jetzt = button({ label: s.phase === "laeuft" ? t("einst.sync.laeuftKnopf") : t("einst.sync.jetzt"), art: "sekundaer", deaktiviert: s.phase === "laeuft", onClick: () => { void k.sync().then((r) => toast({ text: r.ok ? t("einst.sync.fertig") : t("einst.sync.fertigFehler") })); } });
    jetzt.setAttribute("data-aktion", "sync-jetzt");
    teile.push(jetzt);
    koerper.replaceChildren(...teile);
  };
  void zeichne();
  const weg = beiSyncKlient(() => { if (!wurzel.isConnected) { weg(); return; } void zeichne(); });
  return wurzel;
}

// ------------------------------------------------------------------ Export / Import
/** Lesbarer Name einer Tabelle (Import-Vorschau, abgelehnte Sync-Einträge); unbekannte Namen bleiben roh. */
function tabellenName(tbl: string): string {
  const schluessel = `einst.tabellen.${tbl}`;
  const name = t(schluessel as TextKey);
  return name === schluessel ? tbl : name;
}

function zeigeVorschau(v: ImportVorschau, ergebnis: HTMLElement): void {
  const inhalt: Node[] = [];
  if (!v.ok) {
    inhalt.push(banner({ art: "danger", titel: t("einst.daten.fehlerTitel"), text: t(`einst.daten.fehler.${v.fehler ?? "format"}` as TextKey, { nr: v.zeilenNr ?? 0 }) }));
  } else {
    const datum = v.erstellt ? new Date(v.erstellt).toLocaleDateString("de-DE") : "?";
    inhalt.push(h("p", {}, t("einst.daten.vorschauKopf", { datum, n: v.gesamt })));
    inhalt.push(h("ul", { class: "einst-liste", "data-info": "import-zaehler" },
      h("li", {}, t("einst.daten.vorschauNeu", { n: v.neu })), h("li", {}, t("einst.daten.vorschauAendert", { n: v.aendert })), h("li", {}, t("einst.daten.vorschauGleich", { n: v.gleich }))));
    if (v.tabellen.length) inhalt.push(h("ul", { class: "einst-liste caption", "data-info": "import-tabellen" }, ...v.tabellen.map((x) => h("li", { "data-tbl": x.tbl }, t("einst.daten.vorschauTabelle", { name: tabellenName(x.tbl), neu: x.neu, aendert: x.aendert })))));
    else inhalt.push(h("p", {}, t("einst.daten.vorschauLeer")));
    inhalt.push(h("p", { class: "caption" }, t("einst.daten.importHinweis")));
  }
  const sh = oeffneSheet({ titel: t("einst.daten.vorschau"), inhalt });
  if (v.ok && v.neu + v.aendert > 0) {
    const ja = klick(h("button", { type: "button", class: "btn btn-primaer btn-voll", "data-aktion": "import-uebernehmen" }, t("einst.daten.uebernehmen")), () => {
      const r = wendeImportAn(appStore(), v);
      void appStore().flush();
      ergebnis.textContent = t("einst.daten.ergebnis", { n: r.angewendet, u: r.unveraendert, a: r.abgelehnt.length });
      sh.schliessen();
    });
    sh.inhalt.append(ja);
  }
  sh.inhalt.append(klick(h("button", { type: "button", class: "btn btn-sekundaer btn-voll", "data-aktion": "import-abbrechen" }, t("einst.daten.abbrechen")), () => sh.schliessen()));
}

function datenKarte(): HTMLElement {
  const ergebnis = h("p", { class: "caption", role: "status", "data-info": "daten-ergebnis" });
  const datei = h("input", { type: "file", accept: "application/json,.json", class: "einst-datei", id: "einst-import", "aria-label": t("einst.daten.import") }) as HTMLInputElement;
  datei.addEventListener("change", () => {
    const f = datei.files?.[0];
    if (!f) return;
    ergebnis.textContent = "";
    void f.text().then((text) => { zeigeVorschau(pruefeImport(appStore(), text, f.size), ergebnis); datei.value = ""; });
  });
  const exp = button({
    label: t("einst.daten.export"), art: "sekundaer", onClick: () => {
      const n = ladeExportHerunter();
      ergebnis.textContent = t("einst.daten.exportFertig", { n });
    },
  });
  exp.setAttribute("data-aktion", "export");
  const platz = h("p", { class: "caption", "data-info": "speicherplatz", hidden: true });
  if (!detectPlatform().huelle) void speicherSchaetzung().then((s) => {
    if (!s) return;
    // Ab 1 GB in GB (Browser-Grenzen liegen oft bei vielen GB: „10 GB“ statt „10.240,1 MB“)
    const groesse = (n: number): string => {
      const mbWert = n / 1048576;
      return mbWert >= 1024
        ? `${(mbWert / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} GB`
        : `${mbWert.toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
    };
    platz.textContent = `${t("einst.daten.speicher", { belegt: groesse(s.belegt), grenze: groesse(s.grenze) })} ${t(s.dauerhaft ? "einst.daten.dauerhaft" : "einst.daten.nichtDauerhaft")}`;
    platz.hidden = false;
  });
  return karte("daten", t("einst.daten.titel"), h("p", { class: "caption" }, t("einst.daten.hinweis")),
    h("div", { class: "einst-reihe" }, exp, h("label", { class: "btn btn-sekundaer", for: "einst-import" }, t("einst.daten.import")), datei), ergebnis, platz);
}

// ------------------------------------------------------------------ Seite
export function seiteEinstellungen(): HTMLElement {
  return h("div", { class: "seite", "data-seite": "einstellungen" },
    h("a", { class: "einst-zurueck", href: "#/profil" }, t("einst.zurueck")),
    einheitKarte(), trainingKarte(), scheibenKarte(), pausenKarte(), coachingKarte(), designKarte(), orteKarte(), syncKarte(), huellenKarte(karte), geraetKarte(karte), datenKarte(), fastenKarte(), hilfeKarte());
}
