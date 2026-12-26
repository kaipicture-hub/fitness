// Pläne (WP10d): Datenzugriff und Änderungen. Alle Schreibzugriffe gehen über den Store (Schemaprüfung, Transaktion) und –
// für Satzziele – über die Core-Prüfung `validiereSatz` (A6.2-Linie: nie ungeprüft speichern).
import { positionFuerIndex, suche, validiereSatz, ValidierungsFehler, type TrackingTyp } from "@fitness/core";
import { inhaltsBasis } from "@fitness/render";
import { appStore, aktuellerOrt, habeVon, uebungsEinst, type Sicht, type Status } from "../../lib/app.ts";
import type { Inhalt, UiUebung } from "../../lib/inhalt.ts";
import { moeglich, neuerFilter } from "../uebungen/filter.ts";
import { grundKurz } from "../uebungen/anzeige.ts";
import type { Plan, PlanEinheit, PlanEintrag, PlanSatz } from "@fitness/core";

// ------------------------------------------------------------------ Vorlagen
export interface VorlageEintrag {
  uebung_id: string;
  saetze: number;
  wdh_min?: number;
  wdh_max?: number;
  zeit_s?: number;
  distanz_m?: number;
  pause_s?: number;
  block?: { typ: "superset" | "zirkel"; gruppe: string; runden?: number };
}
export interface Vorlage {
  id: string;
  name: string;
  kurz: string;
  beschreibung: string;
  ziel: "kraft" | "muskel" | "fitness" | "beweglichkeit" | "reha-nah";
  level: string;
  tage_pro_woche: number;
  minuten: number;
  ort: "zuhause" | "gym" | "unterwegs";
  equipment: string[];
  einheiten: { name: string; eintraege: VorlageEintrag[] }[];
}

let vorlagenCache: Promise<Vorlage[]> | null = null;
export function ladeVorlagen(): Promise<Vorlage[]> {
  vorlagenCache ??= fetch(inhaltsBasis() + "vorlagen.json").then(async (r) => {
    if (!r.ok) throw new Error(`vorlagen.json: HTTP ${r.status}`);
    return ((await r.json()) as { vorlagen: Vorlage[] }).vorlagen;
  });
  vorlagenCache.catch(() => { vorlagenCache = null; });
  return vorlagenCache;
}

// ------------------------------------------------------------------ Lesen
export const plaene = (): Plan[] => (appStore().nachPosition("plaene", (z) => z["archiviert"] !== true, { sichtbar: true }));
export const plan = (id: string): Plan | undefined => plaene().find((p) => p["id"] === id);
export const einheiten = (planId: string): PlanEinheit[] => appStore().nachPosition("plan_einheiten", (z) => z["plan_id"] === planId, { sichtbar: true });
export const eintraege = (einheitId: string): PlanEintrag[] => appStore().nachPosition("plan_eintraege", (z) => z["einheit_id"] === einheitId, { sichtbar: true });
export const istAktiv = (p: Plan): boolean => p["aktiv"] === true;
export const aktiverPlanId = (): string | null => plaene().find(istAktiv)?.["id"] ?? null;

export type ZielArt = "wdh" | "zeit" | "distanz";
export function zielArt(tracking: string): ZielArt {
  if (tracking === "zeit" || tracking === "zeit_cardio" || tracking === "zeit_gewicht") return "zeit";
  if (tracking === "distanz_zeit" || tracking === "distanz_gewicht") return "distanz";
  return "wdh";
}

export interface Ziele { saetze: number; wdh_min?: number; wdh_max?: number; zeit_s?: number; distanz_m?: number }
export function zieleVon(e: PlanEintrag): Ziele {
  const s = (e["saetze"] as { typ: string; ziel: Record<string, number> }[] | undefined) ?? [];
  const arbeit = s.filter((q) => q.typ !== "aufwaerm");
  const z = arbeit[0]?.ziel ?? {};
  const r: Ziele = { saetze: arbeit.length };
  if (z["wdh_min"] !== undefined) r.wdh_min = z["wdh_min"];
  if (z["wdh_max"] !== undefined) r.wdh_max = z["wdh_max"];
  if (z["zeit_s"] !== undefined) r.zeit_s = z["zeit_s"];
  if (z["distanz_m"] !== undefined) r.distanz_m = z["distanz_m"];
  return r;
}
/** Kurztext „3 × 8–12“, „3 × 30 s“, „2 × 1,5 km“. */
export function zielText(z: Ziele): string {
  if (z.zeit_s !== undefined) return `${z.saetze} × ${z.zeit_s} s`;
  if (z.distanz_m !== undefined) return `${z.saetze} × ${z.distanz_m >= 1000 ? String(z.distanz_m / 1000).replace(".", ",") + " km" : z.distanz_m + " m"}`;
  if (z.wdh_min === undefined) return `${z.saetze} ×`;
  return `${z.saetze} × ${z.wdh_min === z.wdh_max || z.wdh_max === undefined ? z.wdh_min : `${z.wdh_min}–${z.wdh_max}`}`;
}
/** Geschätzte Minuten einer Einheit (45 s Arbeit + Pause je Satz). */
export function minutenSchaetzung(eintr: PlanEintrag[]): number {
  let s = 0;
  for (const e of eintr) {
    const n = zieleVon(e).saetze;
    const z = zieleVon(e);
    const arbeit = z.zeit_s ?? 45;
    s += n * (arbeit + (e["pause_s"] ?? 75));
  }
  return Math.max(5, Math.round(s / 60 / 5) * 5);
}

// ------------------------------------------------------------------ Prüfung (Core)
/** Prüft Satzziele mit der Core-Funktion `validiereSatz`; liefert Feldnamen der Fehler. */
export function pruefeZiele(tracking: string, z: Ziele): string[] {
  const fehler: string[] = [];
  if (!Number.isInteger(z.saetze) || z.saetze < 1 || z.saetze > 12) fehler.push("saetze");
  const art = zielArt(tracking);
  const pruefe = (werte: Record<string, number>): void => {
    const r = validiereSatz(tracking as TrackingTyp, werte as never, { erledigt: false });
    if (!r.ok) fehler.push(...r.fehler.map((f) => f.feld));
  };
  if (art === "wdh") {
    if (z.wdh_min === undefined || z.wdh_max === undefined) fehler.push("wdh");
    else {
      if (z.wdh_min < 1 || z.wdh_min > z.wdh_max) fehler.push("wdh_min");
      pruefe({ wdh: z.wdh_min }); pruefe({ wdh: z.wdh_max });
    }
  } else if (art === "zeit") {
    if (z.zeit_s === undefined || z.zeit_s < 1) fehler.push("zeit_s"); else pruefe({ zeit_s: z.zeit_s });
  } else if (z.distanz_m === undefined || z.distanz_m < 1) fehler.push("distanz_m"); else pruefe({ distanz_m: z.distanz_m });
  return [...new Set(fehler)];
}
function schreibe<R>(f: () => R): R | null {
  try { return f(); } catch (e) {
    if (e instanceof ValidierungsFehler) return null;
    throw e;
  }
}

function satzListe(z: Ziele, vorhandene: PlanSatz[] = []): PlanSatz[] {
  const ziel: Record<string, number> = {};
  for (const k of ["wdh_min", "wdh_max", "zeit_s", "distanz_m"] as const) if (z[k] !== undefined) ziel[k] = z[k]!;
  const aufw = vorhandene.filter((s) => s["typ"] === "aufwaerm");
  return [...aufw, ...Array.from({ length: z.saetze }, () => ({ typ: "arbeit" as const, ziel: { ...ziel } }))];
}
/** Standardziele für eine neu hinzugefügte Übung. */
export function standardZiele(x: UiUebung): Ziele {
  const art = zielArt(x.tracking);
  if (art === "zeit") return { saetze: 3, zeit_s: x.tracking === "zeit_cardio" ? 60 : 30 };
  if (art === "distanz") return { saetze: 1, distanz_m: 1000 };
  return x.typ === "mobilitaet" || x.typ === "dehnen" || x.typ === "aufwaermen" ? { saetze: 2, wdh_min: 8, wdh_max: 10 } : { saetze: 3, wdh_min: 8, wdh_max: 12 };
}

// ------------------------------------------------------------------ Schreiben: Pläne
export function uebernehmeVorlage(v: Vorlage, inh: Inhalt, _aktivieren: boolean): string {
  const s = appStore();
  return s.transaktion((tx) => {
    const pid = tx.einfuegen("plaene", { name: v.name, ziel: v.ziel, aktiv: false, quelle: `vorlage:${v.id}`, position: s.positionAmEnde("plaene") });
    let pos: string | null = null;
    let ep: string | null = null;
    for (const ein of v.einheiten) {
      pos = nach(pos);
      const eid = tx.einfuegen("plan_einheiten", { plan_id: pid, name: ein.name, position: pos });
      ep = null;
      for (const en of ein.eintraege) {
        const x = inh.byId.get(en.uebung_id);
        if (!x) continue; // vom Vorlagen-Check ausgeschlossen; Schutz bei altem Inhaltsstand
        ep = nach(ep);
        const ziele: Ziele = { saetze: en.saetze };
        for (const k of ["wdh_min", "wdh_max", "zeit_s", "distanz_m"] as const) if (en[k] !== undefined) ziele[k] = en[k];
        tx.einfuegen("plan_eintraege", { einheit_id: eid, uebung_id: en.uebung_id, position: ep, saetze: satzListe(ziele) as never, ...(en.pause_s ? { pause_s: en.pause_s } : {}), ...(en.block ? { block: en.block } : {}) });
      }
    }
    return pid;
  });
}
const nach = (a: string | null): string => positionFuerIndex(a === null ? [] : [{ position: a }], a === null ? 0 : 1);

export function neuerPlan(name: string): string {
  const s = appStore();
  return s.einfuegen("plaene", { name: name.trim().slice(0, 80) || "Plan", aktiv: false, quelle: "eigen", position: s.positionAmEnde("plaene") });
}
export function aktiviere(planId: string): void {
  appStore().transaktion((tx) => {
    for (const p of plaene()) if (p["id"] !== planId && p["aktiv"] !== false) tx.aendere("plaene", p["id"], { aktiv: false });
    tx.aendere("plaene", planId, { aktiv: true });
  });
}
export function deaktiviere(planId: string): void { appStore().aendere("plaene", planId, { aktiv: false }); }
export function benennePlan(id: string, name: string): boolean {
  const n = name.trim().slice(0, 80);
  if (!n) return false;
  appStore().aendere("plaene", id, { name: n });
  return true;
}
export function loeschePlan(id: string): void { appStore().loesche("plaene", id); }

// ------------------------------------------------------------------ Schreiben: Einheiten
export function neueEinheit(planId: string, name: string): string {
  const s = appStore();
  return s.einfuegen("plan_einheiten", { plan_id: planId, name: name.trim().slice(0, 80) || "Einheit", position: s.positionAmEnde("plan_einheiten", (z) => z["plan_id"] === planId) });
}
export function benenneEinheit(id: string, name: string): boolean {
  const n = name.trim().slice(0, 80);
  if (!n) return false;
  appStore().aendere("plan_einheiten", id, { name: n });
  return true;
}
export function loescheEinheit(id: string): void { appStore().loesche("plan_einheiten", id); }
/** Verschiebt um `delta` Plätze (fractional index, nur das verschobene Element ändert sich). */
export function verschiebe(tbl: "plan_einheiten" | "plan_eintraege", liste: (PlanEinheit | PlanEintrag)[], id: string, delta: number): boolean {
  const i = liste.findIndex((z) => z["id"] === id);
  const ziel = i + delta;
  if (i < 0 || ziel < 0 || ziel >= liste.length) return false;
  const ohne = liste.filter((z) => z["id"] !== id);
  appStore().aendere(tbl, id, { position: positionFuerIndex(ohne, ziel) } as never);
  return true;
}
export function verschiebeEinheit(planId: string, id: string, delta: number): boolean { return verschiebe("plan_einheiten", einheiten(planId), id, delta); }

// ------------------------------------------------------------------ Schreiben: Einträge
export function fuegeEintragHinzu(inh: Inhalt, einheitId: string, uebungId: string): string | null {
  const x = inh.byId.get(uebungId);
  if (!x) return null;
  const s = appStore();
  return schreibe(() => s.einfuegen("plan_eintraege", { einheit_id: einheitId, uebung_id: uebungId, position: s.positionAmEnde("plan_eintraege", (z) => z["einheit_id"] === einheitId), saetze: satzListe(standardZiele(x)) as never }));
}
export function entferneEintrag(id: string): void {
  const e = appStore().hole("plan_eintraege", id);
  appStore().loesche("plan_eintraege", id);
  if (e) normalisiereBloecke(e["einheit_id"]);
}
/** Ersetzt die Übung eines Eintrags; Satzziele werden an die Zielart der neuen Übung angepasst. Block und Position bleiben. */
export function ersetzeEintrag(inh: Inhalt, id: string, neueId: string): boolean {
  const e = appStore().hole("plan_eintraege", id);
  const x = inh.byId.get(neueId);
  if (!e || !x) return false;
  const alt = inh.byId.get(e["uebung_id"]);
  const patch: Record<string, unknown> = { uebung_id: neueId };
  if (!alt || zielArt(alt.tracking) !== zielArt(x.tracking)) {
    const z = zieleVon(e);
    patch["saetze"] = satzListe({ ...standardZiele(x), saetze: z.saetze || standardZiele(x).saetze }, e["saetze"]);
  }
  return schreibe(() => appStore().aendere("plan_eintraege", id, patch as never)) !== null;
}
export function setzeZiele(inh: Inhalt, id: string, z: Ziele): { ok: boolean; fehler: string[] } {
  const e = appStore().hole("plan_eintraege", id);
  const x = e ? inh.byId.get(e["uebung_id"]) : undefined;
  if (!e || !x) return { ok: false, fehler: ["unbekannt"] };
  const fehler = pruefeZiele(x.tracking, z);
  if (fehler.length) return { ok: false, fehler };
  const patch: Record<string, unknown> = { saetze: satzListe(z, e["saetze"]) };
  const bl = e["block"];
  appStore().transaktion((tx) => {
    tx.aendere("plan_eintraege", id, patch as never);
    // Zirkel: Rundenzahl gilt für alle Mitglieder
    if (bl?.["typ"] === "zirkel") {
      for (const m of eintraege(e["einheit_id"])) {
        const mb = m["block"];
        if (m["id"] === id || mb?.["gruppe"] !== bl["gruppe"]) continue;
        tx.aendere("plan_eintraege", m["id"], { saetze: satzListe({ ...zieleVon(m), saetze: z.saetze }, m["saetze"]) as never, block: { ...mb, runden: z.saetze } } as never);
      }
      tx.aendere("plan_eintraege", id, { block: { ...bl, runden: z.saetze } } as never);
    }
  });
  return { ok: true, fehler: [] };
}
export function verschiebeEintrag(einheitId: string, id: string, delta: number): boolean {
  const ok = verschiebe("plan_eintraege", eintraege(einheitId), id, delta);
  if (ok) normalisiereBloecke(einheitId);
  return ok;
}

// ------------------------------------------------------------------ Gruppen (Supersatz / Zirkel)
const blockVon = (e: PlanEintrag | undefined): { typ: string; gruppe: string; runden?: number } | undefined => e?.["block"] as never;
/** Ein Block gilt nur, solange Vorgänger oder Nachfolger dieselbe Gruppe haben (zusammenhängende Gruppen mit ≥ 2 Übungen). */
export function normalisiereBloecke(einheitId: string): void {
  const l = eintraege(einheitId);
  const s = appStore();
  l.forEach((e, i) => {
    const b = blockVon(e);
    if (!b) return;
    const gleich = (q: PlanEintrag | undefined): boolean => blockVon(q)?.gruppe === b.gruppe;
    if (!gleich(l[i - 1]) && !gleich(l[i + 1])) s.setze("plan_eintraege", e["id"], { block: null } as never);
  });
}
const BUCHSTABEN = "ABCDEFGH";
function neueGruppe(l: PlanEintrag[]): string {
  const belegt = new Set(l.map((e) => blockVon(e)?.gruppe).filter(Boolean));
  return [...BUCHSTABEN].find((b) => !belegt.has(b)) ?? String(belegt.size + 1);
}
export type GruppenTyp = "superset" | "zirkel";
/** Verbindet den Eintrag mit dem vorherigen: gleiche Gruppe wie der Vorgänger oder neue Gruppe aus beiden. */
export function verbindeMitVorherigem(einheitId: string, id: string, typ: GruppenTyp): boolean {
  const l = eintraege(einheitId);
  const i = l.findIndex((e) => e["id"] === id);
  if (i < 1) return false;
  const vor = l[i - 1]!, ich = l[i]!;
  const bv = blockVon(vor);
  const s = appStore();
  s.transaktion(() => {
    const gruppe = bv?.gruppe ?? neueGruppe(l);
    const t = bv?.typ ?? typ;
    const runden = t === "zirkel" ? zieleVon(vor).saetze : undefined;
    const block = { typ: t, gruppe, ...(runden ? { runden } : {}) };
    if (!bv) s.aendere("plan_eintraege", vor["id"], { block } as never);
    const patch: Record<string, unknown> = { block };
    if (t === "zirkel" && runden) patch["saetze"] = satzListe({ ...zieleVon(ich), saetze: runden }, ich["saetze"]);
    s.aendere("plan_eintraege", id, patch as never);
  });
  return true;
}
export function loeseAusGruppe(einheitId: string, id: string): void {
  appStore().setze("plan_eintraege", id, { block: null } as never);
  normalisiereBloecke(einheitId);
}
export function gruppenName(typ: string, gruppe: string): string { return `${typ === "zirkel" ? "Zirkel" : "Supersatz"} ${gruppe}`; }

// ------------------------------------------------------------------ Bewertung: Equipment + Beschwerden
export interface EintragInfo<E extends Pick<PlanEintrag, "uebung_id"> = PlanEintrag> {
  eintrag: E;
  x: UiUebung | undefined;
  status: Status;
  /** kurze Begründung der Beschwerden-Bewertung (Faktor) oder null */
  grund: string | null;
  fehltGeraet: boolean;
  ersatz: { id: string; name: string; status: Status } | null;
}
/** Bewertet Einträge: Beschwerden-Status (schlechtere Seite), Equipment, erster Ersatzvorschlag (Core `ersatzuebungen`, `ersatz_bevorzugt` Platz 1). */
export function bewerte<E extends Pick<PlanEintrag, "uebung_id"> = PlanEintrag>(inh: Inhalt, sicht: Sicht, liste: E[], mitErsatz = true): EintragInfo<E>[] {
  const ort = aktuellerOrt(null);
  const have = habeVon(inh, ort);
  const machbar = moeglich(inh, neuerFilter());
  return liste.map((e) => {
    const x = inh.byId.get(e["uebung_id"]);
    const status: Status = x ? (sicht.aktiv ? sicht.statusSchlecht(x.id) : "ok") : "unbewertet";
    const fehlt = x ? !machbar.has(x.id) : false;
    let ersatz: EintragInfo["ersatz"] = null;
    // Eigene/gelöschte Übungen haben keine Ersatzregeln (Core wirft bei entfernten)
    if (x && !x.eigen && !x.entfernt && mitErsatz && (status !== "ok" || fehlt)) {
      const r = suche.ersatzuebungen(inh.katalog, inh.equipment, x.id, { have, status: sicht.aktiv ? sicht.statusKarte : undefined, ort: ort?.art === "gym" ? "gym" : ort?.art === "zuhause" ? "zuhause" : undefined, n: 1, bevorzugt: uebungsEinst(x.id).ersatz_bevorzugt ?? undefined });
      const y = r.treffer[0] ? inh.byId.get(r.treffer[0].id) : undefined;
      if (y) ersatz = { id: y.id, name: y.kurzname || y.name, status: sicht.aktiv ? sicht.statusSchlecht(y.id) : "ok" };
    }
    const b = x ? sicht.bewertung(x.id) : undefined;
    const grund = b && (status === "vorsicht" || status === "ausblenden") ? (grundKurz(inh, b) ?? (b.seiten ? grundKurz(inh, b.seiten.links) ?? grundKurz(inh, b.seiten.rechts) : null)) : null;
    return { eintrag: e, x, status, grund, fehltGeraet: fehlt, ersatz };
  });
}
