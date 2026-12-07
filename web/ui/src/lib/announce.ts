// Ansage für Screenreader (aria-live) – für Seitenwechsel und Wertänderungen.
let region: HTMLElement | null = null;

export function ansageRegion(): HTMLElement {
  if (!region) {
    region = document.createElement("div");
    region.className = "nur-sr";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    region.setAttribute("aria-atomic", "true");
  }
  return region;
}

export function sage(text: string): void {
  const r = ansageRegion();
  r.textContent = "";
  // Leerung + Zeitversatz, damit gleiche Texte erneut angesagt werden
  window.setTimeout(() => {
    r.textContent = text;
  }, 30);
}
