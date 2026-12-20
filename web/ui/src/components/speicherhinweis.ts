// Dauerhaftes Banner, solange Änderungen nicht dauerhaft gespeichert werden (UX-Abnahme Nr. 2). Immer sichtbar, auch im Training.
import { h } from "../lib/dom.ts";
import { t } from "../lib/texte.ts";
import { banner } from "./banner.ts";
import { beiSpeicherStatus, speicherStatus } from "../lib/speicherstatus.ts";
import { ladeExportHerunter } from "../lib/exportdatei.ts";

export function speicherHinweis(): HTMLElement {
  const wurzel = h("div", { class: "speicher-hinweis", "data-speicher": "ok", hidden: true });
  const zeichne = (): void => {
    const s = speicherStatus();
    wurzel.setAttribute("data-speicher", s);
    if (s === "ok") { wurzel.hidden = true; wurzel.replaceChildren(); return; }
    wurzel.hidden = false;
    const b = banner({ art: "danger", titel: t("speicher.titel"), text: t(s === "fehler" ? "speicher.fehler" : "speicher.nurRam"), aktionen: [{ label: t("speicher.export"), onClick: () => { ladeExportHerunter(); } }] });
    b.setAttribute("role", "alert");
    wurzel.replaceChildren(b);
  };
  beiSpeicherStatus(zeichne);
  zeichne();
  return wurzel;
}
