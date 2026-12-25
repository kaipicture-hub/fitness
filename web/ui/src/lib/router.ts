// Hash-Router: pfadunabhängig (Ingress-Präfix, appassets-Pfad). Predictive Back der Hülle → history.back().
import { bewegungReduziert } from "./dom.ts";
import { sage } from "./announce.ts";
import { t } from "./texte.ts";
import { passe, pfadAusHash, type Route } from "./pfad.ts";

export type { Route } from "./pfad.ts";

export interface RouterOptionen {
  routen: Route[];
  start: string;
  fallback: Route;
  ziel: HTMLElement; // Scroll-Container
  /** Überschrift, die nach dem Seitenwechsel den Fokus bekommt (Screenreader/Tastatur) */
  fokus: HTMLElement;
  beiWechsel?: (route: Route, pfad: string) => void;
}

export function navigiere(pfad: string, ersetzen = false): void {
  const hash = `#${pfad}`;
  if (ersetzen) history.replaceState(null, "", hash);
  else if (location.hash !== hash) location.hash = hash;
  if (ersetzen) window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function startRouter(o: RouterOptionen): () => void {
  const scrollMerker = new Map<string, number>();
  let aktuell = "";

  const zeigen = (): void => {
    const pfad = pfadAusHash(location.hash);
    if (pfad === "/") {
      navigiere(o.start, true);
      return;
    }
    scrollMerker.set(aktuell, o.ziel.scrollTop);
    const treffer = passe(o.routen, pfad) ?? { route: o.fallback, params: {} };
    const ersetzen = (): void => {
      const seite = treffer.route.render(treffer.params);
      o.ziel.replaceChildren(seite);
      o.ziel.scrollTop = scrollMerker.get(pfad) ?? 0;
      aktuell = pfad;
      document.title = `${t(treffer.route.titel)} – ${t("app.name")}`;
      o.beiWechsel?.(treffer.route, pfad);
      o.fokus.tabIndex = -1;
      o.fokus.focus({ preventScroll: true });
      sage(t("a11y.seiteGeladen", { titel: t(treffer.route.titel) }));
    };
    const vt = (document as Document & { startViewTransition?: (cb: () => void) => unknown }).startViewTransition;
    if (typeof vt === "function" && !bewegungReduziert() && aktuell !== "") {
      // Schneller Doppelwechsel überspringt die laufende Transition: deren Promises lehnen mit AbortError ab (der DOM-Wechsel
      // läuft trotzdem). Abfangen, sonst „Uncaught (in promise)“ in der Konsole.
      const tr = vt.call(document, ersetzen) as { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> } | undefined;
      for (const pr of [tr?.ready, tr?.finished, tr?.updateCallbackDone]) pr?.catch(() => undefined);
    } else ersetzen();
  };

  window.addEventListener("hashchange", zeigen);
  zeigen();
  return () => window.removeEventListener("hashchange", zeigen);
}
