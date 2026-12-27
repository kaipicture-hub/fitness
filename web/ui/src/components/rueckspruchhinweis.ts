// Hinweis nach einem Rücksprung auf eine Server-Sicherung (Panel, Web und Android gleich): bleibt sichtbar, bis „Verstanden“.
// Der Sync-Client hat den vorherigen Stand dieses Geräts vorher als lokale Sicherung abgelegt; „Vorherigen Stand speichern“
// lädt sie als Datei herunter (Format wie „Daten exportieren“, also auch importierbar).
import { h } from "../lib/dom.ts";
import { t } from "../lib/texte.ts";
import { appStore } from "../lib/app.ts";
import { beiSyncKlient, syncKlient } from "../lib/sync.ts";
import { ladeJsonHerunter } from "../lib/exportdatei.ts";
import { dateinameExport } from "../pages/einstellungen/logik.ts";
import { banner } from "./banner.ts";
import { toast } from "./toast.ts";

async function speichereVorherigenStand(name: string): Promise<void> {
  const inhalt = await appStore().lokaleSicherungLesen(name).catch(() => undefined);
  if (!inhalt) { toast({ text: t("rueckspruch.fehlt") }); return; }
  ladeJsonHerunter(t("rueckspruch.dateiname", { datum: dateinameExport() }), inhalt);
  toast({ text: t("rueckspruch.gespeichert") });
}

export function rueckspruchHinweis(): HTMLElement {
  const wurzel = h("div", { class: "rueckspruch-hinweis", "data-rueckspruch": "nein", hidden: true });
  let abbestellen: (() => void) | null = null;
  let zuletzt = "";
  const zeichne = (): void => {
    const k = syncKlient();
    const r = k?.getStatus().rueckspruch ?? null;
    const schluessel = r ? `${r.am}|${r.sicherung ?? ""}` : "";
    if (schluessel === zuletzt) return; // Statusmeldungen kommen oft; nur bei Änderung neu aufbauen (Fokus bleibt)
    zuletzt = schluessel;
    if (!k || !r) { wurzel.hidden = true; wurzel.setAttribute("data-rueckspruch", "nein"); wurzel.replaceChildren(); return; }
    const stand = r.standS !== null ? new Date(r.standS * 1000).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }) : null;
    const text = `${stand ? t("rueckspruch.text", { zeit: stand }) : t("rueckspruch.textOhneZeit")} ${r.sicherung ? t("rueckspruch.gesichert") : t("rueckspruch.nichtsGesichert")}`;
    const sicherung = r.sicherung;
    const b = banner({
      art: "caution", titel: t("rueckspruch.titel"), text,
      aktionen: [
        ...(sicherung ? [{ label: t("rueckspruch.speichern"), onClick: () => { void speichereVorherigenStand(sicherung); } }] : []),
        { label: t("rueckspruch.ok"), onClick: () => { void k.quittiereRueckspruch(); } },
      ],
    });
    b.setAttribute("role", "alert");
    wurzel.setAttribute("data-rueckspruch", "ja");
    wurzel.hidden = false;
    wurzel.replaceChildren(b);
  };
  const verbinde = (): void => {
    abbestellen?.();
    const k = syncKlient();
    abbestellen = k ? k.abonniereStatus(zeichne) : null;
    // Hinweis aus einem früheren Start: Zustand laden (getStatus kennt ihn erst danach)
    if (k) void k.rueckspruch().then(zeichne, () => undefined);
    zeichne();
  };
  beiSyncKlient(verbinde);
  verbinde();
  return wurzel;
}
