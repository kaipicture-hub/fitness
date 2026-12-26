// Gruppenmarkierung im aktiven Training (Supersatz/Zirkel aus dem Plan): Wort + Icon, nennt die anderen Übungen der Gruppe.
import { h } from "../../lib/dom.ts";
import { icon } from "../../lib/icons.ts";
import { t } from "../../lib/texte.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import type { WorkoutUebung } from "@fitness/core";

interface Blk { typ: string; gruppe: string }

export function gruppeVon(wu: WorkoutUebung): Blk | null {
  const b = wu["block"] as Blk | undefined;
  return b && (b.typ === "superset" || b.typ === "zirkel") ? b : null;
}
export function gruppenWort(b: Blk): string { return t(b.typ === "zirkel" ? "training.gruppeZirkel" : "training.gruppeSupersatz", { g: b.gruppe }); }

export function gruppenMarke(inh: Inhalt, wu: WorkoutUebung, alle: WorkoutUebung[]): HTMLElement | null {
  const b = gruppeVon(wu);
  if (!b) return null;
  const andere = alle.filter((q) => q["id"] !== wu["id"] && gruppeVon(q)?.gruppe === b.gruppe).map((q) => inh.byId.get(q["uebung_id"])).filter(Boolean).map((x) => x!.kurzname || x!.name);
  return h("p", { class: "tr-gruppe", "data-gruppe": b.gruppe }, h("span", { class: "gruppe-marke" }, icon("tausch", 14), gruppenWort(b)), andere.length ? h("span", { class: "caption" }, t("training.gruppeMit", { namen: andere.join(", ") })) : null);
}
