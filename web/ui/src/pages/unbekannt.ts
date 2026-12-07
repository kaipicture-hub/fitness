import { h } from "../lib/dom.ts";
import { navigiere } from "../lib/router.ts";
import { t } from "../lib/texte.ts";
import { leerZustand } from "../components/leer.ts";

export function seiteUnbekannt(): HTMLElement {
  return h(
    "div",
    { class: "seite", "data-seite": "unbekannt" },
    leerZustand({ icon: "info", text: t("seite.unbekannt.text"), aktion: t("seite.unbekannt.aktion"), onAktion: () => navigiere("/heute") }),
  );
}
