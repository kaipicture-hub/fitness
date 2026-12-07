import { h, neueId } from "../lib/dom.ts";

export interface SegmentOption<T extends string> {
  wert: T;
  label: string;
}

/** Segment (Einfachwahl) als radiogroup mit Roving-Tabindex und Pfeiltasten. */
export function segment<T extends string>(o: {
  label: string;
  optionen: SegmentOption<T>[];
  wert: T;
  onChange: (wert: T) => void;
}): HTMLElement {
  const gruppe = h("div", { class: "segment", role: "radiogroup", "aria-label": o.label });
  const knoepfe: HTMLButtonElement[] = [];
  let aktuell = o.wert;

  const zeichnen = (): void => {
    knoepfe.forEach((k, i) => {
      const an = o.optionen[i]?.wert === aktuell;
      k.setAttribute("aria-checked", String(an));
      k.tabIndex = an ? 0 : -1;
    });
  };
  const waehle = (i: number, fokus: boolean): void => {
    const opt = o.optionen[i];
    if (!opt) return;
    aktuell = opt.wert;
    zeichnen();
    if (fokus) knoepfe[i]?.focus();
    o.onChange(opt.wert);
  };

  o.optionen.forEach((opt, i) => {
    const k = h("button", { type: "button", class: "segment-opt", role: "radio", id: neueId("seg") }, opt.label);
    k.addEventListener("click", () => waehle(i, false));
    k.addEventListener("keydown", (e) => {
      const n = o.optionen.length;
      const schritt = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (schritt === 0) return;
      e.preventDefault();
      waehle((i + schritt + n) % n, true);
    });
    knoepfe.push(k);
    gruppe.append(k);
  });
  zeichnen();
  return gruppe;
}
