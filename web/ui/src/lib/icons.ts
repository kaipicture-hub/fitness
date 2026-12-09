// Eigener Icon-Satz (Linie 2 px, runde Enden, 24-px-Raster, aktiv = gefüllt). Platzhalter-Zeichnung,
// echte Icons: Design-System §9. Nur statische Pfade, kein Fremdmaterial.
const NS = "http://www.w3.org/2000/svg";

const PFADE = {
  heute: "M4 11.5 12 4l8 7.5V19a1 1 0 0 1-1 1h-4v-5.5H9V20H5a1 1 0 0 1-1-1z",
  plaene: "M5 4h14v16H5zM8.5 9h7M8.5 13h7M8.5 17h4",
  uebungen: "M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12",
  fortschritt: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  profil: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0z",
  haken: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
  vorsicht: "M12 4 3 20h18zM12 10v4.5M12 17.5h.01",
  verboten: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8",
  pokal: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8.5 20h7",
  schliessen: "M6 6l12 12M18 6 6 18",
  tastatur: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10",
  loeschen: "M21 5H9l-6 7 6 7h12zM12 9l5 6M17 9l-5 6",
  play: "M7 4.5 19 12 7 19.5z",
  pause: "M8 5v14M16 5v14",
  lautsprecher: "M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11",
  zurueck: "M15 5l-7 7 7 7",
  vor: "M9 5l7 7-7 7",
  suche: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5",
  filter: "M4 6h16M7 12h10M10 18h4",
  ausgeblendet: "M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.6M6.6 7.6A15.6 15.6 0 0 0 2.5 12S6 18 12 18a9.5 9.5 0 0 0 4-.9",
  hoch: "M6 15l6-6 6 6",
  runter: "M6 9l6 6 6-6",
  papierkorb: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  tausch: "M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7",
} as const;

export type IconName = keyof typeof PFADE;

export function icon(name: IconName, groesse = 24): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(groesse));
  svg.setAttribute("height", String(groesse));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", `icon icon-${name}`);
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", PFADE[name]);
  svg.append(p);
  return svg;
}
