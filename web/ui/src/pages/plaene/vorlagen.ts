// Vorlagen: Liste (/plaene/vorlagen) und Vorschau mit „Als Plan übernehmen“ (/plaene/vorlage/:vid).
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import { beschwerdenSicht } from "../../lib/app.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { button } from "../../components/button.ts";
import { banner } from "../../components/banner.ts";
import { einstellung, setzeEinstellung } from "../profil/einstellungen.ts";
import { toast } from "../../components/toast.ts";
import { aktiviere, aktiverPlanId, bewerte, ladeVorlagen, uebernehmeVorlage, zielText, type Vorlage } from "./logik.ts";
import { badgesVon, gruppenMarke, zaehle, zurueck } from "./anzeige.ts";
import { plaeneSeite } from "./seite.ts";
import type { PlanEintrag } from "@fitness/core";

const ORT: Record<string, TextKey> = { zuhause: "plaene.ortZuhause", gym: "plaene.ortGym", unterwegs: "plaene.ortUnterwegs" };
const LEVEL: Record<string, TextKey> = { anfaenger: "plaene.levelAnfaenger", fortgeschritten: "plaene.levelFortgeschritten", profi: "plaene.levelProfi" };

export const alleEintraege = (v: Vorlage): Pick<PlanEintrag, "uebung_id">[] => v.einheiten.flatMap((e) => e.eintraege.map((en) => ({ uebung_id: en.uebung_id })));

export function seiteVorlagen(): HTMLElement {
  return plaeneSeite("vorlagen", async (wurzel, inh) => {
    const vorl = await ladeVorlagen();
    const sicht = beschwerdenSicht(inh);
    const liste = h("ul", { class: "vorlagen-liste", "aria-label": t("plaene.vorlagen") });
    for (const v of vorl) {
      const z = zaehle(bewerte(inh, sicht, alleEintraege(v), false));
      liste.append(h("li", {}, h("a", { class: "karte vorlage-karte", href: `#/plaene/vorlage/${encodeURIComponent(v.id)}`, "data-vorlage": v.id },
        h("h2", { class: "vorlage-name" }, v.name),
        h("p", { class: "vorlage-kurz" }, v.kurz),
        h("p", { class: "caption" }, [t(ORT[v.ort]!), t(LEVEL[v.level] ?? "plaene.levelAnfaenger"), t("plaene.tageMin", { tage: v.tage_pro_woche, min: v.minuten })].join(" · ")),
        h("div", { class: "reihe" }, ...badgesVon(z, sicht.aktiv)))));
    }
    wurzel.replaceChildren(zurueck("/plaene", t("plaene.zurPlaenen")), h("p", { class: "caption" }, t("plaene.vorlagenInfo")), liste);
  });
}

export function seiteVorlage(params: Record<string, string>): HTMLElement {
  return plaeneSeite("vorlage", async (wurzel, inh) => {
    const v = (await ladeVorlagen()).find((q) => q.id === params["vid"]);
    if (!v) { wurzel.replaceChildren(zurueck("/plaene/vorlagen", t("plaene.zuVorlagen")), h("p", { role: "alert" }, t("plaene.vorlageNichtGefunden"))); return; }
    wurzel.replaceChildren(...baueVorschau(inh, v));
  });
}

function baueVorschau(inh: Inhalt, v: Vorlage): HTMLElement[] {
  const sicht = beschwerdenSicht(inh);
  const infos = bewerte(inh, sicht, alleEintraege(v), false);
  const z = zaehle(infos);
  const kopf = h("section", { class: "karte plan-kopf" },
    h("h2", { class: "plan-name" }, v.name),
    h("p", {}, v.beschreibung),
    h("p", { class: "caption" }, [t(ORT[v.ort]!), t(LEVEL[v.level] ?? "plaene.levelAnfaenger"), t("plaene.tageMin", { tage: v.tage_pro_woche, min: v.minuten })].join(" · ")),
    v.equipment.length ? h("p", { class: "caption" }, t("plaene.braucht", { geraete: v.equipment.map((id) => inh.eqById.get(id)?.kurzname ?? inh.eqById.get(id)?.name ?? id).join(", ") })) : h("p", { class: "caption" }, t("plaene.keinGeraet")),
    h("div", { class: "reihe" }, ...badgesVon(z, sicht.aktiv)));
  if (z.fehlt > 0) kopf.append(h("p", { class: "caption" }, t("plaene.fehltHinweis")));
  // UX Nr. 6: Vorlage mit „nicht empfohlenen“ Übungen nie ohne Warnung übernehmen
  if (sicht.aktiv && z.nicht > 0) { const w = banner({ art: "danger", text: t("plaene.vorlageNichtEmpfohlen", { n: z.nicht }) }); w.setAttribute("data-info", "vorlage-warnung"); kopf.append(w); }
  const uebernehmen = button({ label: t("plaene.uebernehmen"), art: "primaer", voll: true, icon: "plus", onClick: () => {
    const erster = aktiverPlanId() === null;
    const id = uebernehmeVorlage(v, inh, false);
    if (erster) aktiviere(id);
    toast({ text: t(erster ? "plaene.uebernommenAktiv" : "plaene.uebernommen", { name: v.name }) });
    if (erster && v.tage_pro_woche >= 1 && v.tage_pro_woche <= 7 && einstellung<number>("wochenziel") !== v.tage_pro_woche) { setzeEinstellung("wochenziel", v.tage_pro_woche); toast({ text: t("einst.training.wochenzielVorlage", { n: v.tage_pro_woche }) }); }
    navigiere(`/plaene/${encodeURIComponent(id)}`);
  } });
  uebernehmen.setAttribute("data-aktion", "vorlage-uebernehmen");
  const einh = v.einheiten.map((ein) => h("section", { class: "karte abschnitt", "data-einheit": ein.name },
    h("h3", { class: "vorlage-einheit" }, ein.name),
    h("ul", { class: "vorschau-liste" }, ...ein.eintraege.map((en) => {
      const x = inh.byId.get(en.uebung_id);
      return h("li", {}, h("span", { class: "vorschau-name" }, x?.kurzname || x?.name || en.uebung_id), h("span", { class: "caption" }, zielText({ saetze: en.saetze, wdh_min: en.wdh_min, wdh_max: en.wdh_max, zeit_s: en.zeit_s, distanz_m: en.distanz_m })),
        gruppenMarke({ block: en.block }));
    }))));
  return [zurueck("/plaene/vorlagen", t("plaene.zuVorlagen")), kopf, uebernehmen, h("p", { class: "caption" }, t("plaene.vorlageHinweis")), ...einh];
}
void icon;
