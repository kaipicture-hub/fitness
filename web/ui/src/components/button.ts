import { h, neueId } from "../lib/dom.ts";
import { icon, type IconName } from "../lib/icons.ts";
import { t } from "../lib/texte.ts";

export type ButtonArt = "primaer" | "akzent" | "sekundaer" | "ghost";

export interface ButtonOptionen {
  label: string;
  art?: ButtonArt;
  icon?: IconName;
  onClick?: (e: MouseEvent) => void;
  /** Deaktiviert (aria-disabled, bleibt fokussierbar) – mit Hinweistext, warum. */
  deaktiviert?: boolean;
  hinweis?: string;
  voll?: boolean;
  ariaLabel?: string;
}

/** Button. Deaktiviert = `aria-disabled` (fokussierbar, Hinweis per aria-describedby), Klick wird verworfen. */
export function button(o: ButtonOptionen): HTMLElement {
  const b = h("button", {
    type: "button",
    class: `btn btn-${o.art ?? "primaer"}${o.voll ? " btn-voll" : ""}`,
    "aria-label": o.ariaLabel,
    "aria-disabled": o.deaktiviert ? "true" : null,
  });
  if (o.icon) b.append(icon(o.icon, 20));
  b.append(o.label);
  b.addEventListener("click", (e) => {
    if (b.getAttribute("aria-disabled") === "true") {
      e.preventDefault();
      return;
    }
    o.onClick?.(e);
  });
  if (!o.deaktiviert) return b;
  const hinweis = o.hinweis ?? t("button.deaktiviert");
  const id = neueId("hinweis");
  b.setAttribute("aria-describedby", id);
  const p = h("p", { class: "btn-hinweis", id }, hinweis);
  return h("div", { class: "btn-gruppe" }, b, p);
}

export function setzeDeaktiviert(b: HTMLElement, an: boolean): void {
  if (an) b.setAttribute("aria-disabled", "true");
  else b.removeAttribute("aria-disabled");
}
