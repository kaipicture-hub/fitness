#!/bin/sh
# Aktiviert die Hooks aus tools/hooks (einmal je Klon).
cd "$(git rev-parse --show-toplevel)" && git config core.hooksPath tools/hooks && echo "core.hooksPath = tools/hooks"
