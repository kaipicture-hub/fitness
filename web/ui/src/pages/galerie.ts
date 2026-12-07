import { h } from "../lib/dom.ts";
import { t } from "../lib/texte.ts";
import { banner } from "../components/banner.ts";
import { button } from "../components/button.ts";
import { chip } from "../components/chip.ts";
import { virtualListe } from "../components/liste.ts";
import { segment } from "../components/segment.ts";
import { oeffneSheet } from "../components/sheet.ts";
import { stepper } from "../components/stepper.ts";
import { toast } from "../components/toast.ts";

const abschnitt = (titelKey: Parameters<typeof t>[0], ...inhalt: Node[]): HTMLElement =>
  h("section", { class: "abschnitt" }, h("h2", {}, t(titelKey)), ...inhalt);

/** Komponenten-Galerie für Screens und A11y-Prüfung (nicht im Release-Bundle). */
export function seiteGalerie(): HTMLElement {
  const zeile = (i: number): HTMLElement =>
    h(
      "div",
      { class: "zeile-b", style: "display:flex;align-items:center;gap:12px;min-width:0;width:100%" },
      h("div", { class: "zeile-b-bild", "aria-hidden": "true" }),
      h("div", { class: "zeile-b-text" }, h("span", { class: "zeile-b-name" }, t("galerie.listeZeile", { n: i + 1 })), h("span", { class: "caption" }, t("galerie.listeUnter"))),
    );
  const liste = virtualListe({ label: t("galerie.liste"), anzahl: 702, zeilenhoehe: 72, zeile });
  liste.style.height = "288px";

  let seg: "a" | "b" | "c" = "a";
  return h(
    "div",
    { class: "seite", "data-seite": "galerie" },
    abschnitt(
      "galerie.buttons",
      h(
        "div",
        { class: "reihe" },
        button({ label: t("galerie.primaer"), art: "primaer" }),
        button({ label: t("galerie.sekundaer"), art: "sekundaer" }),
        button({ label: t("galerie.ghost"), art: "ghost" }),
      ),
      button({ label: t("galerie.akzent"), art: "akzent", icon: "haken", voll: true }),
      button({ label: t("galerie.deaktiviert"), art: "primaer", deaktiviert: true, hinweis: t("galerie.deaktiviertHinweis") }),
    ),
    abschnitt(
      "galerie.chips",
      h("div", { class: "reihe" }, chip({ label: "Brust", ausgewaehlt: true }), chip({ label: "Rücken" }), chip({ label: "Beine" }), chip({ label: "Schulter", deaktiviert: true })),
    ),
    abschnitt(
      "galerie.segment",
      segment({
        label: t("galerie.segment"),
        wert: seg,
        optionen: [
          { wert: "a", label: "Beide" },
          { wert: "b", label: "Rücken" },
          { wert: "c", label: "Seite" },
        ],
        onChange: (w) => {
          seg = w;
        },
      }),
    ),
    abschnitt(
      "galerie.stepper",
      stepper({ label: t("galerie.gewicht"), wert: 45, einheit: "kg", schritt: 2.5, min: 0, max: 500 }),
      stepper({ label: t("galerie.wiederholungen"), wert: 10, einheit: "Wdh", schritt: 1, min: 0, max: 99, dezimalen: 0 }),
    ),
    abschnitt(
      "galerie.banner",
      banner({ art: "info", text: t("galerie.bannerInfo") }),
      banner({ art: "caution", text: t("galerie.bannerVorsicht"), aktionen: [{ label: "Anpassung nutzen", onClick: () => undefined }, { label: "Alternative", onClick: () => undefined }] }),
      banner({ art: "danger", text: t("galerie.bannerGefahr") }),
    ),
    abschnitt(
      "galerie.toast",
      h("div", { class: "reihe" }, button({ label: t("galerie.toastZeigen"), art: "sekundaer", onClick: () => toast({ text: t("galerie.toastText"), art: "pr" }) })),
    ),
    abschnitt(
      "galerie.sheet",
      h(
        "div",
        { class: "reihe" },
        button({
          label: t("galerie.sheetOeffnen"),
          art: "sekundaer",
          onClick: () => oeffneSheet({ titel: t("galerie.sheetTitel"), inhalt: [h("p", {}, t("galerie.sheetText")), button({ label: t("aktion.ok"), art: "primaer", voll: true })] }),
        }),
      ),
    ),
    abschnitt("galerie.liste", liste),
  );
}
