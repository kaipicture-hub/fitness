import { h, neueId } from "../lib/dom.ts";
import { icon } from "../lib/icons.ts";
import { t } from "../lib/texte.ts";

export interface SheetHandle {
  element: HTMLDialogElement;
  inhalt: HTMLElement;
  schliessen: () => void;
}

/**
 * Modales Sheet auf <dialog>: Fokusfalle, Esc, inerter Hintergrund und Fokus-Rückgabe kommen vom Browser.
 * Antippen des Hintergrunds schließt. `beiZu` wird immer genau einmal gerufen.
 */
export function oeffneSheet(o: { titel: string; inhalt: Node[]; beiZu?: () => void; fokus?: () => HTMLElement | null }): SheetHandle {
  const titelId = neueId("sheet-titel");
  const dlg = h("dialog", { class: "sheet", "aria-labelledby": titelId });
  const zu = h("button", { type: "button", class: "sheet-zu", "aria-label": t("aktion.schliessen") }, icon("schliessen", 24));
  const inhalt = h("div", { class: "sheet-inhalt" }, ...o.inhalt);
  dlg.append(
    h("div", { class: "sheet-griff", "aria-hidden": "true" }),
    h("div", { class: "sheet-kopf" }, h("h2", { id: titelId }, o.titel), zu),
    inhalt,
  );
  let fertig = false;
  const aufraeumen = (): void => {
    if (fertig) return;
    fertig = true;
    dlg.remove();
    o.beiZu?.();
  };
  const schliessen = (): void => {
    if (dlg.open) dlg.close();
    else aufraeumen();
  };
  zu.addEventListener("click", schliessen);
  dlg.addEventListener("close", aufraeumen);
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) schliessen(); // Klick auf ::backdrop
  });
  document.body.append(dlg);
  dlg.showModal();
  o.fokus?.()?.focus();
  return { element: dlg, inhalt, schliessen };
}
