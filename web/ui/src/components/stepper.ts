import { h, neueId } from "../lib/dom.ts";
import { sage } from "../lib/announce.ts";
import { icon } from "../lib/icons.ts";
import { t } from "../lib/texte.ts";
import { formatZahl, schrittWeiter } from "../lib/zahl.ts";
import { oeffneZahlenfeld } from "./zahlenfeld.ts";

export interface StepperOptionen {
  label: string;
  wert: number;
  einheit: string;
  /** Einheit in der Einzahl (Wert/Schritt genau 1), z. B. „Einheit“ statt „Einheiten“; ohne Angabe immer `einheit`. */
  einheitEinzahl?: string;
  schritt?: number;
  min?: number;
  max?: number;
  dezimalen?: number;
  /** Noch kein Wert: zeigt „–“ statt `wert`, bis etwas eingetragen wird (auch derselbe Wert zählt dann). */
  leer?: boolean;
  onChange?: (wert: number) => void;
}

export interface StepperElement extends HTMLElement {
  wert: number;
}

/**
 * ±-Stepper mit Zahlenfeld: − / Wert (Tippen = Zahlenfeld, langes Drücken = Direkttastatur) / +.
 * Halten von ± wiederholt (nach 400 ms, danach alle 120 ms). Knöpfe 56 px (Training).
 */
export function stepper(o: StepperOptionen): StepperElement {
  const schritt = o.schritt ?? 1;
  const min = o.min ?? 0;
  const max = o.max ?? 9999;
  const dez = o.dezimalen ?? 1;
  let wert = o.wert;
  let leer = o.leer === true;
  const eh = (n: number): string => (n === 1 && o.einheitEinzahl ? o.einheitEinzahl : o.einheit);

  const wurzel = h("div", { class: "stepper", role: "group", "aria-label": o.label }) as unknown as StepperElement;
  const minus = h("button", { type: "button", class: "stepper-knopf", "aria-label": t("stepper.verringern", { label: o.label, schritt: `${formatZahl(schritt, dez)} ${eh(schritt)}` }) }, icon("minus", 24));
  const plus = h("button", { type: "button", class: "stepper-knopf", "aria-label": t("stepper.erhoehen", { label: o.label, schritt: `${formatZahl(schritt, dez)} ${eh(schritt)}` }) }, icon("plus", 24));
  const zahl = h("span", { id: neueId("stp") });
  const wertKnopf = h("button", { type: "button", class: "stepper-wert" }, zahl,
    " ", // Leerzeichen: sichtbarer Text „3 pro Woche“ muss im aria-label vorkommen (axe label-content-name-mismatch)
    h("span", { class: "stepper-einheit", "aria-hidden": "true" }));
  const einheitEl = wertKnopf.lastElementChild as HTMLElement;

  const zeichnen = (): void => {
    const text = leer ? "–" : formatZahl(wert, dez);
    zahl.textContent = text;
    einheitEl.textContent = eh(wert);
    wertKnopf.setAttribute("aria-label", t("stepper.aendern", { label: o.label, wert: `${text} ${eh(wert)}` }));
    // leer: beide aktiv – „+“ beginnt bei einer Schrittweite, „−“ trägt 0 ein
    minus.disabled = !leer && wert <= min;
    plus.disabled = !leer && wert >= max;
  };
  const setze = (neu: number, ansagen: boolean): void => {
    if (neu === wert && !leer) return;
    wert = neu;
    leer = false;
    zeichnen();
    if (ansagen) sage(`${formatZahl(wert, dez)} ${eh(wert)}`);
    wurzel.dispatchEvent(new CustomEvent("wert", { detail: wert, bubbles: true }));
    o.onChange?.(wert);
  };

  // Halten = wiederholen
  const wiederhole = (knopf: HTMLButtonElement, r: 1 | -1): void => {
    let verzug = 0;
    let takt = 0;
    let gehalten = false;
    const einmal = (): void => setze(schrittWeiter(wert, r, schritt, min, max), true);
    const stopp = (): void => {
      window.clearTimeout(verzug);
      window.clearInterval(takt);
    };
    knopf.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      gehalten = false;
      verzug = window.setTimeout(() => {
        gehalten = true;
        einmal();
        takt = window.setInterval(einmal, 120);
      }, 400);
    });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) knopf.addEventListener(ev, stopp);
    knopf.addEventListener("click", (e) => {
      if (gehalten) {
        gehalten = false;
        e.preventDefault(); // Auslösen am Ende des Haltens nicht doppelt zählen
        return;
      }
      einmal();
    });
    knopf.addEventListener("contextmenu", (e) => e.preventDefault());
  };
  wiederhole(minus, -1);
  wiederhole(plus, 1);

  // Wert: Tippen → Zahlenfeld, langes Drücken (500 ms) → Direkttastatur
  let langTimer = 0;
  let lang = false;
  const eingabe = async (direkt: boolean): Promise<void> => {
    const r = await oeffneZahlenfeld({ label: o.label, wert, einheit: o.einheit, schritt, min, max, dezimalen: dez, direkt });
    wertKnopf.focus();
    if (r !== null) setze(r, true);
  };
  wertKnopf.addEventListener("pointerdown", () => {
    lang = false;
    langTimer = window.setTimeout(() => {
      lang = true;
      void eingabe(true);
    }, 500);
  });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) wertKnopf.addEventListener(ev, () => window.clearTimeout(langTimer));
  wertKnopf.addEventListener("click", () => {
    if (lang) {
      lang = false;
      return;
    }
    void eingabe(false);
  });
  wertKnopf.addEventListener("contextmenu", (e) => e.preventDefault());

  wurzel.append(minus, wertKnopf, plus);
  Object.defineProperty(wurzel, "wert", {
    get: () => wert,
    set: (v: number) => { setze(v, false); },
  });
  zeichnen();
  return wurzel;
}
