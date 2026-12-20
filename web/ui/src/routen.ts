import type { Route } from "./lib/router.ts";
import { seiteUebungen } from "./pages/uebungen/liste.ts";
import { seiteUebungDetail } from "./pages/uebungen/detail.ts";
import { seiteFortschritt } from "./pages/fortschritt/fortschritt.ts";
import { seiteTab } from "./pages/tab-platzhalter.ts";
import { seitePlaene } from "./pages/plaene/liste.ts";
import { seiteVorlage, seiteVorlagen } from "./pages/plaene/vorlagen.ts";
import { seitePlan } from "./pages/plaene/plan.ts";
import { seiteEinheit } from "./pages/plaene/einheit.ts";
import { seiteHeute } from "./pages/heute/heute.ts";
import { seiteTraining } from "./pages/training/aktiv.ts";
import { seiteProfil } from "./pages/profil.ts";
import { seiteBeschwerden } from "./pages/profil/beschwerden.ts";
import { seiteEinstellungen } from "./pages/einstellungen/einstellungen.ts";
import { seiteOnboarding } from "./pages/profil/onboarding.ts";
import { seiteUnbekannt } from "./pages/unbekannt.ts";
import { seiteGalerie } from "./pages/galerie.ts";
import { seiteDevClipDetail, seiteDevClipKarte, seiteDevClipListe } from "./pages/dev-clip.ts";

export const startRoute = "/heute";

export const routen: Route[] = [
  { pfad: "/heute", titel: "seite.heute.titel", tab: "heute", render: seiteHeute },
  { pfad: "/training", titel: "seite.training.titel", tab: "heute", render: seiteTraining },
  { pfad: "/plaene", titel: "seite.plaene.titel", tab: "plaene", render: seitePlaene },
  { pfad: "/plaene/vorlagen", titel: "seite.vorlagen.titel", tab: "plaene", render: seiteVorlagen },
  { pfad: "/plaene/vorlage/:vid", titel: "seite.vorlage.titel", tab: "plaene", render: seiteVorlage },
  { pfad: "/plaene/:id", titel: "seite.plan.titel", tab: "plaene", render: seitePlan },
  { pfad: "/plaene/:id/:eid", titel: "seite.einheit.titel", tab: "plaene", render: seiteEinheit },
  { pfad: "/uebungen", titel: "seite.uebungen.titel", tab: "uebungen", render: seiteUebungen },
  { pfad: "/uebungen/:id", titel: "seite.uebung.titel", tab: "uebungen", render: seiteUebungDetail },
  { pfad: "/fortschritt", titel: "seite.fortschritt.titel", tab: "fortschritt", render: seiteFortschritt },
  { pfad: "/profil", titel: "seite.profil.titel", render: seiteProfil },
  { pfad: "/profil/beschwerden", titel: "seite.beschwerden.titel", render: seiteBeschwerden },
  { pfad: "/einstellungen", titel: "einst.titel", render: seiteEinstellungen },
  { pfad: "/start", titel: "seite.start.titel", render: seiteOnboarding },
];

// Komponenten-Galerie: nur in Entwicklung oder mit VITE_GALERIE=1 gebaut (Screens/A11y-Prüfung), nie im Release-Bundle.
if (import.meta.env.DEV || import.meta.env.VITE_GALERIE === "1") {
  routen.push({ pfad: "/dev/komponenten", titel: "seite.galerie.titel", render: seiteGalerie });
  routen.push({ pfad: "/dev/clip/:id", titel: "seite.galerie.titel", render: seiteDevClipDetail });
  routen.push({ pfad: "/dev/clip/:id/:v", titel: "seite.galerie.titel", render: seiteDevClipDetail });
  routen.push({ pfad: "/dev/clipliste/:ids", titel: "seite.galerie.titel", render: seiteDevClipListe });
  routen.push({ pfad: "/dev/clipkarte/:id", titel: "seite.galerie.titel", render: seiteDevClipKarte });
}

export const fallbackRoute: Route = { pfad: "*", titel: "seite.unbekannt.titel", render: seiteUnbekannt };
