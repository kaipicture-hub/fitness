// „Zum Training hinzufügen“ (Übungsdetail): hängt die Übung an das laufende Training; ohne laufendes Training startet ein freies.
import { t } from "../../lib/texte.ts";
import { navigiere } from "../../lib/router.ts";
import type { Inhalt } from "../../lib/inhalt.ts";
import { toast } from "../../components/toast.ts";
import { aktivesWorkout, fuegeUebungHinzu, starteWorkout, workoutUebungen } from "./logik.ts";

export function zumTrainingHinzufuegen(inh: Inhalt, uebungId: string): void {
  const x = inh.byId.get(uebungId);
  if (!x) return;
  let w = aktivesWorkout();
  const neu = !w;
  const wid: string = w ? w["id"] : starteWorkout({});
  const schon = workoutUebungen(wid).some((u) => u["uebung_id"] === uebungId);
  fuegeUebungHinzu(inh, wid, uebungId);
  w = undefined;
  toast({
    text: t(schon ? "training.schonDrin" : neu ? "training.freiGestartet" : "training.hinzugefuegt", { name: x.kurzname || x.name }),
    aktion: { label: t("training.zumTraining"), onClick: () => navigiere("/training") },
  });
}
