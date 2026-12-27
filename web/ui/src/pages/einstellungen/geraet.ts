// Web/HA-Panel (nicht Android): Sicherungen und Geräte des Add-ons (nur Besitzer, die API prüft) und „Daten in diesem Browser löschen“.
import { sync } from "@fitness/core";
import { detectPlatform } from "@fitness/platform";
import { h } from "../../lib/dom.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import { syncKlient } from "../../lib/sync.ts";
import { eigeneGeraetId, imAddon } from "../../lib/websync.ts";
import { merkeLoeschung } from "../../lib/loeschen.ts";
import { ladeExportHerunter } from "../../lib/exportdatei.ts";
import { button, setzeDeaktiviert } from "../../components/button.ts";
import { banner } from "../../components/banner.ts";
import { toast } from "../../components/toast.ts";
import { oeffneSheet, type SheetHandle } from "../../components/sheet.ts";

interface Sicherung { name: string; grund: string; groesse: number; zeit_s: number }
interface Geraet { id: string; name: string | null; plattform: string | null; app_version: string | null; zuletzt_sync_am: number | null }

class ApiFehler extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

/** Ingress relativ zur Seite; die Anmeldung trägt die HA-Sitzung. Status 0 = keine Verbindung. */
async function api<T>(methode: "GET" | "POST" | "DELETE", pfad: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(sync.ingressBasisAus(location.href) + pfad, {
      method: methode, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20_000),
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiFehler(0);
  }
  if (!r.ok) throw new ApiFehler(r.status);
  return (await r.json()) as T;
}

const fehlerText = (e: unknown): string => {
  const status = e instanceof ApiFehler ? e.status : -1;
  return t(status === 403 || status === 401 ? "einst.geraet.nurBesitzer" : status === 0 ? "einst.geraet.offline" : "einst.geraet.fehler");
};
const zeitText = (ms: number): string => new Date(ms).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
const groesseText = (b: number): string => (b >= 1048576 ? `${(b / 1048576).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const aktion = (el: HTMLElement, name: string): HTMLElement => { (el.querySelector("button") ?? el).setAttribute("data-aktion", name); return el; };

/** Aufklappbare Liste, die bei jedem Öffnen frisch lädt; Fehler (z. B. 403) stehen als Hinweis an ihrer Stelle. */
function klappliste<T>(o: { id: string; titel: string; lade: () => Promise<T[]>; zeile: (e: T, neu: () => void) => HTMLElement; leer: string; kopf?: (neu: () => void) => Node }): HTMLElement {
  const inhalt = h("div", { class: "einst-sync", "aria-live": "polite" });
  const d = h("details", { class: "einst-details", "data-liste": o.id }, h("summary", {}, o.titel), inhalt);
  let lauf = 0;
  const neu = (): void => {
    const mein = ++lauf;
    void o.lade().then(
      (liste) => {
        if (mein !== lauf) return;
        inhalt.replaceChildren(...(o.kopf ? [o.kopf(neu)] : []), liste.length ? h("ul", { class: "einst-liste" }, ...liste.map((e) => o.zeile(e, neu))) : h("p", { class: "caption" }, o.leer));
      },
      (e: unknown) => { if (mein === lauf) inhalt.replaceChildren(banner({ art: "caution", text: fehlerText(e) })); },
    );
  };
  d.addEventListener("toggle", () => { if (d.open) { inhalt.replaceChildren(h("p", { class: "caption" }, t("liste.laedt"))); neu(); } });
  return d;
}

/** Bestätigung; mit `haken` bleibt der Ja-Knopf gesperrt, bis das Häkchen sitzt. */
function frage(o: { titel: string; inhalt: Node[]; ja: string; haken?: string; aktion: string; beiJa: () => void }): SheetHandle {
  let sh: SheetHandle | null = null;
  const ja = h("button", { type: "button", class: "btn btn-primaer btn-voll", "data-aktion": o.aktion }, o.ja);
  const teile: Node[] = [...o.inhalt];
  if (o.haken) {
    const box = h("input", { type: "checkbox", class: "einst-haken" }) as HTMLInputElement;
    setzeDeaktiviert(ja, true);
    box.addEventListener("change", () => setzeDeaktiviert(ja, !box.checked));
    teile.push(h("label", { class: "einst-haken-zeile" }, box, h("span", {}, o.haken)));
  }
  ja.addEventListener("click", () => {
    if (ja.getAttribute("aria-disabled") === "true") return;
    sh?.schliessen();
    o.beiJa();
  });
  teile.push(ja, button({ label: t("aktion.abbrechen"), art: "sekundaer", voll: true, onClick: () => sh?.schliessen() }));
  sh = oeffneSheet({ titel: o.titel, inhalt: [h("div", { class: "einst-gate" }, ...teile)] });
  return sh;
}

// ------------------------------------------------------------------ Sicherungen
function sicherungen(): HTMLElement {
  return klappliste<Sicherung>({
    id: "sicherungen", titel: t("einst.geraet.sicherungen"), leer: t("einst.geraet.keineSicherung"),
    lade: async () => (await api<{ sicherungen: Sicherung[] }>("GET", "/api/v1/backups")).sicherungen,
    kopf: (neu) => aktion(button({ label: t("einst.geraet.jetztSichern"), art: "sekundaer", onClick: () => {
      void api("POST", "/api/v1/backups").then(() => { toast({ text: t("einst.geraet.gesichert") }); neu(); }, (e: unknown) => toast({ text: fehlerText(e) }));
    } }), "sichern"),
    zeile: (s, neu) => {
      const zeit = zeitText(s.zeit_s * 1000);
      return h("li", { class: "einst-zeile", "data-sicherung": s.name },
        h("div", {}, h("b", {}, zeit), h("p", { class: "caption" }, `${t(`einst.geraet.grund.${s.grund}` as TextKey)} · ${groesseText(s.groesse)}`)),
        aktion(button({ label: t("einst.geraet.wiederherstellen"), art: "sekundaer", ariaLabel: t("einst.geraet.wiederherstellenVom", { zeit }), onClick: () => {
          frage({
            titel: t("einst.geraet.restoreTitel"), ja: t("einst.geraet.restoreJa"), haken: t("einst.geraet.verstanden"), aktion: "restore-ja",
            inhalt: [h("p", {}, t("einst.geraet.restoreText", { zeit })), banner({ art: "caution", text: t("einst.geraet.restoreReset") })],
            beiJa: () => {
              // Echter Rücksprung: alle Geräte (auch dieser Browser beim folgenden Abgleich) verwerfen ihren Stand
              void api("POST", "/api/v1/backups/restore", { name: s.name, modus: "rueckspruch" }).then(
                () => { toast({ text: t("einst.geraet.restoreFertig") }); neu(); void syncKlient()?.sync(); },
                (e: unknown) => toast({ text: fehlerText(e) }),
              );
            },
          });
        } }), "wiederherstellen"));
    },
  });
}

// ------------------------------------------------------------------ Geräte
function geraete(): HTMLElement {
  return klappliste<Geraet>({
    id: "geraete", titel: t("einst.geraet.geraete"), leer: t("einst.geraet.keineGeraete"),
    lade: async () => (await api<{ geraete: Geraet[] }>("GET", "/api/v1/devices")).geraete,
    zeile: (g, neu) => {
      const eigen = g.id === eigeneGeraetId();
      const name = g.name || g.id;
      // Mehrere Browser heißen gleich: Kennung (Ende der Geräte-ID) und letzter Abgleich unterscheiden sie
      const info = [
        g.plattform === "android" ? t("einst.geraet.android") : t("einst.geraet.browser"),
        g.zuletzt_sync_am ? t("einst.geraet.zuletzt", { zeit: zeitText(g.zuletzt_sync_am) }) : null,
        t("einst.geraet.kennung", { id: g.id.slice(-4) }),
      ].filter(Boolean).join(" · ");
      return h("li", { class: "einst-zeile", "data-geraet": g.id },
        h("div", {}, h("b", {}, name), eigen ? h("span", { class: "caption" }, ` · ${t("einst.geraet.dieses")}`) : null, h("p", { class: "caption" }, info)),
        eigen ? null : aktion(button({ label: t("einst.geraet.entfernen"), art: "sekundaer", ariaLabel: t("einst.geraet.entfernenName", { name, id: g.id.slice(-4) }), onClick: () => {
          frage({
            titel: t("einst.geraet.entfernenTitel", { name }), ja: t("einst.geraet.entfernen"), aktion: "entfernen-ja",
            inhalt: [h("p", {}, t("einst.geraet.entfernenText"))],
            beiJa: () => {
              void api("DELETE", `/api/v1/devices/${encodeURIComponent(g.id)}`).then(
                () => { toast({ text: t("einst.geraet.entfernt") }); neu(); },
                (e: unknown) => { toast({ text: fehlerText(e) }); neu(); },
              );
            },
          });
        } }), "entfernen"));
    },
  });
}

// ------------------------------------------------------------------ Lokale Daten löschen
function loescheUndStarteNeu(): void {
  syncKlient()?.stoppeAutomatik();
  if (!merkeLoeschung()) { toast({ text: t("einst.geraet.loeschenFehler") }); return; }
  history.replaceState(null, "", "#/");
  location.reload();
}

function frageLoeschen(): void {
  const k = syncKlient();
  const s = k?.getStatus();
  const inhalt: Node[] = [];
  let riskant = true;
  let sh: SheetHandle | null = null;
  if (!k || !s) {
    inhalt.push(banner({ art: "danger", titel: t("einst.geraet.achtung"), text: t("einst.geraet.ohneSync") }),
      button({ label: t("einst.daten.export"), art: "sekundaer", voll: true, onClick: () => { toast({ text: t("einst.daten.exportFertig", { n: ladeExportHerunter() }) }); } }));
  } else {
    riskant = s.ausstehend > 0 || s.abgelehnt > 0;
    inhalt.push(h("p", {}, t("einst.geraet.loeschenText")));
    if (s.ausstehend > 0) {
      inhalt.push(banner({ art: "danger", titel: t("einst.geraet.achtung"), text: t("einst.geraet.ungesendet", { n: s.ausstehend }) }),
        aktion(button({ label: t("einst.geraet.erstSync"), art: "primaer", voll: true, onClick: () => {
          void k.sync().then((r) => {
            if (!sh?.element.isConnected) return;
            toast({ text: r.ok ? t("einst.sync.fertig") : t("einst.sync.fertigFehler") });
            sh.schliessen();
            frageLoeschen(); // neu bewerten
          });
        } }), "erst-sync"));
    } else if (s.fehler) inhalt.push(banner({ art: "caution", text: t("einst.geraet.nichtErreichbar") }));
    if (s.abgelehnt > 0) inhalt.push(banner({ art: "caution", text: t("einst.geraet.abgelehnt", { n: s.abgelehnt }) }));
  }
  sh = frage({
    titel: t("einst.geraet.loeschenTitel"), inhalt, ja: t("einst.geraet.loeschenJa"), aktion: "loeschen-ja",
    ...(riskant ? { haken: t("einst.geraet.loeschenHaken") } : {}), beiJa: loescheUndStarteNeu,
  });
}

export function geraetKarte(karte: (id: string, titel: string, ...kinder: (Node | null)[]) => HTMLElement): HTMLElement | null {
  if (detectPlatform().huelle) return null; // Android: eigene Karte „Verbindung und Gerät“ (haZugang.ts)
  const panel = imAddon();
  return karte("geraet", t("einst.geraet.titel"),
    panel ? sicherungen() : null,
    panel ? geraete() : null,
    h("p", { class: "caption" }, t(panel ? "einst.geraet.browserText" : "einst.geraet.browserTextOhne")),
    aktion(button({ label: t("einst.geraet.loeschen"), art: "sekundaer", onClick: frageLoeschen }), "daten-loeschen"));
}
