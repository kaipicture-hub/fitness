// Darstellung (System/Hell/Dunkel) und „Bewegung reduzieren“. Vorläufig in localStorage;
// WP10f verlagert die Einstellungen in den Core-Speicher.
export type Darstellung = "system" | "hell" | "dunkel";
const K_THEMA = "fit.darstellung";
const K_BEWEGUNG = "fit.bewegung";

function lesen(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function schreiben(k: string, v: string | null): void {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* Speicher gesperrt: Einstellung gilt nur für diese Sitzung */
  }
}

export function darstellung(): Darstellung {
  const v = lesen(K_THEMA);
  return v === "hell" || v === "dunkel" ? v : "system";
}

export function setzeDarstellung(d: Darstellung): void {
  const root = document.documentElement;
  if (d === "system") {
    delete root.dataset["theme"];
    schreiben(K_THEMA, null);
  } else {
    root.dataset["theme"] = d;
    schreiben(K_THEMA, d);
  }
  // Statusleisten-/Browserfarbe
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const dunkel = d === "dunkel" || (d === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    meta.setAttribute("content", dunkel ? "#0B1220" : "#F3F4F6");
  }
}

export function bewegungAppSchalter(): boolean {
  return lesen(K_BEWEGUNG) === "1";
}

export function setzeBewegungReduziert(an: boolean): void {
  const root = document.documentElement;
  if (an) {
    root.dataset["bewegung"] = "reduziert";
    schreiben(K_BEWEGUNG, "1");
  } else {
    delete root.dataset["bewegung"];
    schreiben(K_BEWEGUNG, null);
  }
}

export function themeInit(): void {
  setzeDarstellung(darstellung());
  setzeBewegungReduziert(bewegungAppSchalter());
}
