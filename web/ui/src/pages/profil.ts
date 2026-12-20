import { h } from "../lib/dom.ts";
import { bewegungAppSchalter, darstellung, setzeBewegungReduziert, setzeDarstellung, type Darstellung } from "../lib/theme.ts";
import { t } from "../lib/texte.ts";
import { segment } from "../components/segment.ts";
import { button } from "../components/button.ts";
import { banner } from "../components/banner.ts";
import { navigiere } from "../lib/router.ts";
import { ladeInhalt } from "../lib/inhalt.ts";
import { beschwerdenSicht } from "../lib/app.ts";
import { einstellung, einrichtungsOrte, type Level, type Ziel } from "./profil/einstellungen.ts";
import { profilZeilen } from "./profil/logik.ts";

/** Karte „Beschwerden“: Zusammenfassung + Weg zur Verwaltung (WP10b). */
function beschwerdenKarte(): HTMLElement {
  const text = h("p", { "data-info": "beschwerden-zusammenfassung" }, "");
  const wurzel = h("section", { class: "karte abschnitt", "aria-labelledby": "bz-titel", "data-bereich": "profil-beschwerden" }, h("h2", { id: "bz-titel" }, t("beschw.profil.titel")), text);
  const aktiv = (): number => profilZeilen().filter((z) => z.aktiv !== false).length;
  text.textContent = aktiv() ? t("beschw.profil.anzahl", { n: aktiv() }) : t("beschw.profil.keine");
  ladeInhalt().then((inh) => {
    const sicht = beschwerdenSicht(inh);
    if (sicht.unbekannte.length) wurzel.insertBefore(banner({ art: "caution", text: t("hinweis.unbekannt") }), text);
    const namen = profilZeilen().filter((z) => z.aktiv !== false).map((z) => sicht.namen.get(z.condition_id) ?? z.condition_id);
    if (namen.length) text.textContent = t("beschw.profil.liste", { n: namen.length, namen: namen.join(", ") });
  }, () => undefined);
  wurzel.append(button({ label: t("beschw.profil.verwalten"), art: "sekundaer", onClick: () => navigiere("/profil/beschwerden") }));
  return wurzel;
}

/** Karte „Einrichtung“: Ziele, Level, Orte (Anzeige) + erneut durchlaufen. */
function einrichtungKarte(): HTMLElement {
  const ziele = einstellung<Ziel[]>("ziele");
  const level = einstellung<Level>("level");
  const orte = einrichtungsOrte().map((o) => o.name ?? "").filter(Boolean);
  const zeilen = [
    [t("start.ziele.titel"), ziele.length ? ziele.map((z) => t(`start.ziele.${z}` as never)).join(", ") : t("profil.einrichtung.leer")],
    [t("start.level.titel"), t(`start.level.${level}` as never)],
    [t("start.orte.titel"), orte.length ? orte.join(", ") : t("profil.einrichtung.leer")],
  ];
  return h(
    "section",
    { class: "karte abschnitt", "aria-labelledby": "ein-titel", "data-bereich": "profil-einrichtung" },
    h("h2", { id: "ein-titel" }, t("profil.einrichtung.titel")),
    h("dl", { class: "profil-dl" }, ...zeilen.flatMap(([k, v]) => [h("dt", {}, k ?? ""), h("dd", {}, v ?? "")])),
    button({ label: t("profil.einrichtung.aendern"), art: "sekundaer", onClick: () => navigiere("/start") }),
  );
}

/** Profil: Beschwerden, Einrichtung, Darstellung (Hell/Dunkel/System) und „Bewegung reduzieren“. */
export function seiteProfil(): HTMLElement {
  const sw = h("button", { type: "button", class: "schalter", role: "switch", "aria-checked": String(bewegungAppSchalter()), "aria-labelledby": "bew-label", "aria-describedby": "bew-hinweis" });
  sw.addEventListener("click", () => {
    const an = sw.getAttribute("aria-checked") !== "true";
    sw.setAttribute("aria-checked", String(an));
    setzeBewegungReduziert(an);
  });
  return h(
    "div",
    { class: "seite", "data-seite": "profil" },
    h("section", { class: "karte abschnitt", "aria-labelledby": "pe-titel", "data-bereich": "profil-einstellungen" }, h("h2", { id: "pe-titel" }, t("einst.profilLink.titel")), h("p", {}, t("einst.profilLink.text")),
      button({ label: t("einst.profilLink.oeffnen"), art: "sekundaer", onClick: () => navigiere("/einstellungen") })),
    beschwerdenKarte(),
    einrichtungKarte(),
    h(
      "section",
      { class: "karte abschnitt", "aria-labelledby": "dar-titel" },
      h("h2", { id: "dar-titel" }, t("seite.profil.darstellung")),
      segment<Darstellung>({
        label: t("seite.profil.darstellung"),
        wert: darstellung(),
        optionen: [
          { wert: "system", label: t("seite.profil.darstellungSystem") },
          { wert: "hell", label: t("seite.profil.darstellungHell") },
          { wert: "dunkel", label: t("seite.profil.darstellungDunkel") },
        ],
        onChange: setzeDarstellung,
      }),
      h(
        "div",
        { class: "schalter-zeile" },
        h("div", {}, h("h3", { id: "bew-label" }, t("seite.profil.bewegungReduzieren")), h("p", { class: "caption", id: "bew-hinweis" }, t("seite.profil.bewegungHinweis"))),
        sw,
      ),
    ),
  );
}
