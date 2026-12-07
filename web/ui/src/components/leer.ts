import { h } from "../lib/dom.ts";
import { icon, type IconName } from "../lib/icons.ts";
import { button } from "./button.ts";

/** Leerer Zustand: ein Satz Erklärung + eine Aktion. */
export function leerZustand(o: { icon: IconName; text: string; aktion: string; onAktion: () => void }): HTMLElement {
  return h(
    "section",
    { class: "karte leer" },
    h("div", { class: "leer-icon" }, icon(o.icon, 24)),
    h("p", {}, o.text),
    button({ label: o.aktion, art: "primaer", onClick: o.onAktion }),
  );
}
