// Seitengerüst der Plan-Seiten: Inhalt laden, zeichnen, bei Store-Änderungen neu zeichnen (solange die Seite im DOM ist).
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { t } from "../../lib/texte.ts";
import { beiAenderung } from "../../lib/app.ts";
import { ladeInhalt, type Inhalt } from "../../lib/inhalt.ts";

export function plaeneSeite(name: string, zeichne: (wurzel: HTMLElement, inh: Inhalt) => void | Promise<void>, klasse = ""): HTMLElement {
  const wurzel = h("div", { class: `seite seite-plaene ${klasse}`.trim(), "data-seite": name });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  ladeInhalt().then(
    async (inh) => {
      await zeichne(wurzel, inh);
      wurzel.setAttribute("data-bereit", "1");
      const ab = beiAenderung(() => {
        if (!wurzel.isConnected) { ab(); return; }
        void Promise.resolve(zeichne(wurzel, inh));
      });
    },
    (err: unknown) => { wurzel.replaceChildren(fehlerBlock(err)); wurzel.setAttribute("data-bereit", "fehler"); },
  );
  return wurzel;
}
