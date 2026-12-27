// Sicherung als Datei herunterladen (Einstellungen und Speicher-Fehlerbanner).
import { detectPlatform } from "@fitness/platform";
import { h } from "./dom.ts";
import { t } from "./texte.ts";
import { toast } from "../components/toast.ts";
import { appStore } from "./app.ts";
import { baueExport, dateinameExport } from "../pages/einstellungen/logik.ts";

/** Lädt den vollständigen Export herunter und gibt die Zahl der Zeilen zurück. */
export function ladeExportHerunter(): number {
  const e = baueExport(appStore());
  ladeJsonHerunter(t("einst.daten.exportDatei", { datum: dateinameExport() }), JSON.stringify(e));
  return e.zeilen.length;
}

/** Fertigen JSON-Text als Datei speichern (Browser: Download, Android: Systemdateiauswahl). */
export function ladeJsonHerunter(name: string, inhalt: string): void {
  const huelle = detectPlatform().huelle;
  if (huelle) {
    // Android: Blob-Downloads gibt es in der WebView nicht → Systemdateiauswahl der Hülle.
    void huelle.datei.exportiere(name.replace(/[^A-Za-z0-9._ -]/g, "_"), "application/json", inhalt).catch(() => toast({ text: t("einst.ha.fehler") }));
    return;
  }
  const blob = new Blob([inhalt], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
