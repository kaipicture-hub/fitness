// Minimale Vite-Typen (vite/client ist bewusst nicht eingebunden: types: [] im Monorepo).
interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly VITE_GALERIE?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
