// Minileiste „Training läuft · 0:34“ über der Navigation, solange ein Training aktiv ist und man nicht darin ist.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import { aktivesWorkout } from "./logik.ts";
import { pauseZustand, restS } from "./pause.ts";
import { uhr } from "./aktiv.ts";

export function minileiste(): HTMLElement {
  const a = h("a", { class: "minileiste", href: "#/training", hidden: true, "data-aktion": "minileiste" });
  const zeichne = (): void => {
    const w = location.hash.startsWith("#/training") ? undefined : aktivesWorkout();
    if (!w) { a.hidden = true; return; }
    a.hidden = false;
    const p = pauseZustand();
    const pause = p && restS(p) > 0 ? ` · ${t("training.pause")} ${Math.floor(restS(p) / 60)}:${String(restS(p) % 60).padStart(2, "0")}` : "";
    a.replaceChildren(icon("play", 18), h("strong", {}, t("training.laeuft")), ` · ${uhr(Date.now() - w["gestartet_am"])}${pause}`, icon("vor", 18));
  };
  window.setInterval(zeichne, 1000);
  window.addEventListener("hashchange", zeichne);
  zeichne();
  return a;
}
