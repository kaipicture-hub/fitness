// Sicherung als Datei herunterladen (Einstellungen und Speicher-Fehlerbanner).
import { h } from "./dom.ts";
import { t } from "./texte.ts";
import { appStore } from "./app.ts";
import { baueExport, dateinameExport } from "../pages/einstellungen/logik.ts";

/** Lädt den vollständigen Export herunter und gibt die Zahl der Zeilen zurück. */
export function ladeExportHerunter(): number {
  const e = baueExport(appStore());
  const blob = new Blob([JSON.stringify(e)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: t("einst.daten.exportDatei", { datum: dateinameExport() }) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return e.zeilen.length;
}
