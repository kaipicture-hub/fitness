/** Schlüssel-Register der Tabelle `settings` (datenmodell.md §3.1). `wert` wird je Schlüssel validiert. */
import type { Json } from "../util/json.ts";
import { S } from "./jsonschema.ts";
import type { Schema } from "./jsonschema.ts";
import { TRACKING_TYPEN } from "./tracking.ts";

export interface SettingDef {
  schema: Schema;
  standard: Json;
  beschreibung: string;
}

const pauseJeTyp = S.abbildung(S.int({ minimum: 0, maximum: 3600 }));

export const SETTINGS: Readonly<Record<string, SettingDef>> = {
  einheit: { schema: S.aufzaehlung(["kg", "lb"]), standard: "kg", beschreibung: "Anzeigeeinheit Gewicht (intern immer kg)" },
  anstrengung: { schema: S.aufzaehlung(["rir", "rpe", "aus"]), standard: "rir", beschreibung: "Anstrengungsskala" },
  e1rm_formel: { schema: S.aufzaehlung(["epley", "brzycki"]), standard: "epley", beschreibung: "Formel für geschätztes 1RM" },
  wochenziel: { schema: S.int({ minimum: 1, maximum: 14 }), standard: 3, beschreibung: "Trainings pro Woche" },
  pause_auto: { schema: S.bool(), standard: true, beschreibung: "Pausentimer automatisch nach Satz" },
  pause_standard_s: {
    schema: pauseJeTyp,
    standard: { gewicht_wdh: 120, wdh: 60, koerpergewicht_plus: 90, assistiert: 90, zeit: 45, zeit_gewicht: 90, distanz_zeit: 60, distanz_gewicht: 90, zeit_cardio: 30 },
    beschreibung: `Standardpause in s je Tracking-Typ (${TRACKING_TYPEN.join(", ")})`,
  },
  scheiben_kg: {
    schema: S.liste(S.num({ minimum: 0.25, maximum: 100 }), { maxItems: 20 }),
    standard: [25, 20, 15, 10, 5, 2.5, 1.25],
    beschreibung: "Verfügbare Hantelscheiben in kg (je Größe 8 Paare); Orte können eine eigene Liste haben (Plate-Calculator)",
  },
  stange_kg: { schema: S.num({ minimum: 1, maximum: 50 }), standard: 20, beschreibung: "Standard-Stangengewicht in kg (Plate-Calculator)" },
  ton: { schema: S.bool(), standard: true, beschreibung: "Töne" },
  vibration: { schema: S.bool(), standard: true, beschreibung: "Vibration" },
  sprachcoaching: { schema: S.bool(), standard: false, beschreibung: "Sprachansagen (TTS)" },
  bewegung_reduzieren: { schema: S.bool(), standard: false, beschreibung: "Animationen reduzieren (zusätzlich zur Systemeinstellung)" },
  theme: { schema: S.aufzaehlung(["system", "hell", "dunkel"]), standard: "system", beschreibung: "Farbschema" },
  sperrbildschirm_details: { schema: S.bool(), standard: false, beschreibung: "Übungsname auf dem Sperrbildschirm zeigen" },
  ha_sensoren: { schema: S.bool(), standard: false, beschreibung: "Spiegel der Add-on-Option, nur Anzeige" },
  koerpergroesse_cm: { schema: S.num({ minimum: 50, maximum: 260 }), standard: null, beschreibung: "Körpergröße (BMI, Kalorienformel)" },
  geburtsjahr: { schema: S.int({ minimum: 1900, maximum: 2100 }), standard: null, beschreibung: "Geburtsjahr (nur Kalorienformel/Gate)" },
  geschlecht: { schema: S.aufzaehlung(["m", "w", "k.A."]), standard: "k.A.", beschreibung: "Nur für Kalorienformel" },
  ziele: { schema: S.liste(S.aufzaehlung(["kraft", "muskel", "fitness", "beweglichkeit", "reha-nah"])), standard: [], beschreibung: "Trainingsziele (Onboarding, Mehrfachwahl)" },
  level: { schema: S.aufzaehlung(["anfaenger", "fortgeschritten", "profi"]), standard: "anfaenger", beschreibung: "Eigenes Trainingslevel (Onboarding)" },
  onboarding_fertig: { schema: S.bool(), standard: false, beschreibung: "Einrichtung (Onboarding) abgeschlossen oder bewusst übersprungen" },
};

export const SETTING_SCHLUESSEL: readonly string[] = Object.keys(SETTINGS);

/** Wert eines Schlüssels oder sein Standard. */
export function settingStandard(schluessel: string): Json | undefined {
  return SETTINGS[schluessel]?.standard;
}
