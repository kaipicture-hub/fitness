// Kleine Sheets: Name eingeben, Löschen bestätigen.
import { h, neueId } from "../../lib/dom.ts";
import { t } from "../../lib/texte.ts";
import { button } from "../../components/button.ts";
import { oeffneSheet } from "../../components/sheet.ts";

export function frageName(o: { titel: string; wert: string; label: string; speichern: string; onOk: (name: string) => boolean | void }): void {
  const id = neueId("name");
  const feld = h("input", { type: "text", class: "feld-text", id, maxlength: 80, value: o.wert, autocomplete: "off", enterkeyhint: "done" });
  const fehler = h("p", { class: "feld-fehler", role: "alert", hidden: true }, t("plaene.nameLeer"));
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  const ok = (): void => {
    if (feld.value.trim() === "") { fehler.hidden = false; feld.setAttribute("aria-invalid", "true"); feld.focus(); return; }
    if (o.onOk(feld.value) === false) { fehler.hidden = false; return; }
    sh?.schliessen();
  };
  feld.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ok(); } });
  sh = oeffneSheet({
    titel: o.titel,
    inhalt: [h("label", { class: "feld-label", for: id }, o.label), feld, fehler, button({ label: o.speichern, art: "primaer", voll: true, onClick: ok })],
    fokus: () => feld,
  });
}

export function bestaetige(o: { titel: string; text: string; label: string; onOk: () => void }): void {
  let sh: ReturnType<typeof oeffneSheet> | null = null;
  sh = oeffneSheet({
    titel: o.titel,
    inhalt: [h("p", {}, o.text), button({ label: o.label, art: "primaer", voll: true, onClick: () => { sh?.schliessen(); o.onOk(); } }), button({ label: t("aktion.abbrechen"), art: "ghost", voll: true, onClick: () => sh?.schliessen() })],
  });
}
