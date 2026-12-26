#!/bin/sh
# Sync-/Migrations-/Last-E2E (WP15): echter Add-on-Server + Chromium. Braucht python3, node >= 22, esbuild, playwright+Chromium.
# Aufruf: sh web/tests/e2e/sync.sh        alles
#         sh web/tests/e2e/sync.sh kurz   ohne Lasttest
# Inhaltspaket dist/content wird bei Bedarf gebaut (tools/content_build.py).
set -eu
cd "$(dirname "$0")/../.."
test -f ../dist/content/manifest.json || (cd .. && python3 tools/content_build.py)
set -- "${1:-alles}"
dateien="tests/e2e/sync.e2e.mjs tests/e2e/migration.e2e.mjs"
[ "$1" = kurz ] || dateien="$dateien tests/e2e/last.e2e.mjs"
# nacheinander: die Zeiten des Lasttests sollen nicht durch parallele Läufe verfälscht werden
# shellcheck disable=SC2086
exec node --test --test-concurrency=1 $dateien
