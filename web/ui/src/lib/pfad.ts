// Reine Pfadlogik des Routers (ohne DOM, einzeln testbar).
import type { TextKey } from "./texte.ts";

export interface Route {
  /** z. B. "/heute" oder "/uebungen/:id" */
  pfad: string;
  titel: TextKey;
  /** Tab, der in der Navigation aktiv ist (Unterseiten erben den Tab) */
  tab?: string;
  render: (params: Record<string, string>) => HTMLElement;
}

interface Treffer {
  route: Route;
  params: Record<string, string>;
}

export function pfadAusHash(hash: string): string {
  const roh = hash.startsWith("#") ? hash.slice(1) : hash;
  const ohneQuery = roh.split("?")[0] ?? "";
  return ohneQuery === "" ? "/" : ohneQuery.startsWith("/") ? ohneQuery : `/${ohneQuery}`;
}

export function passe(routen: Route[], pfad: string): Treffer | null {
  const teile = pfad.split("/").filter(Boolean);
  for (const route of routen) {
    const rt = route.pfad.split("/").filter(Boolean);
    if (rt.length !== teile.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    rt.forEach((r, i) => {
      const echt = teile[i] ?? "";
      if (r.startsWith(":")) params[r.slice(1)] = decodeURIComponent(echt);
      else if (r !== echt) ok = false;
    });
    if (ok) return { route, params };
  }
  return null;
}

