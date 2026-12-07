/** Einheiten und Zahlenformat (de). Intern immer kg und Meter. */
import { runde } from "./typen.ts";

export const LB_PRO_KG = 2.2046226218;
export type GewichtsEinheit = "kg" | "lb";

export function kgZuAnzeige(kg: number, einheit: GewichtsEinheit): number {
  return einheit === "lb" ? runde(kg * LB_PRO_KG, 0.1) : runde(kg, 0.01);
}
export function anzeigeZuKg(wert: number, einheit: GewichtsEinheit): number {
  return einheit === "lb" ? runde(wert / LB_PRO_KG, 0.01) : wert;
}

/** Deutsche Dezimalzahl, höchstens `stellen` Nachkommastellen, ohne überflüssige Nullen: 47,5 / 60 / 0,25. */
export function zahlDe(x: number, stellen = 2): string {
  const s = Number(x.toFixed(stellen)).toString().replace(".", ",");
  return s === "-0" ? "0" : s;
}

export function gewichtText(kg: number, einheit: GewichtsEinheit = "kg"): string {
  return `${zahlDe(kgZuAnzeige(kg, einheit), einheit === "lb" ? 1 : 2)} ${einheit}`;
}

/** Sekunden als m:ss bzw. h:mm:ss. */
export function dauerText(s: number): string {
  const g = Math.max(0, Math.round(s));
  const h = Math.floor(g / 3600);
  const m = Math.floor((g % 3600) / 60);
  const r = g % 60;
  const zz = (n: number): string => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${zz(m)}:${zz(r)}` : `${m}:${zz(r)}`;
}

export function distanzText(m: number): string {
  return m >= 1000 ? `${zahlDe(m / 1000, 2)} km` : `${zahlDe(m, 0)} m`;
}

/** Pace in s/km aus Distanz (m) und Zeit (s); `null` bei Distanz oder Zeit ≤ 0. */
export function paceSekProKm(distanz_m: number, zeit_s: number): number | null {
  return distanz_m > 0 && zeit_s > 0 ? (zeit_s / distanz_m) * 1000 : null;
}
export function paceText(sProKm: number): string {
  return `${dauerText(sProKm)} /km`;
}
