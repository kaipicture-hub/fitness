// Gemeinsame Anzeige-Bausteine der Übungsseiten: Status-Badge, Untertitel, Begründungen der Beschwerden.
import { beschwerden } from "@fitness/core";
import { h } from "../../lib/dom.ts";
import { icon, type IconName } from "../../lib/icons.ts";
import { t, type TextKey } from "../../lib/texte.ts";
import type { Sicht, Status } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { muskelnVon } from "./filter.ts";

const STATUS_ICON: Record<Status, IconName | null> = { ok: "haken", vorsicht: "vorsicht", unbewertet: "info", ausblenden: "verboten" };
const STATUS_KLASSE: Record<Status, string> = { ok: "ok", vorsicht: "caution", unbewertet: "caution", ausblenden: "danger" };
const STATUS_TEXT: Record<Status, TextKey> = { ok: "status.ok", vorsicht: "status.vorsicht", unbewertet: "status.unbewertet", ausblenden: "status.ausblenden" };

/** Status als Pille: Icon + Wort (nie nur Farbe). „Passt“ nur, wenn überhaupt Beschwerden geprüft werden. */
export function statusBadge(s: Status, sicht: Sicht): HTMLElement | null {
  if (s === "ok" && !sicht.aktiv) return null;
  const ic = STATUS_ICON[s];
  return h("span", { class: `badge badge-${STATUS_KLASSE[s]}`, "data-status": s }, ic ? icon(ic, 16) : null, t(STATUS_TEXT[s]));
}

export const statusWort = (s: Status): string => t(STATUS_TEXT[s]);
export const kategorieName = (k: string): string => t(`kat.${k}` as TextKey);

const muskelName = (inh: Inhalt, id: string): string => inh.basis.muskelNamen[id]?.kurz ?? inh.basis.muskelNamen[id]?.name ?? id;

/** „Brust, Trizeps · Kurzhanteln, Flachbank“ (höchstens zwei Hauptmuskeln und zwei Geräte). */
export function untertitel(inh: Inhalt, x: UiUebung): string {
  const m = muskelnVon(inh, x).primary.slice(0, 2).map((id) => muskelName(inh, id));
  const eq = x.equipment
    .map((g) => g.find((q) => q) ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .map((id) => inh.eqById.get(id)?.kurzname ?? inh.eqById.get(id)?.name ?? id);
  return [m.join(", ") || kategorieName(x.category), eq.join(", ")].filter(Boolean).join(" · ");
}


/** Gründe einer Bewertung als Text, z. B. „Tiefe Kniebeugung (Knie links)“ – eindeutig, höchstens `max`. */
export function gruende(inh: Inhalt, sicht: Sicht, b: beschwerden.SeitenErgebnis | undefined, max = 3): string[] {
  if (!b) return [];
  const worst = Math.max(-1, ...b.gruende.map((g) => g[3]));
  const aus = new Set<string>();
  for (const [cid, faktor, , rang] of b.gruende) {
    if (rang !== worst || rang < 1) continue;
    const bn = sicht.namen.get(cid) ?? cid;
    aus.add(faktor === "@sperre" ? t("grund.sperre", { beschwerde: bn }) : t("grund.faktor", { faktor: inh.faktoren.get(String(faktor)) ?? String(faktor), beschwerde: bn }));
  }
  return [...aus].slice(0, max);
}

/** Kurzer Grund für die Listenzeile: nur der Faktor („Kniebelastung“) bzw. „gesperrt“. */
export function grundKurz(inh: Inhalt, b: beschwerden.SeitenErgebnis | undefined): string | null {
  if (!b) return null;
  const worst = Math.max(-1, ...b.gruende.map((g) => g[3]));
  const g = b.gruende.find((q) => q[3] === worst && q[3] >= 1);
  if (!g) return null;
  return g[1] === "@sperre" ? t("grund.sperreKurz") : (inh.faktoren.get(String(g[1])) ?? String(g[1]));
}

export function hinweisFaktoren(inh: Inhalt, sicht: Sicht, b: beschwerden.SeitenErgebnis | undefined, max = 3): string[] {
  if (!b) return [];
  const aus = new Set<string>();
  for (const [cid, faktor, , rang] of b.gruende) {
    if (rang !== -1) continue;
    aus.add(t("grund.faktor", { faktor: inh.faktoren.get(String(faktor)) ?? String(faktor), beschwerde: sicht.namen.get(cid) ?? cid }));
  }
  return [...aus].slice(0, max);
}
