// Beschwerden-Hinweis im Kopf der Übung (IA F3/F4): Banner mit Grund, „So geht’s“ (Anpassungstext), „Anpassung nutzen“, „Alternative“.
// Ausblenden nur bei „Nicht empfohlen“ (mit Grund in der Liste); nie ein stilles „ok“, wenn die Prüfung fehlt oder ein Eintrag unbekannt ist.
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { setzeUebungsEinst, uebungsEinst, type Sicht } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { banner, type BannerAktion } from "../../components/banner.ts";
import { gruende, hinweisFaktoren, statusWort } from "./anzeige.ts";

/** Scrollt nur den Inhaltsbereich (nicht das Dokument), sodass das Ziel oben steht; Fokus für Screenreader/Tastatur. */
export function scrolleZu(ziel: HTMLElement | null): void {
  const main = document.querySelector<HTMLElement>("main.inhalt");
  if (!ziel || !main) return;
  main.scrollTo({ top: main.scrollTop + ziel.getBoundingClientRect().top - main.getBoundingClientRect().top - 8, behavior: "auto" });
  ziel.setAttribute("tabindex", "-1");
  ziel.focus({ preventScroll: true });
}

/** Banner-Knöpfe in EINER Zeile unter dem Text (volle Bannerbreite), bei großer Schrift darf sie umbrechen (Design-Entscheidung, Screen 12). */
function kompakteAktionen(el: HTMLElement): void {
  const zeile = el.querySelector<HTMLElement>(".banner-aktionen");
  if (!zeile) return;
  zeile.classList.add("banner-aktionen-zeile");
  el.append(zeile);
  el.classList.add("banner-mit-zeile");
}

export function hinweisBereich(inh: Inhalt, sicht: Sicht, x: UiUebung, geaendert: () => void): HTMLElement {
  const wurzel = h("div", { class: "hinweise", "data-bereich": "beschwerden" });

  if (x.eigen) {
    // Nie „Passt“: für eigene Übungen gibt es keine Belastungsdaten
    wurzel.append(banner({ art: sicht.aktiv ? "caution" : "info", text: t("eigene.ungeprueft") }));
    return wurzel;
  }
  if (inh.db === null) {
    wurzel.append(banner({ art: "caution", text: t("hinweis.engineFehlt") }));
    return wurzel;
  }
  if (sicht.unbekannte.length > 0) {
    wurzel.append(banner({ art: "caution", text: t("hinweis.unbekannt"), aktionen: [{ label: t("liste.beschwerdenPruefen"), onClick: () => navigiere("/profil/beschwerden") }] }));
  }
  if (!sicht.aktiv) return wurzel;

  const s = sicht.status(x.id);
  const b = sicht.bewertung(x.id);
  const alternative: BannerAktion = {
    label: t("hinweis.alternative"),
    onClick: () => scrolleZu(document.getElementById("ersatz")),
  };
  const seiten = b?.seiten ? t("hinweis.seiten", { links: statusWort(b.seiten.links.status), rechts: statusWort(b.seiten.rechts.status) }) : null;

  if (s === "ok") {
    const fa = hinweisFaktoren(inh, sicht, b);
    wurzel.append(banner({ art: fa.length ? "info" : "success", text: fa.length ? t("hinweis.okMitHinweis", { gruende: fa.join("; ") }) : t("hinweis.passt") }));
    return wurzel;
  }

  const gr = gruende(inh, sicht, b);
  const wegen = sicht.betroffen(x);
  const grund = gr.length ? t("hinweis.grund", { gruende: gr.join("; ") }) : wegen.length ? t("hinweis.wegen", { liste: wegen.join(", ") }) : "";
  if (s === "ausblenden") {
    wurzel.append(banner({ art: "danger", text: [t("hinweis.nichtEmpfohlen"), grund, seiten].filter(Boolean).join(" "), aktionen: [alternative] }));
    return wurzel;
  }
  if (s === "unbewertet" && !b) {
    wurzel.append(banner({ art: "caution", text: t("hinweis.ungeprueft"), aktionen: [alternative] }));
    return wurzel;
  }
  // Vorsicht: So geht’s + Anpassung nutzen (aus der Bewertung: die Anpassung, die den Status senkt)
  const anp = b?.anpassung ? x.anpassungen.find((a) => a.id === b.anpassung) : undefined;
  const aktionen: BannerAktion[] = [];
  const text = [grund || t("hinweis.vorsichtAllgemein"), seiten].filter(Boolean).join(" ");
  const einst = uebungsEinst(x.id);
  const nutzt = !!anp && einst.anpassung_nutzen === anp.id;
  const soGehts = h("p", { class: "so-gehts", id: `so-gehts-${x.id}`, hidden: true }, anp?.text ?? "");
  if (anp) {
    aktionen.push({
      label: t("hinweis.soGehts"),
      onClick: () => {
        soGehts.hidden = !soGehts.hidden;
        el.querySelector<HTMLElement>('[data-aktion="so-gehts"]')?.setAttribute("aria-expanded", String(!soGehts.hidden));
      },
    });
    aktionen.push({
      label: nutzt ? t("hinweis.anpassungAktiv") : t("hinweis.anpassungNutzen"),
      onClick: () => {
        setzeUebungsEinst(x.id, { anpassung_nutzen: nutzt ? null : anp.id });
        geaendert();
      },
    });
  }
  aktionen.push(alternative);
  const el = banner({ art: "caution", text, aktionen });
  kompakteAktionen(el);
  const knoepfe = el.querySelectorAll<HTMLElement>(".banner-aktionen .btn");
  if (anp) {
    knoepfe[0]?.setAttribute("data-aktion", "so-gehts");
    knoepfe[0]?.setAttribute("aria-expanded", "false");
    knoepfe[0]?.setAttribute("aria-controls", soGehts.id);
    knoepfe[1]?.setAttribute("data-aktion", "anpassung-nutzen");
    knoepfe[1]?.setAttribute("aria-pressed", String(nutzt));
    el.querySelector(".banner-text")?.append(soGehts);
    if (nutzt) el.querySelector(".banner-text")?.append(h("p", { class: "caption", "data-info": "anpassung-aktiv" }, t("hinweis.anpassungHinweis", { text: anp.text })));
  }
  wurzel.append(el);
  return wurzel;
}
