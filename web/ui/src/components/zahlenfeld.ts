import { h } from "../lib/dom.ts";
import { icon } from "../lib/icons.ts";
import { t } from "../lib/texte.ts";
import { formatZahl, klemmen, parseZahl, schrittWeiter } from "../lib/zahl.ts";
import { button } from "./button.ts";
import { oeffneSheet } from "./sheet.ts";

export interface ZahlenfeldOptionen {
  label: string;
  wert: number;
  einheit?: string;
  schritt?: number;
  min?: number;
  max?: number;
  /** Nachkommastellen (0 = ganze Zahlen, Komma-Taste entfällt) */
  dezimalen?: number;
  /** Direkt mit Systemtastatur starten (langes Drücken) */
  direkt?: boolean;
}

/** Eigenes Zahlenfeld (Sheet) statt Systemtastatur: Ziffernblock, ± je Schritt, optional Direkttastatur. Ergebnis null = abgebrochen. */
export function oeffneZahlenfeld(o: ZahlenfeldOptionen): Promise<number | null> {
  const schritt = o.schritt ?? 1;
  const min = o.min ?? 0;
  const max = o.max ?? 9999;
  const dez = o.dezimalen ?? 1;

  return new Promise((aufloesen) => {
    let eingabe = formatZahl(o.wert, dez);
    let ersetzen = true; // erste Ziffer ersetzt den Vorwert
    let direkt = o.direkt === true;
    let ergebnis: number | null = null;

    const zahl = h("span", { "aria-hidden": "true" });
    const feld = h("input", { type: "text", inputmode: dez > 0 ? "decimal" : "numeric", "aria-label": o.label, autocomplete: "off", enterkeyhint: "done" });
    const anzeige = h("div", { class: "zf-anzeige" });
    const fehler = h("p", { class: "zf-fehler", role: "alert" });
    const lese = h("span", { class: "nur-sr", role: "status", "aria-live": "polite" });

    const aktuellerWert = (): number | null => parseZahl(direkt ? feld.value : eingabe);

    const zeichnen = (): void => {
      anzeige.replaceChildren();
      if (direkt) {
        feld.value = eingabe;
        anzeige.append(feld);
      } else {
        zahl.textContent = eingabe === "" ? "0" : eingabe;
        anzeige.append(zahl);
      }
      if (o.einheit) anzeige.append(h("span", { class: "zf-einheit" }, o.einheit));
      lese.textContent = `${o.label}: ${eingabe === "" ? "0" : eingabe}${o.einheit ? ` ${o.einheit}` : ""}`;
    };

    const taste = (text: string, ariaLabel: string | undefined, ein: () => void, inhalt?: Node): HTMLButtonElement => {
      const b = h("button", { type: "button", class: "zf-taste", "aria-label": ariaLabel }, inhalt ?? text);
      b.addEventListener("click", ein);
      return b;
    };
    const ziffer = (z: string): void => {
      if (ersetzen) {
        eingabe = "";
        ersetzen = false;
      }
      if (eingabe.length >= 7) return;
      if (eingabe === "0" && z !== ",") eingabe = "";
      eingabe += z;
      zeichnen();
    };
    const komma = (): void => {
      if (dez === 0) return;
      if (ersetzen) {
        eingabe = "0";
        ersetzen = false;
      }
      if (!eingabe.includes(",")) eingabe += ",";
      zeichnen();
    };
    const loeschen = (): void => {
      ersetzen = false;
      eingabe = eingabe.slice(0, -1);
      zeichnen();
    };
    const stufe = (r: 1 | -1): void => {
      const aktuell = aktuellerWert() ?? 0;
      eingabe = formatZahl(schrittWeiter(aktuell, r, schritt, min, max), dez);
      ersetzen = true;
      zeichnen();
    };

    const tasten = h("div", { class: "zf-tasten" });
    for (const z of ["1", "2", "3", "4", "5", "6", "7", "8", "9"]) tasten.append(taste(z, undefined, () => ziffer(z)));
    tasten.append(
      dez > 0 ? taste(",", t("zahlenfeld.komma"), komma) : h("span"),
      taste("0", undefined, () => ziffer("0")),
      taste("", t("zahlenfeld.loeschen"), loeschen, icon("loeschen", 24)),
    );

    const schrittZeile = h(
      "div",
      { class: "zf-schritt" },
      button({ label: `− ${formatZahl(schritt, dez)}`, art: "sekundaer", ariaLabel: t("zahlenfeld.minus"), onClick: () => stufe(-1) }),
      button({ label: `+ ${formatZahl(schritt, dez)}`, art: "sekundaer", ariaLabel: t("zahlenfeld.plus"), onClick: () => stufe(1) }),
    );

    let sheet: ReturnType<typeof oeffneSheet>;
    const bestaetigen = (): void => {
      const w = aktuellerWert();
      if (w === null || w < min || w > max) {
        fehler.textContent = t("zahlenfeld.bereich", { min: formatZahl(min, dez), max: formatZahl(max, dez) });
        return;
      }
      ergebnis = klemmen(w, min, max, 10 ** -dez);
      sheet.schliessen();
    };
    feld.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        bestaetigen();
      }
    });
    feld.addEventListener("input", () => {
      eingabe = feld.value;
      fehler.textContent = "";
    });

    const umschalter = button({
      label: t("zahlenfeld.tastatur"),
      art: "ghost",
      icon: "tastatur",
      onClick: () => {
        direkt = !direkt;
        tasten.hidden = direkt;
        zeichnen();
        if (direkt) feld.focus();
      },
    });

    const aktionen = h(
      "div",
      { class: "zf-aktionen" },
      button({ label: t("aktion.abbrechen"), art: "sekundaer", onClick: () => sheet.schliessen() }),
      button({ label: t("aktion.ok"), art: "primaer", onClick: bestaetigen }),
    );

    tasten.hidden = direkt;
    zeichnen();
    sheet = oeffneSheet({
      titel: o.label,
      inhalt: [anzeige, lese, fehler, schrittZeile, tasten, h("div", { class: "reihe" }, umschalter), aktionen],
      beiZu: () => aufloesen(ergebnis),
      fokus: () => (direkt ? feld : null),
    });
    if (direkt) {
      feld.focus();
      feld.select();
    }
  });
}
