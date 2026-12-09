// Beobachter für Hell/Dunkel und „Bewegung reduzieren“ (App-Schalter am <html> + Systemeinstellung).
export function istDunkel(): boolean {
  const t = document.documentElement.dataset["theme"];
  if (t === "dunkel") return true;
  if (t === "hell") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Ruft `f` bei jeder Änderung von Theme oder Bewegungs-Einstellung; Rückgabe = abmelden. */
export function beobachteDarstellung(f: () => void): () => void {
  const mo = new MutationObserver(f);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-bewegung"] });
  const m1 = window.matchMedia("(prefers-color-scheme: dark)");
  const m2 = window.matchMedia("(prefers-reduced-motion: reduce)");
  m1.addEventListener("change", f);
  m2.addEventListener("change", f);
  return () => {
    mo.disconnect();
    m1.removeEventListener("change", f);
    m2.removeEventListener("change", f);
  };
}
