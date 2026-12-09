import { h } from "../lib/dom.ts";
import { icon, type IconName } from "../lib/icons.ts";
import { t } from "../lib/texte.ts";
import { button } from "./button.ts";

export type BannerArt = "info" | "caution" | "danger" | "success";
const ICONS: Record<BannerArt, IconName> = { info: "info", caution: "vorsicht", danger: "verboten", success: "haken" };

export interface BannerAktion {
  label: string;
  onClick: () => void;
}

/** Hinweis-Banner: Icon + Wort + Text (Farbe nie allein). „Vorsicht“ ist ein Hinweis, kein Fehler. */
export function banner(o: { art: BannerArt; text: string; aktionen?: BannerAktion[]; /** eigenes Stufenwort statt des Standards der Art (z. B. „Stopp“) */ titel?: string }): HTMLElement {
  const text = h("div", { class: "banner-text" }, h("strong", { class: "banner-art" }, o.titel ?? t(`banner.${o.art}`)), o.text);
  if (o.aktionen?.length) {
    text.append(
      h("div", { class: "banner-aktionen" }, ...o.aktionen.map((a) => button({ label: a.label, art: "sekundaer", onClick: a.onClick }))),
    );
  }
  return h("div", { class: `banner banner-${o.art}`, role: "note" }, icon(ICONS[o.art], 24), text);
}
