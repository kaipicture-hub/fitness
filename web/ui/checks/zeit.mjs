// Faktor für reine Leistungs-Grenzen der Prüfskripte (Env ZEIT_FAKTOR, Standard 1; CI setzt 2: langsamere Runner).
export const zeitFaktor = Math.max(1, Number(process.env.ZEIT_FAKTOR) || 1);
/** Zeit-Grenze in ms inklusive Faktor. */
export const grenze = (ms) => ms * zeitFaktor;
if (zeitFaktor !== 1) console.log(`Leistungs-Grenzen × ${zeitFaktor} (ZEIT_FAKTOR)`);
