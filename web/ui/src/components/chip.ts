import { h } from "../lib/dom.ts";
import { icon } from "../lib/icons.ts";

export interface ChipOptionen {
  label: string;
  ausgewaehlt?: boolean;
  deaktiviert?: boolean;
  onChange?: (ausgewaehlt: boolean) => void;
}

/** Umschaltbarer Chip (Filter, Mehrfachwahl). Auswahl = Tinte gefüllt + Haken (nie nur Farbe). */
export function chip(o: ChipOptionen): HTMLButtonElement {
  const b = h("button", { type: "button", class: "chip", "aria-pressed": o.ausgewaehlt ? "true" : "false" });
  const zeichnen = (): void => {
    b.replaceChildren();
    if (b.getAttribute("aria-pressed") === "true") b.append(icon("haken", 18));
    b.append(o.label);
  };
  zeichnen();
  if (o.deaktiviert) b.disabled = true;
  b.addEventListener("click", () => {
    const neu = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(neu));
    zeichnen();
    o.onChange?.(neu);
  });
  return b;
}
