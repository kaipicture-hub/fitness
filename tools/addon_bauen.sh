#!/bin/sh
# Baut das Add-on-Verzeichnis addon/ für Docker: Web-Bundle (Vite), Schema, Inhaltspaket (WP12; WP13 ruft dasselbe in CI auf).
# Braucht Node/npm (Netz für `npm ci` nur beim ersten Mal). Aufruf aus dem Repo-Wurzelverzeichnis: sh tools/addon_bauen.sh
set -eu
cd "$(dirname "$0")/.."
python3 tools/addon_migration_index.py --pruefen
(cd web/ui && npx vite build)                        # -> web/dist (base "./": läuft unter jedem Ingress-Präfix)
rm -rf addon/static addon/content
cp -r web/dist addon/static
cp -r dist/content addon/content
# Die Oberfläche lädt Inhalte relativ zur Seite ("content/…"), also zusätzlich neben index.html ablegen.
cp -r dist/content addon/static/content
cp schema/tables.json addon/tables.json
echo "addon/ bereit: static ($(find addon/static -type f | wc -l) Dateien), content, tables.json"
