import { h } from "../lib/dom.ts";

export interface ListeOptionen {
  label: string;
  anzahl: number;
  /** feste Zeilenhöhe in px (Zeile B: 72) */
  zeilenhoehe: number;
  zeile: (index: number) => HTMLElement;
  /** zusätzliche Zeilen ober-/unterhalb des Sichtbereichs */
  puffer?: number;
}

export interface ListeElement extends HTMLElement {
  aktualisiere: (anzahl?: number) => void;
  zeigeIndex: (index: number) => void;
  gerendert: () => number;
}

/**
 * Virtualisierte Liste (feste Zeilenhöhe): nur sichtbare Zeilen + Puffer im DOM, Zeilen werden wiederverwendet.
 * Der Container scrollt selbst (Höhe vom Eltern-Layout), ist per Tastatur erreichbar (tabindex 0, Pfeile/Bild).
 * Zeilen tragen aria-posinset/-setsize, damit Screenreader die Gesamtzahl kennen.
 */
export function virtualListe(o: ListeOptionen): ListeElement {
  const puffer = o.puffer ?? 4;
  const wurzel = h("div", { class: "liste", role: "list", tabindex: 0, "aria-label": o.label }) as unknown as ListeElement;
  const hoehe = h("div", { class: "liste-hoehe" });
  wurzel.append(hoehe);
  let anzahl = o.anzahl;
  const aktiv = new Map<number, HTMLElement>();
  let rahmen = 0;

  const zeichnen = (): void => {
    rahmen = 0;
    const sicht = wurzel.clientHeight || 600;
    const von = Math.max(0, Math.floor(wurzel.scrollTop / o.zeilenhoehe) - puffer);
    const bis = Math.min(anzahl - 1, Math.ceil((wurzel.scrollTop + sicht) / o.zeilenhoehe) + puffer);
    for (const [i, el] of aktiv) {
      if (i < von || i > bis) {
        el.remove();
        aktiv.delete(i);
      }
    }
    for (let i = von; i <= bis; i++) {
      if (aktiv.has(i)) continue;
      const inhalt = o.zeile(i);
      const z = h("div", { class: "liste-zeile", role: "listitem", "aria-posinset": i + 1, "aria-setsize": anzahl });
      z.style.height = `${o.zeilenhoehe}px`;
      z.style.transform = `translateY(${i * o.zeilenhoehe}px)`;
      z.append(inhalt);
      hoehe.append(z);
      aktiv.set(i, z);
    }
  };
  const planen = (): void => {
    if (rahmen === 0) rahmen = requestAnimationFrame(zeichnen);
  };

  wurzel.addEventListener("scroll", planen, { passive: true });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(planen).observe(wurzel);

  wurzel.aktualisiere = (neu?: number): void => {
    if (neu !== undefined) anzahl = neu;
    hoehe.style.height = `${anzahl * o.zeilenhoehe}px`;
    for (const el of aktiv.values()) el.remove();
    aktiv.clear();
    zeichnen();
  };
  wurzel.zeigeIndex = (i: number): void => {
    wurzel.scrollTop = Math.max(0, i * o.zeilenhoehe);
    zeichnen();
  };
  wurzel.gerendert = (): number => aktiv.size;
  wurzel.aktualisiere();
  return wurzel;
}
