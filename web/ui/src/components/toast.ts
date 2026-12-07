import { h } from "../lib/dom.ts";
import { icon } from "../lib/icons.ts";
import { t } from "../lib/texte.ts";

let host: HTMLElement | null = null;

/** Container für Toasts (role=status, aria-live) – von der Shell einmalig eingehängt. */
export function toastHost(): HTMLElement {
  if (!host) host = h("div", { class: "toast-host", role: "status", "aria-live": "polite", "aria-relevant": "additions" });
  return host;
}

export interface ToastOptionen {
  text: string;
  art?: "standard" | "pr";
  /** Anzeigedauer in ms (Standard 4000, Design-System). */
  dauer?: number;
  aktion?: { label: string; onClick: () => void };
}

/** Kurze Rückmeldung, schließt nach 4 s oder per Knopf; pausiert bei Berührung/Fokus. */
export function toast(o: ToastOptionen): () => void {
  const zeile = h("div", { class: `toast${o.art === "pr" ? " toast-pr" : ""}` });
  zeile.append(h("span", { class: "toast-text" }, o.text));
  let timer = 0;
  const weg = (): void => {
    window.clearTimeout(timer);
    zeile.classList.add("toast-aus");
    window.setTimeout(() => zeile.remove(), 150);
  };
  if (o.aktion) {
    const a = h("button", { type: "button", class: "toast-btn" }, o.aktion.label);
    a.addEventListener("click", () => {
      o.aktion?.onClick();
      weg();
    });
    zeile.append(a);
  }
  const zu = h("button", { type: "button", class: "toast-btn", "aria-label": t("toast.schliessen") }, icon("schliessen", 20));
  zu.addEventListener("click", weg);
  zeile.append(zu);

  const starten = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(weg, o.dauer ?? 4000);
  };
  const anhalten = (): void => window.clearTimeout(timer);
  zeile.addEventListener("pointerenter", anhalten);
  zeile.addEventListener("pointerleave", starten);
  zeile.addEventListener("focusin", anhalten);
  zeile.addEventListener("focusout", starten);

  toastHost().append(zeile);
  starten();
  return weg;
}
