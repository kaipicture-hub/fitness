import { h } from "../lib/dom.ts";
import { bewegungAppSchalter, darstellung, setzeBewegungReduziert, setzeDarstellung, type Darstellung } from "../lib/theme.ts";
import { t } from "../lib/texte.ts";
import { segment } from "../components/segment.ts";

/** Profil: vorerst nur Darstellung (Hell/Dunkel/System) und „Bewegung reduzieren“; Rest folgt in WP10b/10f. */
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
