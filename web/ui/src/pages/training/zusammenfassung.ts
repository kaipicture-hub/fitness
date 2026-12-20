// Beenden-Zusammenfassung (IA F3): Dauer, Sätze, Volumen, PRs, Muskeln, Notiz, Gefühl; Speichern ist offline sofort.
import { dauerText } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { sage } from "../../lib/announce.ts";
import { icon } from "../../lib/icons.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { button } from "../../components/button.ts";
import { oeffneSheet } from "../../components/sheet.ts";
import { toast } from "../../components/toast.ts";
import { kgZuAnzeige } from "@fitness/core";
import { beendeWorkout, einstellung, fasseZusammen } from "./logik.ts";

export async function zeigeZusammenfassung(inh: Inhalt, wid: string, nachSpeichern: () => void): Promise<void> {
  const z = fasseZusammen(inh, wid);
  const leer = z.saetze === 0 && z.uebungen === 0;
  const kennzahlen = h("dl", { class: "zf-zahlen", "data-feld": "zusammenfassung" },
    kz(t("zf.dauer"), dauerText(z.dauerS)), kz(t("zf.saetze"), String(z.saetze)), kz(t("zf.volumen"), (() => { const e = einstellung<"kg" | "lb">("einheit"); return `${Math.round(kgZuAnzeige(z.volumenKg, e)).toLocaleString("de-DE")} ${e}`; })()), kz(t("zf.uebungen"), String(z.uebungen)));
  const inhalt: Node[] = [];
  if (leer) {
    inhalt.push(h("p", {}, t("zf.leer")));
  } else {
    inhalt.push(kennzahlen);
    if (z.prs.length) {
      const ul = h("ul", { class: "zf-prs", "data-feld": "prs" });
      for (const p of z.prs) {
        const art = p.arten.find((a) => a !== "max_wdh_je_gewicht") ?? p.arten[0] ?? "";
        ul.append(h("li", {}, h("span", { class: "pr-chip" }, icon("pokal", 14), t("training.prChip")), ` ${inh.byId.get(p.uebungId)?.kurzname ?? p.uebungId} · ${t(`training.prArt.${art}` as TextKey)}`));
      }
      inhalt.push(h("h3", {}, t("zf.prs", { n: z.prs.length })), ul);
    }
    if (z.muskeln.length) inhalt.push(h("p", {}, h("strong", {}, t("zf.muskeln")), " ", z.muskeln.join(", ")));
    inhalt.push(h("p", { class: "caption" }, t("zf.erholungHinweis")));
  }
  const notiz = h("textarea", { class: "zf-notiz", rows: 3, maxlength: 4000, "aria-label": t("zf.notiz"), placeholder: t("zf.notiz") });
  if (!leer) inhalt.push(notiz);
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const speichern = button({ label: leer ? t("zf.verwerfen") : t("zf.speichern"), art: "primaer", voll: true, onClick: () => {
    const status = beendeWorkout(wid, notiz.value.trim() || undefined);
    sh?.schliessen();
    toast({ text: t(status === "beendet" ? "zf.gespeichert" : "zf.verworfen") });
    sage(t(status === "beendet" ? "zf.gespeichert" : "zf.verworfen"));
    nachSpeichern();
  } });
  speichern.setAttribute("data-aktion", "speichern");
  const zurueck = button({ label: t("zf.weiter"), art: "sekundaer", voll: true, onClick: () => sh?.schliessen() });
  inhalt.push(speichern, zurueck);
  sh = oeffneSheet({ titel: t("zf.titel"), inhalt });
}

function kz(label: string, wert: string): HTMLElement {
  return h("div", { class: "zf-zahl" }, h("dt", { class: "caption" }, label), h("dd", {}, wert));
}
