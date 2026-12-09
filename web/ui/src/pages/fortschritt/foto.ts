// Fotospeicher (nur lokal). Schnittstelle für den Plattform-Adapter: Web = Datei-Auswahl + IndexedDB (Blob), kein Upload.
// Die Android-Hülle (WP11) setzt per `setzeFotoSpeicher` eine Fassung mit Kamera und App-Verzeichnis ein.
// Im Store liegen nur Metadaten (`fotos`: Datum, Ansicht, `datei_ref`, `nur_lokal: true`); Bilddaten verlassen das Gerät nie.

export interface FotoSpeicher {
  verfuegbar(): boolean;
  /** Bild wählen bzw. aufnehmen; `null` = abgebrochen */
  waehle(): Promise<Blob | null>;
  speichere(bild: Blob): Promise<string>;
  lade(ref: string): Promise<Blob | null>;
  loesche(ref: string): Promise<void>;
}

const DB = "fit-fotos";
const TAB = "bilder";
const MAX_KANTE = 1600;

function oeffneDb(): Promise<IDBDatabase> {
  return new Promise((ok, fehl) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TAB);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fehl(r.error);
  });
}
async function mitStore<T>(modus: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await oeffneDb();
  try {
    return await new Promise<T>((ok, fehl) => {
      const tx = db.transaction(TAB, modus);
      const req = f(tx.objectStore(TAB));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = () => fehl(tx.error);
      tx.onabort = () => fehl(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Große Aufnahmen auf höchstens 1600 px Kantenlänge verkleinern (spart Platz); bei Fehlern das Original behalten. */
export async function verkleinere(bild: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(bild);
    const faktor = Math.min(1, MAX_KANTE / Math.max(bmp.width, bmp.height));
    if (faktor === 1) {
      bmp.close();
      return bild;
    }
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * faktor);
    c.height = Math.round(bmp.height * faktor);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const kleiner = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return kleiner ?? bild;
  } catch {
    return bild;
  }
}

function webWaehle(): Promise<Blob | null> {
  return new Promise((ok) => {
    const eingabe = document.createElement("input");
    eingabe.type = "file";
    eingabe.accept = "image/*";
    eingabe.className = "foto-datei";
    eingabe.hidden = true;
    eingabe.addEventListener("change", () => {
      const f = eingabe.files?.[0] ?? null;
      eingabe.remove();
      ok(f);
    });
    eingabe.addEventListener("cancel", () => {
      eingabe.remove();
      ok(null);
    });
    document.body.append(eingabe);
    eingabe.click();
  });
}

export function webFotoSpeicher(): FotoSpeicher {
  return {
    verfuegbar: () => typeof indexedDB !== "undefined",
    waehle: webWaehle,
    async speichere(bild) {
      const ref = `foto-${typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)}`;
      await mitStore("readwrite", (s) => s.put(bild, ref));
      return ref;
    },
    async lade(ref) {
      const b = await mitStore<unknown>("readonly", (s) => s.get(ref));
      return b instanceof Blob ? b : null;
    },
    async loesche(ref) {
      await mitStore("readwrite", (s) => s.delete(ref));
    },
  };
}

let aktuell: FotoSpeicher = webFotoSpeicher();
export const fotoSpeicher = (): FotoSpeicher => aktuell;
export function setzeFotoSpeicher(s: FotoSpeicher): void {
  aktuell = s;
}
