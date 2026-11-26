#!/usr/bin/env bash
# Encerra instâncias do PDV em desenvolvimento (Electron local).
set -u
PATTERN='node_modules/electron/dist/electron'
for pid in $(pgrep -f "$PATTERN" || true); do
  [ "$pid" = "$$" ] && continue
  kill "$pid" 2>/dev/null || true
done
echo "instâncias encerradas"
