// Nur Android-Hülle (WP11): Zugang zu Home Assistant (Login, Add-on, Direktport), App-Sperre, Berechtigungen.
import type { Huelle } from "@fitness/platform";
import { detectPlatform } from "@fitness/platform";
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { button } from "../../components/button.ts";
import { toast } from "../../components/toast.ts";
import { aktualisiereSync } from "../../lib/huelle.ts";

const feld = (id: string, label: string, typ: "text" | "url" | "password"): { zeile: HTMLElement; eingabe: HTMLInputElement } => {
  const eingabe = h("input", { type: typ, class: "feld-text", id, maxlength: 4096, autocomplete: "off", spellcheck: "false", autocapitalize: "off" });
  return { zeile: h("div", {}, h("label", { for: id }, label), eingabe), eingabe };
};

/** Fehlertexte der Hülle sind für die Anzeige gedacht (ohne Geheimnisse). */
const versuche = (p: () => Promise<unknown>): void => void p().catch((e: unknown) => toast({ text: e instanceof Error ? e.message : t("einst.ha.fehler") }));

export function huellenKarte(karte: (id: string, titel: string, ...kinder: (Node | null)[]) => HTMLElement): HTMLElement | null {
  const huelle = detectPlatform().huelle;
  if (!huelle) return null;
  const koerper = h("div", { class: "einst-ha" });
  const wurzel = karte("ha", t("einst.ha.titel"), koerper);

  const zeichne = async (hu: Huelle): Promise<void> => {
    const [s, info, sperre] = await Promise.all([hu.ha.status(), hu.info(), hu.sperre.status()]);
    const teile: Node[] = [];
    const neu = (): void => versuche(async () => { await aktualisiereSync(hu); await zeichne(hu); });

    if (s.angemeldet) {
      teile.push(h("p", {}, t("einst.ha.angemeldet", { url: s.haUrl ?? "" })));
      if (s.slug === null) {
        teile.push(button({ label: t("einst.ha.addonSuchen"), art: "primaer", onClick: () => versuche(async () => {
          const [erster] = await hu.ha.slugs();
          if (erster === undefined) { toast({ text: t("einst.ha.addonFehlt") }); return; }
          await hu.ha.setzeSlug(erster);
          neu();
        }) }));
      }
      teile.push(button({ label: t("einst.ha.abmelden"), art: "sekundaer", onClick: () => versuche(async () => { await hu.ha.abmelden(); neu(); }) }));
    } else {
      const adresse = feld("einst-ha-url", t("einst.ha.adresse"), "url");
      const token = feld("einst-ha-token", t("einst.ha.token"), "password");
      teile.push(
        adresse.zeile,
        button({ label: t("einst.ha.anmelden"), art: "primaer", onClick: () => versuche(() => hu.ha.loginStart(adresse.eingabe.value)) }),
        h("details", {}, h("summary", {}, t("einst.ha.tokenTitel")), token.zeile,
          button({ label: t("einst.ha.tokenAnmelden"), art: "sekundaer", onClick: () => versuche(async () => { await hu.ha.loginToken(adresse.eingabe.value, token.eingabe.value.trim()); token.eingabe.value = ""; neu(); }) })),
      );
    }

    const basis = feld("einst-ha-direkt", t("einst.ha.direktAdresse"), "url");
    const schluessel = feld("einst-ha-schluessel", t("einst.ha.direktSchluessel"), "password");
    teile.push(h("details", {}, h("summary", {}, t("einst.ha.direktTitel")),
      ...(s.direkt
        ? [h("p", {}, s.direktBasis ?? ""), button({ label: t("einst.ha.direktEntfernen"), art: "sekundaer", onClick: () => versuche(async () => { await hu.ha.direktEntfernen(); neu(); }) })]
        : [basis.zeile, schluessel.zeile, button({ label: t("einst.ha.direktSpeichern"), art: "sekundaer", onClick: () => versuche(async () => { await hu.ha.direktSetzen(basis.eingabe.value, schluessel.eingabe.value.trim()); neu(); }) })])));

    teile.push(button({ label: sperre.aktiv ? t("einst.ha.sperreAus") : t("einst.ha.sperreAn"), art: "sekundaer", onClick: () => versuche(async () => { await hu.sperre.setze(!sperre.aktiv); await zeichne(hu); }) }));
    if (!info.benachrichtigungen) teile.push(button({ label: t("einst.ha.benachrichtigungen"), art: "sekundaer", onClick: () => versuche(async () => { await hu.benachrichtigungen(); await zeichne(hu); }) }));
    if (!info.exaktAlarm) teile.push(button({ label: t("einst.ha.exaktAlarm"), art: "sekundaer", onClick: () => versuche(() => hu.exaktAlarmEinstellung()) }));
    koerper.replaceChildren(...teile);
  };

  const abbestellen = huelle.beiEreignis("ha.login", (e) => {
    if (!wurzel.isConnected) { abbestellen(); return; }
    if (!e.ok) toast({ text: e.fehler ?? t("einst.ha.fehler") });
    versuche(() => zeichne(huelle));
  });
  versuche(() => zeichne(huelle));
  return wurzel;
}
