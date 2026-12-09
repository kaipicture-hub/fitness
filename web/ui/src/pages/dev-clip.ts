// Entwicklungsseiten für Bühne und Muskelkarte (nur mit Galerie-Build, nie im Release-Bundle). Lesen das Inhaltspaket
// (Standard „content/“ neben der App) und zeigen Liste B, Karte A, Detail für beliebige Übungen.
import { initFitfig, ladeBasisInhalt, ladePose, muskelnVon, setzeInhaltsBasis, type BasisInhalt, type Muskeln, type Pose } from "@fitness/render";
import { h } from "../lib/dom.ts";
import { clipKarteA, clipListeB, uebungsClipDetail } from "../components/clipstage.ts";

interface KatalogEintrag {
  id: string;
  name: string;
  kurzname?: string;
  category?: string;
  equipment?: string[][];
}

let katalog: Promise<Map<string, KatalogEintrag>> | null = null;
async function ladeKatalog(): Promise<Map<string, KatalogEintrag>> {
  katalog ??= fetch("content/katalog.json")
    .then((r) => r.json() as Promise<KatalogEintrag[]>)
    .then((l) => new Map(l.map((e) => [e.id, e])));
  return katalog;
}

async function vorbereiten(ids: string[]): Promise<{ b: BasisInhalt; eintraege: { e: KatalogEintrag; pose: Pose | null; muskeln: Muskeln }[] }> {
  setzeInhaltsBasis("content/");
  const [b, kat] = await Promise.all([ladeBasisInhalt(), ladeKatalog()]);
  initFitfig(b.assets);
  const eintraege = await Promise.all(
    ids.map(async (id) => {
      const e = kat.get(id);
      if (!e) throw new Error(`Übung ${id} nicht im Katalog`);
      return { e, pose: await ladePose(id), muskeln: muskelnVon(b, id) };
    }),
  );
  return { b, eintraege };
}

function seite(art: string, fuelle: (ziel: HTMLElement) => Promise<void>): HTMLElement {
  const ziel = h("div", { class: "seite", "data-seite": art });
  fuelle(ziel)
    .then(() => ziel.setAttribute("data-bereit", "1"))
    .catch((err: unknown) => {
      ziel.replaceChildren(h("p", { role: "alert" }, `Fehler: ${String(err)}`));
      ziel.setAttribute("data-bereit", "fehler");
    });
  return ziel;
}

export function seiteDevClipDetail(params: Record<string, string>): HTMLElement {
  return seite("dev-clip", async (ziel) => {
    const { b, eintraege } = await vorbereiten([params["id"] ?? ""]);
    const x = eintraege[0];
    if (!x) return;
    const anfang = params["v"] ? { art: (params["v"].startsWith("a:") ? "anpassung" : "fehler") as "fehler" | "anpassung", id: params["v"].slice(2) } : null;
    ziel.append(h("h2", {}, x.e.name), uebungsClipDetail({ id: x.e.id, name: x.e.name, pose: x.pose, muskeln: x.muskeln, namen: b.muskelNamen, kartenSvg: b.muskelKarteSvg, anfang }));
  });
}

export function seiteDevClipListe(params: Record<string, string>): HTMLElement {
  return seite("dev-clip-liste", async (ziel) => {
    const { b, eintraege } = await vorbereiten((params["ids"] ?? "").split(",").filter(Boolean));
    for (const x of eintraege) {
      ziel.append(clipListeB({ id: x.e.id, name: x.e.kurzname ?? x.e.name, untertitel: x.e.category ?? "", pose: x.pose, muskeln: x.muskeln, namen: b.muskelNamen, kartenSvg: b.muskelKarteSvg }));
    }
  });
}

export function seiteDevClipKarte(params: Record<string, string>): HTMLElement {
  return seite("dev-clip-karte", async (ziel) => {
    const { eintraege } = await vorbereiten([params["id"] ?? ""]);
    const x = eintraege[0];
    if (!x?.pose) return;
    ziel.append(h("h2", {}, x.e.name), h("section", { class: "karte" }, clipKarteA({ daten: { id: x.e.id, name: x.e.name, pose: x.pose, muskeln: x.muskeln } })));
  });
}
