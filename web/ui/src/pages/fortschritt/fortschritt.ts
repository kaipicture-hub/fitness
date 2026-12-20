// Tab „Fortschritt“ (WP10e, IA F6): Übersicht · Kraft · Körper · Kalender. Eigene Diagramme (SVG), Beispieldaten nur im Store.
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { t } from "../../lib/texte.ts";
import { segment } from "../../components/segment.ts";
import { leerZustand } from "../../components/leer.ts";
import { navigiere } from "../../lib/router.ts";
import { ladeInhalt, type Inhalt } from "../../lib/inhalt.ts";
import { kalender } from "./kalender.ts";
import { hatTrainings } from "./daten.ts";
import { koerper } from "./koerper.ts";
import { kraft } from "./kraft.ts";
import { uebersicht } from "./uebersicht.ts";

type Bereich = "uebersicht" | "kraft" | "koerper" | "kalender";
let bereich: Bereich = "uebersicht";
let kraftUebung: string | null = null;

export function seiteFortschritt(): HTMLElement {
  const wurzel = h("div", { class: "seite seite-fortschritt", "data-seite": "fortschritt" });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  ladeInhalt().then(
    (inh) => baue(wurzel, inh),
    (err: unknown) => wurzel.replaceChildren(fehlerBlock(err)),
  );
  return wurzel;
}

function baue(wurzel: HTMLElement, inh: Inhalt): void {
  const inhalt = h("div", { class: "fp-inhalt" });
  const zeige = (): void => {
    let el: HTMLElement;
    switch (bereich) {
      case "kraft": el = kraft(inh, kraftUebung, (id) => ((kraftUebung = id), zeige())); break;
      case "koerper": el = koerper(); break;
      case "kalender": el = kalender(); break;
      default:
        el = hatTrainings()
          ? uebersicht(inh, (id) => { kraftUebung = id; bereich = "kraft"; neu(); })
          : leerZustand({ icon: "fortschritt", text: t("fp.leer.text"), aktion: t("fp.leer.aktion"), onAktion: () => navigiere("/heute") });
    }
    inhalt.replaceChildren(el);
    inhalt.setAttribute("data-bereich", bereich);
  };
  const seg = (): HTMLElement => {
    const s = segment<Bereich>({
      label: t("fp.bereich.label"),
      optionen: [
        { wert: "uebersicht", label: t("fp.bereich.uebersicht") },
        { wert: "kraft", label: t("fp.bereich.kraft") },
        { wert: "koerper", label: t("fp.bereich.koerper") },
        { wert: "kalender", label: t("fp.bereich.kalender") },
      ],
      wert: bereich,
      onChange: (b) => {
        bereich = b;
        zeige();
      },
    });
    s.classList.add("fp-segment");
    return s;
  };
  let kopf = seg();
  const neu = (): void => {
    const alt = kopf;
    kopf = seg();
    alt.replaceWith(kopf);
    zeige();
  };
  zeige();
  wurzel.replaceChildren(kopf, inhalt);
  wurzel.setAttribute("data-bereit", "1");
}
