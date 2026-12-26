#!/bin/sh
# Alle Playwright-Prüfskripte (ui/checks/*.mjs) nacheinander gegen den Galerie-Build (esbuild) mit Inhaltspaket.
# Aufruf in web/: sh ui/scripts/checks.sh [inhaltsordner]   (Standard ../dist/content, siehe tools/content_build.py)
set -eu
cd "$(dirname "$0")/../.."
inhalt=${1:-../dist/content}
test -f "$inhalt/manifest.json" || { echo "Inhaltspaket fehlt: $inhalt"; exit 2; }
dist="$PWD/dist-check"
bilder="$PWD/check-screens"
# Gleiche Schrift lokal wie in CI (Umbrüche hängen an der Schriftmetrik). Ohne DejaVu: Systemschrift mit Warnung.
if [ -f /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf ]; then
  export FONTCONFIG_FILE="$PWD/ui/checks/fonts.conf"
else
  echo "WARNUNG: DejaVu fehlt – Layout-Prüfungen können von CI abweichen"
fi
node ui/scripts/esbuild-lokal.mjs "$dist"
cp -r "$inhalt" "$dist/content"
mkdir -p "$bilder"
fehl=""
for f in ui/checks/*_check.mjs; do
  n=$(basename "$f" .mjs)
  echo "=== $n"
  node "$f" "$dist" "$bilder/$n" || fehl="$fehl $n"
done
if [ -n "$fehl" ]; then echo "Fehlgeschlagen:$fehl"; exit 1; fi
echo "Alle Prüfskripte bestanden."
