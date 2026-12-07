/**
 * Typ-Hülle um render/runtime/fitfig.js (UMD, bleibt unverändert die einzige Animations-Implementierung).
 * WP9 ergänzt die genaue API. Hier nur der globale Name, damit TS nicht an `any` scheitert.
 */
export interface FitFigGlobal {
  [name: string]: unknown;
}

export function fitfig(): FitFigGlobal | undefined {
  return (globalThis as { FitFig?: FitFigGlobal }).FitFig;
}
