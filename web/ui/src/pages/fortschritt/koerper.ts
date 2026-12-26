// Fortschritt · Körper: Gewicht, Maße (Verlauf je Maß) und Fotos (nur lokal, siehe foto.ts).
import { anzeigeZuKg, gewichtText, kgZuAnzeige, zahlDe, type GewichtsEinheit } from "@fitness/core";
import { appStore } from "../../lib/app.ts";
import { h, neueId } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { parseZahl } from "../../lib/zahl.ts";
import { button } from "../../components/button.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { segment } from "../../components/segment.ts";
import { toast } from "../../components/toast.ts";
import { datumDe } from "../uebungen/verlauf.ts";
import { liniendiagramm, verdichte, type Punkt } from "./diagramm.ts";
import { fotoSpeicher, verkleinere } from "./foto.ts";
import { achsenZahl, datumKurz, einheit, grenzeVor, heute, tagX } from "./hilfe.ts";
import type { Foto, Koerperwert } from "@fitness/core";

type Zeitraum = "z3" | "z12" | "zAlle";
const MASSE = ["taille", "huefte", "brust", "oberarm_l", "oberarm_r", "oberschenkel_l", "oberschenkel_r", "wade_l", "wade_r"] as const;
type Mass = (typeof MASSE)[number];
type Gewogen = Koerperwert & { gewicht_kg: number };
type Gemessen = Koerperwert & { masse_cm: NonNullable<Koerperwert["masse_cm"]> };
let zeitraum: Zeitraum = "z3";
let massWahl: Mass = "taille";
let fotosAnzahl = 12;

const werte = (): Koerperwert[] => (appStore().alle("koerperwerte", { sichtbar: true })).sort((a, b) => (a["datum"] < b["datum"] ? -1 : a["datum"] > b["datum"] ? 1 : 0));
const massName = (k: Mass): string => t(`fp.kp.masse.${k}` as TextKey);

export function koerper(): HTMLElement {
  const wurzel = h("div", { class: "fp-bereich", "data-bereich": "koerper" });
  const zeichne = (): void => {
    const w = werte();
    const mitGewicht = w.filter((z): z is Gewogen => typeof z["gewicht_kg"] === "number");
    const mitMass = w.filter((z): z is Gemessen => !!z["masse_cm"] && Object.keys(z["masse_cm"]).length > 0);
    const kinder: HTMLElement[] = [];
    kinder.push(gewichtKarte(mitGewicht, zeichne), masseKarte(mitMass, zeichne), fotoKarte());
    wurzel.replaceChildren(...kinder);
  };
  zeichne();
  return wurzel;
}

// ------------------------------------------------------------------ Gewicht
function gewichtKarte(w: Gewogen[], neu: () => void): HTMLElement {
  const e = einheit();
  const sek = h("section", { class: "karte abschnitt", "data-karte": "gewicht" }, h("h2", { class: "h-abschnitt" }, t("fp.kp.gewicht")));
  const eintragen = button({ label: t("fp.kp.eintragen"), art: "primaer", icon: "plus", onClick: () => messungSheet(neu) });
  eintragen.setAttribute("data-aktion", "messung");
  if (w.length === 0) {
    sek.append(h("p", { class: "leer-text", "data-leer": "1" }, t("fp.kp.leerGewicht")), eintragen);
    return sek;
  }
  const letzt = w[w.length - 1]!;
  const grenze = grenzeVor(letzt["datum"], 30);
  const vergleich = [...w].reverse().find((z) => z["datum"] <= grenze && z["datum"] >= grenzeVor(letzt["datum"], 60));
  const diff = vergleich ? kgZuAnzeige(letzt["gewicht_kg"], e) - kgZuAnzeige(vergleich["gewicht_kg"], e) : null;
  sek.append(
    h("p", { class: "fp-gross", "data-wert": "gewicht" }, gewichtText(letzt["gewicht_kg"], e)),
    h("p", { class: "caption" }, t("fp.kp.aktuell", { d: datumDe(letzt["datum"]) })),
    h("p", { class: "caption", "data-aenderung": diff === null ? "keine" : "1" }, diff === null ? t("fp.kp.aenderungKeine") : t("fp.kp.aenderung", { w: `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${zahlDe(Math.abs(diff), 1)} ${e}` })),
  );
  const grafik = h("div", { class: "fp-grafik" });
  const zeichneChart = (): void => {
    const g = zeitraum === "z3" ? grenzeVor(heute(), 92) : zeitraum === "z12" ? grenzeVor(heute(), 366) : "";
    const sicht = w.filter((z) => z["datum"] >= g);
    if (sicht.length === 0) {
      grafik.replaceChildren(h("p", { class: "leer-text", "data-leer": "1" }, t("fp.kr.leerZeitraum")));
      return;
    }
    const roh: Punkt[] = sicht.map((z) => ({ x: tagX(z["datum"]), y: kgZuAnzeige(z["gewicht_kg"], e), xText: datumKurz(z["datum"]), yText: gewichtText(z["gewicht_kg"], e) }));
    const ys = sicht.map((z) => kgZuAnzeige(z["gewicht_kg"], e));
    grafik.replaceChildren(
      liniendiagramm({
        titel: t("fp.kp.chartTitel"),
        beschreibung: t("fp.kp.chartBeschr", { n: sicht.length, von: datumDe(sicht[0]!["datum"]), bis: datumDe(sicht[sicht.length - 1]!["datum"]) }),
        kurz: t("fp.kp.chartKurz", { letzt: gewichtText(sicht[sicht.length - 1]!["gewicht_kg"], e), min: `${zahlDe(Math.min(...ys), 1)} ${e}`, max: `${zahlDe(Math.max(...ys), 1)} ${e}` }),
        punkte: verdichte(roh, 60, "mittel"),
        yFormat: achsenZahl,
        tabelle: {
          beschriftung: t("fp.kp.tabBeschr"),
          spalten: [t("fp.kp.spalteDatum"), t("fp.kp.spalteGewicht")],
          zeilen: [...sicht].reverse().slice(0, 400).map((z) => [datumDe(z["datum"]), gewichtText(z["gewicht_kg"], e)]),
        },
      }),
    );
  };
  const seg = segment<Zeitraum>({
    label: t("fp.kr.zeitraum"),
    optionen: [{ wert: "z3", label: t("fp.kr.z3") }, { wert: "z12", label: t("fp.kr.z12") }, { wert: "zAlle", label: t("fp.kr.zAlle") }],
    wert: zeitraum,
    onChange: (z) => ((zeitraum = z), zeichneChart()),
  });
  seg.classList.add("fp-segment-klein");
  zeichneChart();
  sek.append(seg, grafik, eintragenZeile(eintragen), letzteEintraege(werte().slice(-5).reverse(), neu));
  return sek;
}
const eintragenZeile = (b: HTMLElement): HTMLElement => h("div", { class: "reihe" }, b);

function letzteEintraege(z: Koerperwert[], neu: () => void): HTMLElement {
  const e = einheit();
  const sek = h("div", { class: "fp-eintraege" }, h("h3", {}, t("fp.kp.eintraege")));
  const ul = h("ul", { class: "fp-liste", "data-liste": "koerper-eintraege" });
  for (const r of z) {
    const teile: string[] = [];
    if (typeof r["gewicht_kg"] === "number") teile.push(gewichtText(r["gewicht_kg"], e));
    const m = r["masse_cm"] ?? {};
    const n = Object.keys(m).length;
    if (n > 0) teile.push(n === 1 ? `${massName(Object.keys(m)[0] as Mass)} ${zahlDe(Object.values(m)[0] as number, 1)} cm` : `${n} Maße`);
    const del = h("button", { type: "button", class: "fp-icon-knopf", "aria-label": t("fp.kp.loeschen", { d: datumDe(r["datum"]) }), "data-aktion": "eintrag-loeschen" }, icon("loeschen", 20));
    del.addEventListener("click", () => {
      appStore().loesche("koerperwerte", r["id"]);
      toast({ text: t("fp.kp.geloescht") });
      neu();
    });
    ul.append(h("li", { class: "fp-eintrag" }, h("span", { class: "fp-zeile-text" }, h("strong", {}, datumDe(r["datum"])), h("span", { class: "caption" }, teile.join(" · "))), del));
  }
  sek.append(ul);
  return sek;
}

// ------------------------------------------------------------------ Maße
function masseKarte(w: Gemessen[], neu: () => void): HTMLElement {
  const sek = h("section", { class: "karte abschnitt", "data-karte": "masse" }, h("h2", { class: "h-abschnitt" }, t("fp.kp.massDiagramm")));
  if (w.length === 0) {
    sek.append(h("p", { class: "leer-text", "data-leer": "1" }, t("fp.kp.massLeer")));
    const b = button({ label: t("fp.kp.eintragen"), art: "sekundaer", icon: "plus", onClick: () => messungSheet(neu) });
    b.setAttribute("data-aktion", "messung-masse");
    sek.append(h("div", { class: "reihe" }, b));
    return sek;
  }
  // aktuelle Werte + Änderung zur vorherigen Messung desselben Maßes
  const dl = h("dl", { class: "fp-masse", "data-liste": "masse" });
  for (const k of MASSE) {
    const reihe = w.filter((z) => typeof z["masse_cm"]?.[k] === "number");
    if (reihe.length === 0) continue;
    const jetzt = reihe[reihe.length - 1]!, davor = reihe[reihe.length - 2];
    const d = davor ? jetzt["masse_cm"][k]! - davor["masse_cm"][k]! : null;
    const aend = d === null ? t("fp.kp.massNeu") : t("fp.kp.massAend", { a: `${d > 0 ? "+" : d < 0 ? "−" : "±"}${zahlDe(Math.abs(d), 1)}`, d: datumDe(davor!["datum"]) });
    dl.append(h("div", { class: "fp-mass-zeile", "data-mass": k }, h("dt", {}, massName(k)), h("dd", {}, h("strong", {}, t("fp.kp.massWert", { w: zahlDe(jetzt["masse_cm"][k]!, 1) })), h("span", { class: "caption" }, aend))));
  }
  sek.append(h("h3", {}, t("fp.kp.massAktuell")), dl);
  const vorhanden = MASSE.filter((k) => w.some((z) => typeof z["masse_cm"]?.[k] === "number"));
  if (!vorhanden.includes(massWahl)) massWahl = vorhanden[0]!;
  const id = neueId("mass");
  const wahl = h("select", { class: "fp-select", id, "aria-label": t("fp.kp.massWaehlen") }, ...vorhanden.map((k) => h("option", { value: k }, massName(k))));
  wahl.value = massWahl;
  const grafik = h("div", { class: "fp-grafik" });
  const zeichne = (): void => {
    const reihe = w.filter((z) => typeof z["masse_cm"]?.[massWahl] === "number");
    const roh: Punkt[] = reihe.map((z) => ({ x: tagX(z["datum"]), y: z["masse_cm"][massWahl]!, xText: datumKurz(z["datum"]), yText: `${zahlDe(z["masse_cm"][massWahl]!, 1)} cm` }));
    const ys = roh.map((p) => p.y);
    grafik.replaceChildren(
      liniendiagramm({
        titel: massName(massWahl),
        beschreibung: t("fp.kp.massChartBeschr", { name: massName(massWahl), n: roh.length, von: datumDe(reihe[0]!["datum"]), bis: datumDe(reihe[reihe.length - 1]!["datum"]) }),
        kurz: t("fp.kp.massChartKurz", { letzt: `${zahlDe(ys[ys.length - 1]!, 1)} cm`, min: `${zahlDe(Math.min(...ys), 1)} cm`, max: `${zahlDe(Math.max(...ys), 1)} cm` }),
        punkte: verdichte(roh, 60),
        yFormat: achsenZahl,
        tabelle: { beschriftung: massName(massWahl), spalten: [t("fp.kp.spalteDatum"), t("fp.kp.spalteMasse")], zeilen: [...roh].reverse().slice(0, 400).map((p, i) => [datumDe(reihe[reihe.length - 1 - i]!["datum"]), p.yText]) },
      }),
    );
  };
  wahl.addEventListener("change", () => ((massWahl = wahl.value as Mass), zeichne()));
  zeichne();
  sek.append(h("label", { class: "fp-feld-label", for: id }, t("fp.kp.massWaehlen")), wahl, grafik);
  return sek;
}

// ------------------------------------------------------------------ Eingabe-Sheet
function messungSheet(neu: () => void): void {
  const e: GewichtsEinheit = einheit();
  const fehler = h("p", { class: "fp-fehler", role: "alert", hidden: true });
  const feld = (label: string, name: string, extra: Record<string, string> = {}): { zeile: HTMLElement; eingabe: HTMLInputElement } => {
    const id = neueId("kp");
    const eingabe = h("input", { class: "fp-eingabe", id, name, type: "text", inputmode: "decimal", autocomplete: "off", ...extra });
    return { zeile: h("div", { class: "fp-feld" }, h("label", { for: id }, label), eingabe), eingabe };
  };
  const datumId = neueId("kp");
  const datum = h("input", { class: "fp-eingabe", id: datumId, name: "datum", type: "date", value: heute(), max: heute() });
  const gew = feld(t("fp.kp.gewichtFeld", { einheit: e }), "gewicht");
  const masse = MASSE.map((k) => ({ k, ...feld(`${massName(k)} (cm)`, k) }));
  const speichern = button({ label: t("fp.kp.speichern"), art: "primaer", voll: true });
  speichern.setAttribute("data-aktion", "speichern");
  const sheet = oeffneSheet({
    titel: t("fp.kp.sheetTitel"),
    inhalt: [
      h("div", { class: "fp-feld" }, h("label", { for: datumId }, t("fp.kp.datum")), datum),
      gew.zeile,
      h("p", { class: "caption" }, t("fp.kp.masseHinweis")),
      h("div", { class: "fp-masse-felder" }, ...masse.map((m) => m.zeile)),
      fehler,
      speichern,
    ],
    fokus: () => gew.eingabe,
  });
  speichern.addEventListener("click", () => {
    const zeigeFehler = (text: string): void => {
      fehler.textContent = text;
      fehler.hidden = false;
    };
    if (!datum.value || datum.value > heute()) return zeigeFehler(t("fp.kp.fehlerDatum"));
    let kg: number | null = null;
    if (gew.eingabe.value.trim() !== "") {
      const n = parseZahl(gew.eingabe.value);
      kg = n === null ? null : Math.round(anzeigeZuKg(n, e) * 100) / 100;
      if (kg === null || kg < 20 || kg > 400) return zeigeFehler(t("fp.kp.fehlerGewicht"));
    }
    const neuMasse: Partial<Record<Mass, number>> = {};
    for (const m of masse) {
      if (m.eingabe.value.trim() === "") continue;
      const n = parseZahl(m.eingabe.value);
      if (n === null || n < 5 || n > 250) return zeigeFehler(t("fp.kp.fehlerMass", { name: massName(m.k) }));
      neuMasse[m.k] = Math.round(n * 10) / 10;
    }
    if (kg === null && Object.keys(neuMasse).length === 0) return zeigeFehler(t("fp.kp.fehlerLeer"));
    const s = appStore();
    const vorhanden = werte().find((z) => z["datum"] === datum.value && z["quelle"] !== "health_connect");
    if (vorhanden) {
      s.aendere("koerperwerte", vorhanden["id"], { ...(kg !== null ? { gewicht_kg: kg } : {}), ...(Object.keys(neuMasse).length ? { masse_cm: { ...(vorhanden["masse_cm"] ?? {}), ...neuMasse } } : {}) } as never);
    } else {
      s.einfuegen("koerperwerte", { datum: datum.value, quelle: "manuell", ...(kg !== null ? { gewicht_kg: kg } : {}), ...(Object.keys(neuMasse).length ? { masse_cm: neuMasse } : {}) } as never);
    }
    sheet.schliessen();
    toast({ text: t("fp.kp.gespeichert") });
    neu();
  });
}

// ------------------------------------------------------------------ Fotos
function fotoKarte(): HTMLElement {
  const sp = fotoSpeicher();
  const sek = h("section", { class: "karte abschnitt", "data-karte": "fotos" }, h("h2", { class: "h-abschnitt" }, t("fp.kp.fotos")), h("p", { class: "caption fp-privat" }, icon("info", 16), t("fp.kp.fotoPrivat")));
  const raster = h("div", { class: "fp-fotos", "data-liste": "fotos" });
  const mehr = h("button", { type: "button", class: "text-knopf fp-link", hidden: true }, t("fp.kp.fotoMehr"));
  const ansichtText = (a: string): string => t(a === "seite" ? "fp.kp.fotoSeite" : a === "hinten" ? "fp.kp.fotoHinten" : "fp.kp.fotoVorne").toLowerCase();
  const zeichne = (): void => {
    const alle = (appStore().alle("fotos", { sichtbar: true })).sort((a, b) => (a["datum"] < b["datum"] ? 1 : a["datum"] > b["datum"] ? -1 : 0));
    raster.replaceChildren();
    if (alle.length === 0) raster.append(h("p", { class: "leer-text", "data-leer": "1" }, t("fp.kp.fotoLeer")));
    for (const f of alle.slice(0, fotosAnzahl)) {
      const bild = h("img", { class: "fp-foto-bild", alt: t("fp.kp.fotoAlt", { ansicht: ansichtText(f["ansicht"]), d: datumDe(f["datum"]) }), width: 96, height: 128 });
      const knopf = h("button", { type: "button", class: "fp-foto", "data-foto": f["id"], "aria-label": t("fp.kp.fotoOeffnen", { ansicht: ansichtText(f["ansicht"]), d: datumDe(f["datum"]) }) }, bild, h("span", { class: "caption" }, `${datumKurz(f["datum"])} · ${ansichtText(f["ansicht"])}`));
      raster.append(knopf);
      let url = "";
      void sp.lade(f["datei_ref"] ?? "").then((b) => {
        if (b) bild.src = url = URL.createObjectURL(b);
        else knopf.setAttribute("data-fehlt", "1");
      }).catch(() => knopf.setAttribute("data-fehlt", "1"));
      bild.addEventListener("load", () => url && URL.revokeObjectURL(url), { once: true });
      knopf.addEventListener("click", () => fotoAnsicht(f, ansichtText(f["ansicht"]), zeichne));
    }
    mehr.hidden = alle.length <= fotosAnzahl;
  };
  mehr.addEventListener("click", () => ((fotosAnzahl += 12), zeichne()));
  const neuKnopf = button({ label: t("fp.kp.fotoNeu"), art: "sekundaer", icon: "plus", onClick: () => fotoSheet(zeichne) });
  neuKnopf.setAttribute("data-aktion", "foto-neu");
  if (!sp.verfuegbar()) {
    sek.append(h("p", { class: "leer-text" }, t("fp.kp.fotoNichtVerfuegbar")));
    return sek;
  }
  zeichne();
  sek.append(raster, mehr, h("div", { class: "reihe" }, neuKnopf));
  return sek;
}

function fotoSheet(fertig: () => void): void {
  type Ansicht = "vorne" | "seite" | "hinten";
  let ansicht: Ansicht = "vorne";
  const datumId = neueId("fo");
  const datum = h("input", { class: "fp-eingabe", id: datumId, type: "date", value: heute(), max: heute() });
  const fehler = h("p", { class: "fp-fehler", role: "alert", hidden: true });
  const waehlen = button({ label: t("fp.kp.fotoWaehlen"), art: "primaer", icon: "plus", voll: true });
  waehlen.setAttribute("data-aktion", "foto-waehlen");
  const sheet = oeffneSheet({
    titel: t("fp.kp.fotoSheet"),
    inhalt: [
      segment<Ansicht>({ label: t("fp.kp.fotoAnsicht"), optionen: [{ wert: "vorne", label: t("fp.kp.fotoVorne") }, { wert: "seite", label: t("fp.kp.fotoSeite") }, { wert: "hinten", label: t("fp.kp.fotoHinten") }], wert: ansicht, onChange: (a) => (ansicht = a) }),
      h("div", { class: "fp-feld" }, h("label", { for: datumId }, t("fp.kp.datum")), datum),
      h("p", { class: "caption fp-privat" }, icon("info", 16), t("fp.kp.fotoPrivat")),
      fehler,
      waehlen,
    ],
  });
  waehlen.addEventListener("click", () => {
    void (async () => {
      try {
        const roh = await fotoSpeicher().waehle();
        if (!roh) return;
        const ref = await fotoSpeicher().speichere(await verkleinere(roh));
        appStore().einfuegen("fotos", { datum: datum.value && datum.value <= heute() ? datum.value : heute(), ansicht, datei_ref: ref, nur_lokal: true } as never);
        sheet.schliessen();
        toast({ text: t("fp.kp.fotoGespeichert") });
        fertig();
      } catch {
        fehler.textContent = t("fp.kp.fotoFehler");
        fehler.hidden = false;
      }
    })();
  });
}

function fotoAnsicht(f: Foto, ansicht: string, fertig: () => void): void {
  const bild = h("img", { class: "fp-foto-gross", alt: t("fp.kp.fotoAlt", { ansicht, d: datumDe(f["datum"]) }) });
  let url = "";
  void fotoSpeicher().lade(f["datei_ref"] ?? "").then((b) => {
    if (b) bild.src = url = URL.createObjectURL(b);
    else bild.replaceWith(h("p", { class: "leer-text" }, t("fp.kp.fotoFehltDatei")));
  });
  const loeschen = button({ label: t("fp.kp.fotoLoeschen"), art: "sekundaer", icon: "loeschen", voll: true });
  loeschen.setAttribute("data-aktion", "foto-loeschen");
  const sheet = oeffneSheet({ titel: `${datumDe(f["datum"])} · ${ansicht}`, inhalt: [bild, loeschen], beiZu: () => url && URL.revokeObjectURL(url) });
  loeschen.addEventListener("click", () => {
    void (async () => {
      try {
        if (f["datei_ref"]) await fotoSpeicher().loesche(f["datei_ref"]);
      } catch {
        /* Datei schon weg: Eintrag trotzdem entfernen */
      }
      appStore().loesche("fotos", f["id"]);
      sheet.schliessen();
      toast({ text: t("fp.kp.fotoGeloescht") });
      fertig();
    })();
  });
}
