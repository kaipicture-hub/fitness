// Körperkarte zum Antippen (A4.3 / F2): Muskel antippen → Bereich → Beschwerde. Die Karte ist nur Zeiger-Bedienung; die Liste der
// Bereiche darunter ist der gleichwertige Weg für Tastatur und Screenreader. Medizinische Zuordnung (Muskel → Bereich) kommt aus dem Inhalt.
import { h } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { parseKartenSvg } from "../../components/muskelkarte.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { regionenFuerMuskel, regionenOhneKarte, type Db } from "./logik.ts";

/** Bereiche, die der Nutzer wählen kann: alle mit mindestens einer Beschwerde, in Datenreihenfolge. */
export function waehlbareRegionen(db: Db): { id: string; name: string }[] {
  return db.quelle.regionen.filter((r) => db.quelle.conditions.some((c) => c.region?.includes(r.id))).map((r) => ({ id: r.id, name: r.name }));
}

export interface KoerperkarteOptionen {
  inh: Inhalt;
  /** Muskel angetippt (Karte) */
  onMuskel: (muskelId: string) => void;
  /** Bereich gewählt (Liste) */
  onRegion: (regionId: string) => void;
}

export function koerperkarte(o: KoerperkarteOptionen): HTMLElement {
  const db = o.inh.db;
  const wurzel = h("section", { class: "kk", "aria-labelledby": "kk-titel" });
  if (!db) return wurzel;
  const antippbar = new Set<string>();
  for (const r of db.quelle.regionen) for (const m of r.koerperkarte ?? []) antippbar.add(m);

  const svg = parseKartenSvg(o.inh.basis.muskelKarteSvg);
  svg.setAttribute("class", "kk-svg");
  svg.setAttribute("aria-hidden", "true");
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  let gewaehlt: string | null = null;
  svg.querySelectorAll<SVGElement>("[data-m]").forEach((p) => {
    const id = p.getAttribute("data-m") ?? "";
    if (antippbar.has(id)) p.classList.add("kk-an");
  });
  svg.addEventListener("click", (e) => {
    const p = (e.target as Element).closest<SVGElement>("[data-m].kk-an");
    if (!p) return;
    const id = p.getAttribute("data-m") ?? "";
    gewaehlt = id;
    svg.querySelectorAll("[data-m]").forEach((q) => q.classList.toggle("kk-gewaehlt", q.getAttribute("data-m") === gewaehlt));
    o.onMuskel(id);
  });

  const regionen = waehlbareRegionen(db);
  const liste = h("ul", { class: "kk-liste" });
  for (const r of regionen) {
    const b = h("button", { type: "button", class: "kk-bereich", "data-region": r.id }, r.name);
    b.addEventListener("click", () => o.onRegion(r.id));
    liste.append(h("li", {}, b));
  }
  const ohne = regionenOhneKarte(db).map((r) => r.name);
  wurzel.append(
    h("h3", { id: "kk-titel" }, t("beschw.karte.titel")),
    h("p", { class: "caption" }, t("beschw.karte.hinweis")),
    h("div", { class: "kk-bild" }, svg, h("div", { class: "muskel-seiten", "aria-hidden": "true" }, h("span", {}, t("muskel.vorne")), h("span", {}, t("muskel.hinten")))),
    h("h3", {}, t("beschw.karte.liste")),
    h("p", { class: "caption" }, ohne.length ? t("beschw.karte.ohneKarte", { bereiche: ohne.join(", ") }) : ""),
    liste,
  );
  return wurzel;
}

/** Bereiche, die zu einem angetippten Muskel gehören. */
export const regionenZuMuskel = (db: Db, muskelId: string): { id: string; name: string }[] =>
  regionenFuerMuskel(db, muskelId).filter((r) => db.quelle.conditions.some((c) => c.region?.includes(r.id))).map((r) => ({ id: r.id, name: r.name }));
