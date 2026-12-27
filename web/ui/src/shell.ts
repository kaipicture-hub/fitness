import { h } from "./lib/dom.ts";
import { icon, type IconName } from "./lib/icons.ts";
import { startRouter, type Route } from "./lib/router.ts";
import { ansageRegion } from "./lib/announce.ts";
import { t, type TextKey } from "./lib/texte.ts";
import { toastHost } from "./components/toast.ts";
import { speicherHinweis } from "./components/speicherhinweis.ts";
import { rueckspruchHinweis } from "./components/rueckspruchhinweis.ts";
import { minileiste } from "./pages/training/minileiste.ts";
import { routen, startRoute, fallbackRoute } from "./routen.ts";

interface TabDef {
  tab: string;
  pfad: string;
  icon: IconName;
  label: TextKey;
}

export const TABS: TabDef[] = [
  { tab: "heute", pfad: "/heute", icon: "heute", label: "nav.heute" },
  { tab: "plaene", pfad: "/plaene", icon: "plaene", label: "nav.plaene" },
  { tab: "uebungen", pfad: "/uebungen", icon: "uebungen", label: "nav.uebungen" },
  { tab: "fortschritt", pfad: "/fortschritt", icon: "fortschritt", label: "nav.fortschritt" },
];

/** App-Rahmen: Kopfzeile (Titel + Profil), scrollender Inhalt, untere Navigation mit 4 Tabs. */
export function baueShell(wurzel: HTMLElement): void {
  const skip = h("a", { class: "skip-link", href: "#inhalt" }, t("a11y.zumInhalt"));
  skip.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("inhalt")?.focus();
  });

  const titel = h("h1", {});
  const profil = h("a", { class: "profil-knopf", href: "#/profil", "aria-label": t("nav.profil") }, icon("profil", 24));
  const kopf = h("header", { class: "topbar" }, titel, profil);

  const inhalt = h("main", { class: "inhalt", id: "inhalt", tabindex: -1 });

  const links = TABS.map((d) => h("a", { class: "tab", href: `#${d.pfad}`, "data-tab": d.tab }, icon(d.icon, 24), h("span", {}, t(d.label))));
  const navi = h("nav", { class: "tabs", "aria-label": t("nav.label") }, ...links);
  const huelle = h("div", { class: "navi-huelle" }, speicherHinweis(), rueckspruchHinweis(), toastHost(), minileiste(), navi);

  wurzel.replaceChildren(skip, kopf, inhalt, huelle, ansageRegion());

  startRouter({
    routen,
    start: startRoute,
    fallback: fallbackRoute,
    ziel: inhalt,
    fokus: titel,
    beiWechsel: (route: Route, pfad: string) => {
      titel.textContent = t(route.titel);
      // Aktives Training ist ein Vollbildmodus ohne Kopfzeile und Tabs (IA F3)
      document.documentElement.dataset["vollbild"] = pfad === "/training" ? "1" : "0";
      for (const l of links) {
        if (l.dataset["tab"] === route.tab) l.setAttribute("aria-current", "page");
        else l.removeAttribute("aria-current");
      }
      // Einrichtung (F1): ohne Tabs, damit der Ablauf nicht verlassen wird
      document.documentElement.dataset["einrichtung"] = pfad === "/start" ? "1" : "0";
      if (pfad.startsWith("/profil")) profil.setAttribute("aria-current", "page");
      else profil.removeAttribute("aria-current");
    },
  });
}
