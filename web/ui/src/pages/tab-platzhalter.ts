import { h } from "../lib/dom.ts";
import { navigiere } from "../lib/router.ts";
import { t } from "../lib/texte.ts";
import { toast } from "../components/toast.ts";
import { leerZustand } from "../components/leer.ts";
import type { IconName } from "../lib/icons.ts";

type TabName = "heute" | "plaene" | "uebungen" | "fortschritt";

/** Leere Platzhalter-Seite je Tab (ein Satz + eine Aktion); echte Inhalte folgen in WP10a–e. */
export function seiteTab(tab: TabName, ikon: IconName): HTMLElement {
  const aktion = (): void => {
    if (tab === "heute") navigiere("/plaene");
    else toast({ text: t("platzhalter.spaeter") });
  };
  return h(
    "div",
    { class: "seite", "data-seite": tab },
    leerZustand({ icon: ikon, text: t(`seite.${tab}.leer`), aktion: t(`seite.${tab}.aktion`), onAktion: aktion }),
  );
}
