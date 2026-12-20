// Profil → Beschwerden verwalten: ansehen, ändern, neu bewerten, löschen, hinzufügen (WP10b). Der Erfassen-Ablauf ist derselbe wie im Onboarding.
import { h } from "../../lib/dom.ts";
import { fehlerBlock } from "../../components/fehler.ts";
import { ersetzeKinder } from "./auswahl.ts";
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { sage } from "../../lib/announce.ts";
import { ladeInhalt, type Inhalt } from "../../lib/inhalt.ts";
import { banner } from "../../components/banner.ts";
import { button } from "../../components/button.ts";
import { toast } from "../../components/toast.ts";
import { beschwerdeErfassen } from "./erfassen.ts";
import {
  antwortenOhneMarker, bestaetigeStopp, hinweiseFuer, loescheBeschwerde, profilZeilen, unklarAusProfil, versionText, aufgeloest, entwurfAusZeile, type ProfilZeile,
} from "./logik.ts";

const seitenText = (s: string): string => (s === "links" || s === "rechts" || s === "beide" ? t(`beschw.seite.${s}` as never) : "");

/** Fragen einer Zeile, die mit „Weiß ich nicht“ beantwortet sind (eigene Option oder Marker) – als Klartext. */
function unklarFragen(inh: Inhalt, z: ProfilZeile): string[] {
  const c = inh.db?.cond.get(z.condition_id);
  if (!c) return [];
  const marker = unklarAusProfil(z.antworten);
  const ant = antwortenOhneMarker(z.antworten);
  return c.rueckfragen.filter((f) => marker.has(f.id) || f.optionen.some((o) => o.unklar === true && ant[f.id] === o.id)).map((f) => f.frage);
}

function zeileKarte(inh: Inhalt, z: ProfilZeile, aktion: (art: "aendern" | "neu-bewerten", z: ProfilZeile) => void, neuZeichnen: () => void): HTMLElement {
  const c = inh.db?.cond.get(z.condition_id);
  const kopf = h("div", { class: "bz-kopf" }, h("h3", { class: "bz-name" }, c?.name_kurz ?? c?.name ?? z.condition_id), c && c.seitenbezogen ? h("span", { class: "bz-seite" }, seitenText(z.seite) || t("beschw.seite.beide")) : null);
  const karte = h("article", { class: "karte bz", "data-cond": z.condition_id, "data-id": z.id }, kopf);
  if (!c) {
    karte.append(banner({ art: "caution", text: t("liste.unbekannteBeschwerde") }));
  } else {
    const u = unklarFragen(inh, z);
    if (u.length) karte.append(h("p", { class: "caption bz-unklar" }, t("beschw.verwalten.unklar", { fragen: u.join(" · ") })));
    if (z.content_version && z.content_version !== versionText(inh)) karte.append(h("p", { class: "caption bz-alt" }, t("beschw.verwalten.inhaltNeu")));
    // Stopp-Hinweise: bis zur Bestätigung deutlich sichtbar (F2)
    const e = entwurfAusZeile(z);
    for (const x of hinweiseFuer(c, aufgeloest(inh, c, e)).filter((y) => y.stufe === "stopp")) {
      const an = !!z.stopp_bestaetigt?.[x.id];
      const b = banner({ art: "danger", titel: t("beschw.stopp.wort"), text: x.text });
      b.dataset["stufe"] = "stopp";
      const k = h("button", { type: "button", class: "chip erf-bestaetigen", "aria-pressed": String(an), "data-stopp": x.id }, an ? t("beschw.stopp.bestaetigt") : t("beschw.stopp.bestaetigen"));
      k.addEventListener("click", () => {
        if (!an) bestaetigeStopp(z.id, x.id);
        neuZeichnen();
      });
      b.querySelector(".banner-text")?.append(h("div", { class: "banner-aktionen" }, k));
      karte.append(b);
    }
  }
  const knoepfe = h("div", { class: "bz-knoepfe" });
  const loeschen = (): void => {
    const frage = h(
      "div",
      { class: "bz-bestaetigung", role: "group", "aria-label": t("beschw.verwalten.loeschenFrage") },
      h("p", {}, t("beschw.verwalten.loeschenFrage")),
      h("div", { class: "reihe" }, button({ label: t("beschw.verwalten.loeschen"), art: "primaer", onClick: () => { loescheBeschwerde(z.id); toast({ text: t("beschw.verwalten.geloescht") }); neuZeichnen(); } }), button({ label: t("beschw.abbrechen"), art: "sekundaer", onClick: neuZeichnen })),
    );
    knoepfe.replaceWith(frage);
    frage.querySelector<HTMLElement>(".btn-sekundaer")?.focus();
  };
  if (c) {
    knoepfe.append(
      button({ label: t("beschw.verwalten.aendern"), art: "sekundaer", onClick: () => aktion("aendern", z) }),
      button({ label: t("beschw.verwalten.neuBewerten"), art: "sekundaer", onClick: () => aktion("neu-bewerten", z) }),
    );
  } else {
    knoepfe.append(button({ label: t("beschw.verwalten.neuErfassen"), art: "primaer", onClick: () => aktion("neu-bewerten", z) }));
  }
  knoepfe.append(button({ label: t("beschw.verwalten.loeschen"), art: "ghost", onClick: loeschen }));
  karte.append(knoepfe);
  return karte;
}

export function seiteBeschwerden(): HTMLElement {
  const wurzel = h("div", { class: "seite seite-beschwerden", "data-seite": "beschwerden" });
  wurzel.append(h("p", { class: "caption", role: "status" }, t("liste.laedt")));
  ladeInhalt().then(
    (inh) => {
      let modus: { art: "neu" | "aendern" | "neu-bewerten"; z?: ProfilZeile } | null = null;
      const zeichne = (): void => {
        if (modus) {
          const m = modus;
          ersetzeKinder(wurzel, 
            beschwerdeErfassen({
              inh,
              zeile: m.z,
              modus: m.art === "neu" ? undefined : m.art,
              beiFertig: () => {
                modus = null;
                toast({ text: t("beschw.verwalten.gespeichert") });
                sage(t("beschw.verwalten.gespeichert"));
                zeichne();
              },
              beiAbbruch: () => {
                modus = null;
                zeichne();
              },
            }),
          );
          return;
        }
        const zeilen = profilZeilen().filter((z) => z.aktiv !== false);
        const haftung = (inh.db?.quelle as unknown as { texte?: { physio_hinweis?: string } } | undefined)?.texte?.physio_hinweis;
        const liste = h("div", { class: "bz-liste" }, ...zeilen.map((z) => zeileKarte(inh, z, (art, zz) => { modus = { art, z: zz }; zeichne(); }, zeichne)));
        ersetzeKinder(wurzel, 
          h("p", { class: "caption" }, t("beschw.verwalten.einleitung")),
          zeilen.length === 0 ? h("p", { class: "bz-leer", "data-info": "keine" }, t("beschw.verwalten.keine")) : liste,
          button({ label: t("beschw.verwalten.hinzufuegen"), art: "primaer", voll: true, onClick: () => { modus = { art: "neu" }; zeichne(); } }),
          haftung ? h("p", { class: "caption erf-haftung" }, haftung) : null,
          button({ label: t("beschw.verwalten.zurProfil"), art: "ghost", onClick: () => navigiere("/profil") }),
        );
        wurzel.querySelector<HTMLElement>(".bz-name, .bz-leer")?.setAttribute("tabindex", "-1");
      };
      zeichne();
      wurzel.setAttribute("data-bereit", "1");
    },
    (err: unknown) => {
      ersetzeKinder(wurzel, fehlerBlock(err));
      wurzel.setAttribute("data-bereit", "fehler");
    },
  );
  return wurzel;
}
