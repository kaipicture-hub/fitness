// Einstieg „Gerät“: Store auf echter IndexedDB (wie main.ts, aber mit eigener Geräte-ID je Browser-Kontext), ohne Oberfläche.
import { oeffneAppStore, appStore } from "../../../ui/src/lib/app.ts";
import { oeffneWebSpeicher } from "../../../ui/src/lib/speicher.ts";
import "./bruecke.js";

window.E2E.oeffne = async (opt) => {
  await oeffneAppStore(await oeffneWebSpeicher(), opt.geraetId);
  window.E2E.store = appStore();
  return window.E2E.verbinde(opt);
};
window.E2E.bereit = true;
